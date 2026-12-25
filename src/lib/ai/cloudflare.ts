/**
 * Cloudflare Workers AI research engine for Sagacity.
 *
 * Server-only. Cloudflare Workers AI is tried first for ordinary research AI
 * tasks (questions, paper analysis, synthesis, summaries). When it runs out of
 * quota, is rate-limited, or is unavailable, the caller falls back to Groq.
 *
 * OpenAI-compatible chat completions endpoint:
 *   POST https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1/chat/completions
 *   Authorization: Bearer <CLOUDFLARE_API_TOKEN>
 *
 * The account ID (CLOUDFLARE_ACCOUNT_ID) is part of the base URL. The model
 * defaults to @cf/meta/llama-3.3-70b-instruct-fp8-fast and can be changed with
 * CLOUDFLARE_MODEL.
 *
 * Do not import this file from client components.
 */

export const CLOUDFLARE_BASE_URL_TEMPLATE =
  'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1';
export const CLOUDFLARE_DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

export type CloudflareErrorCode =
  | 'not_configured'
  | 'unauthorized'
  | 'model_not_found'
  | 'rate_limited'
  | 'capacity'
  | 'timeout'
  | 'network'
  | 'bad_request'
  | 'server_error'
  | 'bad_response'
  | 'truncated';

export interface CloudflareConfig {
  accountId: string;
  apiKey: string;
  model: string;
  baseUrl: string;
  configured: boolean;
  /** True when the server environment holds the token (never the token itself). */
  envKey: boolean;
  /** True when the server environment holds the account ID. */
  envAccountId: boolean;
}

export interface CloudflareCallOptions {
  system: string;
  prompt: string;
  json?: boolean;
  schemaName?: string;
  schema?: Record<string, unknown> | null;
  maxTokens?: number;
  temperature?: number;
  /** Overrides for connection tests or a saved Settings configuration. */
  apiKey?: string;
  accountId?: string;
  model?: string;
  baseUrl?: string;
}

export type CloudflareOutcome =
  | { ok: true; text: string; model: string; provider: 'cloudflare'; usage?: Record<string, unknown> }
  | { ok: false; code: CloudflareErrorCode; message: string; model: string; status?: number };

/** True for the unresolved base URL template (raw or percent-encoded braces). */
export function isCloudflareBaseTemplate(baseUrl: string): boolean {
  return /\{account_?id\}|%7Baccount_?id%7D/i.test(String(baseUrl || ''));
}

/** Read server-side configuration. Never call this from client code. */
export function getCloudflareConfig(
  overrides: Partial<Pick<CloudflareCallOptions, 'apiKey' | 'accountId' | 'model' | 'baseUrl'>> = {},
): CloudflareConfig {
  if (typeof window !== 'undefined') {
    throw new Error('Cloudflare Workers AI is server-only. Do not call it from the browser.');
  }
  const envAccountId = String(process.env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  const accountId = String(overrides.accountId ?? envAccountId).trim();
  const envKey = String(process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
  const apiKey = String(overrides.apiKey ?? envKey).trim();
  const model = String(overrides.model || process.env.CLOUDFLARE_MODEL || CLOUDFLARE_DEFAULT_MODEL).trim();
  const rawBase = String(overrides.baseUrl || process.env.CLOUDFLARE_AI_BASE_URL || CLOUDFLARE_BASE_URL_TEMPLATE)
    .trim()
    .replace(/\/+$/, '');
  const baseUrl = isCloudflareBaseTemplate(rawBase)
    ? accountId
      ? rawBase.replace(/\{account_?id\}|%7Baccount_?id%7D/gi, encodeURIComponent(accountId))
      : ''
    : rawBase;
  return {
    accountId,
    apiKey,
    model,
    baseUrl,
    configured: Boolean(accountId && apiKey && model && baseUrl),
    envKey: Boolean(envKey),
    envAccountId: Boolean(envAccountId),
  };
}

/** True when the server has a Cloudflare account ID and API token. */
export function isCloudflareConfigured(): boolean {
  try {
    return getCloudflareConfig().configured;
  } catch {
    return false;
  }
}

function redact(text: string, apiKey: string): string {
  if (!apiKey) return text;
  return text.split(apiKey).join('[redacted]');
}

function sanitizeSchemaName(name: string): string {
  const clean = String(name || 'sagacity_response')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 60);
  return clean || 'sagacity_response';
}

function friendlyError(status: number, bodyText: string, apiKey: string): { code: CloudflareErrorCode; message: string } {
  const detail = redact(String(bodyText || ''), apiKey);
  const lower = detail.toLowerCase();
  if (status === 401 || status === 403 || /authentication|invalid.*token|unauthorized|api token/i.test(lower)) {
    return { code: 'unauthorized', message: 'Cloudflare rejected the API token.' };
  }
  if (status === 429 || /rate.?limit|too many requests/i.test(lower)) {
    return { code: 'rate_limited', message: 'Cloudflare Workers AI is rate-limiting requests.' };
  }
  if (/capacity|overloaded|temporarily unavailable/i.test(lower)) {
    return { code: 'capacity', message: 'Cloudflare Workers AI has no capacity for this model right now.' };
  }
  if (status === 404 || /model.*(not found|does not exist)|no such model|model_not_found/i.test(lower)) {
    return { code: 'model_not_found', message: 'Cloudflare Workers AI model is not available.' };
  }
  if (status === 400 || status === 413 || status === 422) {
    return { code: 'bad_request', message: 'Cloudflare Workers AI rejected the request.' };
  }
  if (status >= 500) {
    return { code: 'server_error', message: 'Cloudflare Workers AI has a temporary problem.' };
  }
  return { code: 'bad_response', message: `Cloudflare Workers AI returned an error (HTTP ${status}).` };
}

function chatUrl(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(base)) return base;
  return `${base}/chat/completions`;
}

function extractText(payload: any): string {
  const choice = payload?.choices?.[0];
  const message = choice?.message?.content;
  if (typeof message === 'string') return message.trim();
  if (Array.isArray(message)) return message.map((part: any) => part?.text || part?.content || '').join('').trim();
  if (typeof payload?.response === 'string') return payload.response.trim();
  if (typeof payload?.result?.response === 'string') return payload.result.response.trim();
  if (typeof payload?.output_text === 'string') return payload.output_text.trim();
  if (typeof payload?.content === 'string') return payload.content.trim();
  return '';
}

function looksLikeFormatError(raw: string): boolean {
  return /response_format|json_schema|json schema|schema|structured|json_validate|failed to (generate|validate) json/i.test(raw);
}

/**
 * Run one Cloudflare Workers AI chat completion with strict JSON Schema output
 * when requested. If the model rejects the schema or JSON mode, it retries with
 * a simpler output mode, then with no response_format. Never throws and never
 * returns fabricated output.
 */
export async function callCloudflare(options: CloudflareCallOptions): Promise<CloudflareOutcome> {
  const config = getCloudflareConfig({
    apiKey: options.apiKey,
    accountId: options.accountId,
    model: options.model,
    baseUrl: options.baseUrl,
  });
  if (!config.configured) {
    return { ok: false, code: 'not_configured', model: config.model, message: 'Cloudflare Workers AI is not configured.' };
  }

  const formats: (Record<string, unknown> | null)[] = options.json
    ? options.schema && options.schemaName
      ? [
          {
            type: 'json_schema',
            json_schema: { name: sanitizeSchemaName(options.schemaName), strict: true, schema: options.schema },
          },
          { type: 'json_object' },
          null,
        ]
      : [{ type: 'json_object' }, null]
    : [null];

  const baseBody: Record<string, unknown> = {
    model: config.model,
    messages: [
      { role: 'system', content: options.system },
      {
        role: 'user',
        content: options.json ? `${options.prompt}\n\nReturn ONLY one valid JSON object. No markdown fences. No commentary.` : options.prompt,
      },
    ],
    temperature: typeof options.temperature === 'number' ? options.temperature : 0.2,
    max_tokens: Math.max(1, Math.trunc(options.maxTokens || 1600)),
    stream: false,
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${config.apiKey}`,
  };

  const request = async (body: Record<string, unknown>) => {
    try {
      return await fetch(chatUrl(config.baseUrl), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (err: any) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        return { error: { code: 'timeout' as const, message: 'Cloudflare Workers AI took too long to answer.' } };
      }
      return { error: { code: 'network' as const, message: 'Could not reach Cloudflare Workers AI.' } };
    }
  };

  let res: any = null;
  let raw = '';
  for (let i = 0; i < formats.length; i += 1) {
    const format = formats[i];
    const body = format ? { ...baseBody, response_format: format } : baseBody;
    res = await request(body);
    if (res?.error) return { ok: false, model: config.model, ...res.error };
    raw = await res.text().catch(() => '');
    if (res.ok) break;
    const retryable =
      [400, 404, 422].includes(res.status) || (res.status >= 500 && looksLikeFormatError(raw));
    if (format && retryable && i < formats.length - 1) continue;
    break;
  }

  if (!res || res?.error) {
    return { ok: false, model: config.model, code: 'network', message: 'Could not reach Cloudflare Workers AI.' };
  }

  if (!res.ok) {
    const friendly = friendlyError(res.status, raw, config.apiKey);
    return { ok: false, model: config.model, status: res.status, ...friendly };
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return { ok: false, model: config.model, code: 'bad_response', message: 'Cloudflare Workers AI returned an invalid response.' };
  }
  if (payload?.error) {
    const friendly = friendlyError(Number(payload?.status || payload?.error?.status || 502), raw, config.apiKey);
    return { ok: false, model: config.model, ...friendly };
  }
  const text = extractText(payload);
  if (!text) {
    if (payload?.choices?.[0]?.finish_reason === 'length' || payload?.status === 'incomplete') {
      return { ok: false, model: config.model, code: 'truncated', message: 'The Cloudflare Workers AI reply hit its limit before it finished.' };
    }
    return { ok: false, model: config.model, code: 'bad_response', message: 'Cloudflare Workers AI returned an empty answer.' };
  }
  return { ok: true, text, model: config.model, provider: 'cloudflare', usage: payload?.usage };
}

/** Server-side Cloudflare Workers AI connection test. Never returns the API token. */
export async function testCloudflareConnection(
  options: { apiKey?: string; accountId?: string; model?: string; baseUrl?: string } = {},
): Promise<{ ok: boolean; message: string; model: string; sample?: string; latencyMs?: number; configured: boolean }> {
  const config = getCloudflareConfig(options);
  if (!config.configured) {
    return { ok: false, model: config.model, configured: false, message: 'Cloudflare Workers AI is not configured.' };
  }
  const startedAt = Date.now();
  const result = await callCloudflare({
    ...options,
    system: 'You are a connection test. Follow the user instruction exactly.',
    prompt: 'Reply with only the word OK.',
    maxTokens: 512,
    temperature: 0,
  });
  const latencyMs = Date.now() - startedAt;
  if (!result.ok) {
    return { ok: false, model: result.model, configured: true, message: result.message, latencyMs };
  }
  return {
    ok: true,
    model: result.model,
    configured: true,
    message: 'The Cloudflare Workers AI service responded.',
    sample: result.text.slice(0, 60),
    latencyMs,
  };
}
