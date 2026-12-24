/**
 * Groq research engine for Sagacity.
 *
 * Server-only. Groq is the primary provider for research reasoning and
 * generation: research questions, paper analysis, evidence extraction,
 * synthesis, recommendations, and summaries. Calls use the official Groq
 * OpenAI-compatible Chat Completions endpoint:
 *   POST https://api.groq.com/openai/v1/chat/completions
 *   Authorization: Bearer <GROQ_API_KEY>
 *
 * The model comes from GROQ_MODEL (or a saved Settings value), never a
 * hardcoded value. The API key is read from the server environment or the
 * private Settings table and is never logged, returned, or sent to the browser.
 *
 * Do not import this file from client components.
 */

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';

export type GroqErrorCode =
  | 'not_configured'
  | 'unauthorized'
  | 'model_not_found'
  | 'rate_limited'
  | 'timeout'
  | 'network'
  | 'bad_request'
  | 'server_error'
  | 'bad_response'
  | 'truncated';

export interface GroqConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
  configured: boolean;
  /** True when the server environment holds the key (never the key itself). */
  envKey: boolean;
}

export interface GroqCallOptions {
  system: string;
  prompt: string;
  json?: boolean;
  schemaName?: string;
  schema?: Record<string, unknown> | null;
  maxTokens?: number;
  temperature?: number;
  /** Overrides for connection tests or a saved Settings configuration. */
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export type GroqOutcome =
  | { ok: true; text: string; model: string; provider: 'groq'; usage?: Record<string, unknown> }
  | { ok: false; code: GroqErrorCode; message: string; model: string; status?: number };

/** Read server-side configuration. Never call this from client code. */
export function getGroqConfig(overrides: Partial<Pick<GroqCallOptions, 'apiKey' | 'model' | 'baseUrl'>> = {}): GroqConfig {
  if (typeof window !== 'undefined') {
    throw new Error('Groq is server-only. Do not call it from the browser.');
  }
  const envKey = String(process.env.GROQ_API_KEY ?? '').trim();
  const apiKey = String(overrides.apiKey ?? envKey).trim();
  const model = String(overrides.model || process.env.GROQ_MODEL || GROQ_DEFAULT_MODEL).trim();
  const baseUrl = String(overrides.baseUrl || process.env.GROQ_BASE_URL || GROQ_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  return { apiKey, model, baseUrl, configured: Boolean(apiKey && model && baseUrl), envKey: Boolean(envKey) };
}

/** True when the server has a Groq API key and model. */
export function isGroqConfigured(): boolean {
  try {
    return getGroqConfig().configured;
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

function friendlyError(status: number, bodyText: string, apiKey: string): { code: GroqErrorCode; message: string } {
  const detail = redact(String(bodyText || ''), apiKey);
  if (status === 401 || status === 403) {
    return { code: 'unauthorized', message: 'AI is not available right now. Try again later.' };
  }
  if (status === 404 || /model.*(not found|does not exist|decommissioned)/i.test(detail)) {
    return { code: 'model_not_found', message: 'AI is not available right now. Try again later.' };
  }
  if (status === 429) {
    return { code: 'rate_limited', message: 'AI is busy right now. Wait a moment and try again.' };
  }
  if (status === 400 || status === 413 || status === 422) {
    return { code: 'bad_request', message: 'The AI request was rejected. Try again later.' };
  }
  if (status >= 500) {
    return { code: 'server_error', message: 'The AI service has a temporary problem. Try again shortly.' };
  }
  return { code: 'bad_response', message: `The AI service returned an error (HTTP ${status}).` };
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
  if (typeof payload?.content === 'string') return payload.content.trim();
  return '';
}

/**
 * Run one Groq chat completion with strict JSON Schema output when requested.
 * Falls back once to plain JSON mode if the model rejects the schema. Never
 * throws and never returns fabricated output.
 */
export async function callGroq(options: GroqCallOptions): Promise<GroqOutcome> {
  const config = getGroqConfig({ apiKey: options.apiKey, model: options.model, baseUrl: options.baseUrl });
  if (!config.configured) {
    return {
      ok: false,
      code: 'not_configured',
      model: config.model,
      message: 'AI is not available right now. Try again later.',
    };
  }

  const responseFormat = options.json
    ? options.schema && options.schemaName
      ? { type: 'json_schema', json_schema: { name: sanitizeSchemaName(options.schemaName), strict: true, schema: options.schema } }
      : { type: 'json_object' }
    : null;

  const body: Record<string, unknown> = {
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
    ...(responseFormat ? { response_format: responseFormat } : {}),
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${config.apiKey}`,
  };

  const request = async () => {
    try {
      return await fetch(chatUrl(config.baseUrl), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (err: any) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        return { error: { code: 'timeout' as const, message: 'AI took too long to answer. Try again.' } };
      }
      return { error: { code: 'network' as const, message: 'Could not reach AI. Check the network connection.' } };
    }
  };

  let res: any = await request();
  if (res?.error) return { ok: false, model: config.model, ...res.error };
  let raw = await res.text().catch(() => '');

  if (
    !res.ok &&
    responseFormat?.type === 'json_schema' &&
    [400, 404, 422].includes(res.status) &&
    /response_format|json_schema|json schema|schema|structured/i.test(raw)
  ) {
    body.response_format = { type: 'json_object' };
    res = await request();
    if (res?.error) return { ok: false, model: config.model, ...res.error };
    raw = await res.text().catch(() => '');
  }

  if (!res.ok) {
    const friendly = friendlyError(res.status, raw, config.apiKey);
    return { ok: false, model: config.model, status: res.status, ...friendly };
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return { ok: false, model: config.model, code: 'bad_response', message: 'AI returned an invalid response. Try again.' };
  }
  if (payload?.error) {
    return {
      ok: false,
      model: config.model,
      code: 'bad_request',
      message: 'AI reported an error. Try again later.',
    };
  }
  const text = extractText(payload);
  if (!text) {
    if (payload?.choices?.[0]?.finish_reason === 'length') {
      return { ok: false, model: config.model, code: 'truncated', message: 'The AI reply hit its limit before it finished. Try again with a shorter prompt.' };
    }
    return { ok: false, model: config.model, code: 'bad_response', message: 'AI returned an empty answer. Try again.' };
  }
  return { ok: true, text, model: config.model, provider: 'groq', usage: payload?.usage };
}

/**
 * Server-side Groq connection test. Uses the saved configuration or the server
 * environment (GROQ_API_KEY, GROQ_MODEL). Never returns the API key.
 */
export async function testGroqConnection(
  options: { apiKey?: string; model?: string; baseUrl?: string } = {},
): Promise<{ ok: boolean; message: string; model: string; sample?: string; latencyMs?: number; configured: boolean }> {
  const config = getGroqConfig(options);
  if (!config.configured) {
    return {
      ok: false,
      model: config.model,
      configured: false,
      message: 'AI is not available right now. Try again later.',
    };
  }
  const startedAt = Date.now();
  const result = await callGroq({
    ...options,
    system: 'You are a connection test. Follow the user instruction exactly.',
    prompt: 'Reply with only the word OK.',
    // Reasoning models spend tokens before the visible answer.
    maxTokens: 512,
    temperature: 0,
  });
  const latencyMs = Date.now() - startedAt;
  if (!result.ok) {
    return { ok: false, model: result.model, configured: true, message: result.message, latencyMs };
  }
  const sample = result.text.slice(0, 60);
  return {
    ok: true,
    model: result.model,
    configured: true,
    message: 'The AI service responded.',
    sample,
    latencyMs,
  };
}
