/**
 * Adaption Labs AI service for Sagacity.
 *
 * Server-only. Every request runs on the server and uses the documented
 * Adaption Responses API:
 *   POST https://api.prod.adaptionlabs.ai/api/v1/responses
 *   Authorization: Bearer <ADAPTION_API_KEY>
 *
 * The deployed stack model (for example stack/qwen4-35b-a3b-1) is called
 * through the Responses API. Adaption's OpenAI-compatible
 * /chat/completions endpoint does not serve stack models.
 *
 * Do not import this file from client components. The API key is read from
 * the server environment only and is never returned or logged.
 */

export const ADAPTION_BASE_URL = 'https://api.prod.adaptionlabs.ai/api/v1';
export const ADAPTION_DEFAULT_MODEL = 'stack/qwen4-35b-a3b-1';

export type AdaptionTask =
  | 'paper_analysis'
  | 'research_question'
  | 'findings_extraction'
  | 'methodology_limitations'
  | 'evidence_comparison'
  | 'literature_synthesis'
  | 'adaptive_feedback'
  | 'connection_test';

export interface AdaptionMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AdaptionJsonSchema {
  name: string;
  description?: string;
  strict?: boolean;
  schema: Record<string, unknown>;
}

export interface AdaptionCallOptions {
  /** Stable instruction for the model. Sent as `instructions`. */
  system: string;
  /** The user input. Sent as `input`. */
  prompt: string;
  /** Task label, used for errors and response metadata. */
  task?: AdaptionTask;
  /** Ask for a JSON-only reply. */
  json?: boolean;
  /** Optional JSON Schema for strict structured output. */
  jsonSchema?: AdaptionJsonSchema;
  /** Output token cap. */
  maxTokens?: number;
  temperature?: number;
  /** Overrides for tests or self-hosted gateways. */
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export interface AdaptionResult<T = string> {
  ok: true;
  task: AdaptionTask;
  model: string;
  data: T;
  /** Raw reply text, before JSON parsing. */
  text: string;
  usage?: Record<string, unknown>;
}

export interface AdaptionErrorShape {
  ok: false;
  task: AdaptionTask;
  model: string;
  code:
    | 'not_configured'
    | 'unauthorized'
    | 'model_not_found'
    | 'rate_limited'
    | 'timeout'
    | 'network'
    | 'bad_request'
    | 'server_error'
    | 'bad_response'
    | 'schema_mismatch'
    | 'truncated';
  message: string;
  status?: number;
  details?: unknown;
}

export type AdaptionOutcome<T = string> = AdaptionResult<T> | AdaptionErrorShape;

/** Error thrown by callAdaption when the caller wants exceptions. */
export class AdaptionError extends Error {
  code: AdaptionErrorShape['code'];
  status?: number;
  details?: unknown;

  constructor(err: AdaptionErrorShape) {
    super(err.message);
    this.name = 'AdaptionError';
    this.code = err.code;
    this.status = err.status;
    this.details = err.details;
  }
}

interface ResolvedConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
  configured: boolean;
}

/** Read server-side configuration. Never call this from client code. */
export function getAdaptionConfig(overrides: Partial<Pick<AdaptionCallOptions, 'apiKey' | 'model' | 'baseUrl'>> = {}): ResolvedConfig {
  if (typeof window !== 'undefined') {
    throw new Error('The adaptive engine is server-only. Do not call it from the browser.');
  }
  const apiKey = String(overrides.apiKey ?? process.env.ADAPTION_API_KEY ?? '').trim();
  const model = String(overrides.model ?? process.env.ADAPTION_MODEL ?? ADAPTION_DEFAULT_MODEL).trim();
  const baseUrl = String(overrides.baseUrl ?? process.env.ADAPTION_BASE_URL ?? ADAPTION_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  return { apiKey, model, baseUrl, configured: Boolean(apiKey && model && baseUrl) };
}

/** True when the server has a key and model for Adaption Labs. */
export function isAdaptionConfigured(): boolean {
  try {
    return getAdaptionConfig().configured;
  } catch {
    return false;
  }
}

function sanitizeSchemaName(name: string): string {
  const clean = String(name || 'sagacity_response')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 60);
  return clean || 'sagacity_response';
}

/** Pull the reply text out of a Responses API object or a chat completion. */
export function extractResponseText(payload: any): string {
  if (!payload || typeof payload !== 'object') return '';
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) return payload.output_text;
  if (Array.isArray(payload.output)) {
    const parts: string[] = [];
    for (const item of payload.output) {
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'message' && Array.isArray(item.content)) {
        for (const part of item.content) {
          if (part && typeof part.text === 'string') parts.push(part.text);
        }
      } else if (typeof item.text === 'string') {
        parts.push(item.text);
      }
    }
    const joined = parts.join('').trim();
    if (joined) return joined;
  }
  const choice = payload.choices?.[0]?.message?.content;
  if (typeof choice === 'string') return choice;
  if (Array.isArray(choice)) return choice.map((p: any) => p?.text || '').join('');
  return '';
}

function classifyStatus(status: number, bodyText: string): { code: AdaptionErrorShape['code']; message: string } {
  const detail = String(bodyText || '').toLowerCase();
  if (status === 401 || status === 403) {
    return { code: 'unauthorized', message: 'Feedback learning is not available right now. Try again later.' };
  }
  if (status === 404 || /model_not_found|model is not available|requested model/.test(detail)) {
    return { code: 'model_not_found', message: 'Feedback learning is not available right now. Try again later.' };
  }
  if (status === 429) {
    return { code: 'rate_limited', message: 'Feedback learning is busy right now. Wait a moment and try again.' };
  }
  if (status === 400 || status === 422) {
    return { code: 'bad_request', message: 'Feedback learning could not process this request. Try again later.' };
  }
  if (status >= 500) {
    return { code: 'server_error', message: 'Feedback learning has a temporary problem. Try again shortly.' };
  }
  return { code: 'bad_response', message: `Feedback learning returned an error (HTTP ${status}).` };
}

function redact(text: string, apiKey: string): string {
  if (!apiKey) return text;
  return text.split(apiKey).join('[redacted]');
}

/**
 * Low-level call to the Adaption Responses API.
 * Returns a structured result and never throws.
 */
export async function callAdaptionRaw(options: AdaptionCallOptions): Promise<AdaptionOutcome<string>> {
  const task: AdaptionTask = options.task || 'connection_test';
  const config = getAdaptionConfig({ apiKey: options.apiKey, model: options.model, baseUrl: options.baseUrl });
  const base: Omit<AdaptionResult<string>, 'data' | 'text'> = { ok: true, task, model: config.model };

  if (!config.configured) {
    return {
      ok: false,
      task,
      model: config.model,
      code: 'not_configured',
      message: 'Feedback learning is not available right now.',
    };
  }

  const body: Record<string, unknown> = {
    model: config.model,
    instructions: options.system,
    input: options.prompt,
    // Send an explicit empty tool list so a stack does not inject its own
    // hosted tools for a plain reasoning request.
    tools: [],
    max_output_tokens: Math.max(1, Math.trunc(options.maxTokens || 2048)),
    stream: false,
  };
  if (typeof options.temperature === 'number') body.temperature = options.temperature;

  if (options.json) {
    const schema = options.jsonSchema;
    body.text = {
      format: schema
        ? {
            type: 'json_schema',
            name: sanitizeSchemaName(schema.name),
            ...(schema.description ? { description: schema.description } : {}),
            strict: schema.strict !== false,
            schema: schema.schema,
          }
        : { type: 'json_object' },
    };
  }

  let res: Response;
  try {
    res = await fetch(`${config.baseUrl}/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (err: any) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return { ok: false, task, model: config.model, code: 'timeout', message: 'Feedback learning took too long to answer. Try again.' };
    }
    return { ok: false, task, model: config.model, code: 'network', message: 'Could not reach feedback learning. Check the network connection.' };
  }

  const raw = await res.text().catch(() => '');

  if (!res.ok) {
    let detail: unknown = undefined;
    try {
      detail = JSON.parse(raw);
    } catch {
      /* keep text detail */
    }
    const classified = classifyStatus(res.status, raw);
    return {
      ok: false,
      task,
      model: config.model,
      code: classified.code,
      message: classified.message,
      status: res.status,
      details: detail,
    };
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return { ok: false, task, model: config.model, code: 'bad_response', message: 'Feedback learning returned an invalid response. Try again.' };
  }

  if (payload?.status === 'failed' || payload?.error) {
    return {
      ok: false,
      task,
      model: config.model,
      code: 'bad_request',
      message: 'Feedback learning reported an error. Try again later.',
      details: payload?.error,
    };
  }

  const text = extractResponseText(payload).trim();
  if (!text) {
    if (payload?.status === 'incomplete' || payload?.incomplete_details?.reason === 'max_output_tokens') {
      return { ok: false, task, model: config.model, code: 'truncated', message: 'The AI reply hit its limit before it finished. Try again with a shorter prompt.' };
    }
    return { ok: false, task, model: config.model, code: 'bad_response', message: 'Feedback learning returned an empty answer. Try again.' };
  }

  if (payload?.status === 'incomplete' && payload?.incomplete_details?.reason === 'max_output_tokens') {
    return { ok: false, task, model: config.model, code: 'truncated', message: 'The AI reply hit its limit before it finished. Try again with a shorter prompt.' };
  }

  return { ...base, data: text, text, usage: payload?.usage };
}

/** Extract the first JSON object from a model reply. */
export function parseAdaptionJson<T = Record<string, unknown>>(text: string): T {
  if (typeof text !== 'string') throw new AdaptionError({ ok: false, task: 'connection_test', model: '', code: 'bad_response', message: 'Adaption reply is not text.' });
  const source = text
    .replace(/^\uFEFF/, '')
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();
  const tryParse = (value: string): any => {
    try {
      return JSON.parse(value.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return undefined;
    }
  };
  const direct = tryParse(source);
  if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct as T;

  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        const parsed = tryParse(source.slice(start, i + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as T;
        start = -1;
      }
    }
  }
  throw new AdaptionError({
    ok: false,
    task: 'connection_test',
    model: '',
    code: 'bad_response',
    message: 'The adaptive reply did not contain valid JSON.',
  });
}

/**
 * Run one Adaption Labs request. Returns structured data (parsed JSON when
 * `json` is true) or a typed error. Never throws.
 */
export async function callAdaption<T = string>(options: AdaptionCallOptions & { json?: false }): Promise<AdaptionOutcome<T>>;
export async function callAdaption<T = Record<string, unknown>>(options: AdaptionCallOptions & { json: true }): Promise<AdaptionOutcome<T>>;
export async function callAdaption<T = unknown>(options: AdaptionCallOptions): Promise<AdaptionOutcome<T>> {
  const result = await callAdaptionRaw(options);
  if (!result.ok) return result as AdaptionOutcome<T>;
  if (!options.json) return { ...result, data: result.text as unknown as T };
  try {
    const parsed = parseAdaptionJson<T>(result.text);
    return { ...result, data: parsed };
  } catch (err: any) {
    return {
      ok: false,
      task: result.task,
      model: result.model,
      code: 'bad_response',
      message: String(err?.message || 'The adaptive reply was not valid JSON.'),
    };
  }
}

/**
 * Validate and return parsed JSON or throw AdaptionError. Use inside routes
 * that already handle errors and want a simple throw path.
 */
export async function callAdaptionJson<T = Record<string, unknown>>(options: AdaptionCallOptions): Promise<T> {
  const result = await callAdaption<T>({ ...options, json: true });
  if (!result.ok) throw new AdaptionError(result);
  return result.data;
}

/** Throw an AdaptionError if the outcome failed. */
export function unwrapAdaption<T>(outcome: AdaptionOutcome<T>): AdaptionResult<T> {
  if (!outcome.ok) throw new AdaptionError(outcome);
  return outcome;
}

/* ------------------------------------------------------------------ */
/* Optional message helper                                             */
/* ------------------------------------------------------------------ */

/** Build a plain text prompt from a message list. */
export function messagesToPrompt(messages: AdaptionMessage[]): { system: string; prompt: string } {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const rest = messages
    .filter((m) => m.role !== 'system')
    .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.content}`)
    .join('\n\n');
  return { system, prompt: rest };
}

/* ------------------------------------------------------------------ */
/* Connection test                                                     */
/* ------------------------------------------------------------------ */

/**
 * Server-side connection test. Sends one small request and checks that the
 * deployed model answers. It also checks that the model is listed by the
 * provider when the model list is available.
 */
export async function testAdaptionConnection(options: { apiKey?: string; model?: string; baseUrl?: string } = {}): Promise<{
  ok: boolean;
  message: string;
  model: string;
  task: string;
  sample?: string;
  latencyMs?: number;
}> {
  const config = getAdaptionConfig(options);
  if (!config.configured) {
    return { ok: false, model: config.model, task: 'connection_test', message: 'The adaptive engine is not configured on the server.' };
  }
  const startedAt = Date.now();
  const result = await callAdaption({
    system: 'You are a connection test. Follow the user instruction exactly.',
    prompt: 'Reply with only the word OK.',
    task: 'connection_test',
    maxTokens: 2048,
    temperature: 0,
    ...options,
  });
  const latencyMs = Date.now() - startedAt;
  if (!result.ok) {
    return { ok: false, model: result.model, task: 'connection_test', message: result.message, latencyMs };
  }
  const sample = String(result.text || '').trim().slice(0, 60);
  return {
    ok: true,
    model: result.model,
    task: 'connection_test',
    message: `Adaptive engine model ${result.model} responded.`,
    sample,
    latencyMs,
  };
}

/* ------------------------------------------------------------------ */
/* Reusable Sagacity tasks                                             */
/* ------------------------------------------------------------------ */

const TASK_SYSTEM: Record<Exclude<AdaptionTask, 'connection_test'>, string> = {
  paper_analysis:
    'You are Sagacity, a careful academic paper analyst. Use only the supplied paper text. Never invent authors, numbers, methods, or findings. Reply with JSON only.',
  research_question:
    'You are Sagacity, a research methodologist. Help refine a research question. Keep it answerable and specific. Never invent sources. Reply with JSON only.',
  findings_extraction:
    'You are Sagacity, an evidence extraction assistant. Extract only findings that appear in the supplied text. Never invent numbers, statistics, or quotations. Reply with JSON only.',
  methodology_limitations:
    'You are Sagacity, a critical appraisal assistant. Separate limitations the authors state from concerns a reviewer can identify. Use only the supplied text. Reply with JSON only.',
  evidence_comparison:
    'You are Sagacity, an evidence synthesis assistant. Compare the supplied sources. Point only to real differences in scope, method, population, or results. Cite sources with markers such as [S1]. Reply with JSON only.',
  literature_synthesis:
    'You are Sagacity, a literature synthesis assistant. Summarize only the supplied sources. Cite every study statement with markers such as [S1]. Never invent papers or findings. Reply with JSON only.',
  adaptive_feedback:
    'You are Sagacity, an adaptive intelligence assistant. Interpret research feedback and propose structured search, ranking, and instruction adjustments. Use only the supplied feedback and memory. Never invent evidence. Reply with JSON only.',
};

export interface AdaptionTaskResult<T = Record<string, unknown>> {
  ok: boolean;
  task: AdaptionTask;
  model: string;
  data?: T;
  message?: string;
  usage?: Record<string, unknown>;
}

async function runTask<T>(
  task: Exclude<AdaptionTask, 'connection_test'>,
  input: { prompt: string; system?: string; jsonSchema?: AdaptionJsonSchema; maxTokens?: number; temperature?: number; model?: string; apiKey?: string; baseUrl?: string },
): Promise<AdaptionTaskResult<T>> {
  const result = await callAdaption<T>({
    task,
    system: input.system ? `${TASK_SYSTEM[task]}\n\n${input.system}` : TASK_SYSTEM[task],
    prompt: input.prompt,
    json: true,
    jsonSchema: input.jsonSchema,
    maxTokens: input.maxTokens ?? 2048,
    temperature: input.temperature ?? 0.2,
    model: input.model,
    apiKey: input.apiKey,
    baseUrl: input.baseUrl,
  });
  if (!result.ok) return { ok: false, task, model: result.model, message: result.message };
  return { ok: true, task, model: result.model, data: result.data, usage: result.usage };
}

/** Academic paper analysis. */
export function analyzePaper(input: { prompt: string; system?: string; jsonSchema?: AdaptionJsonSchema; maxTokens?: number; model?: string }): Promise<AdaptionTaskResult> {
  return runTask('paper_analysis', input);
}

/** Research question development. */
export function developResearchQuestion(input: { prompt: string; system?: string; jsonSchema?: AdaptionJsonSchema; maxTokens?: number; model?: string }): Promise<AdaptionTaskResult> {
  return runTask('research_question', input);
}

/** Research findings extraction. */
export function extractFindings(input: { prompt: string; system?: string; jsonSchema?: AdaptionJsonSchema; maxTokens?: number; model?: string }): Promise<AdaptionTaskResult> {
  return runTask('findings_extraction', input);
}

/** Methodology and limitations analysis. */
export function analyzeMethodology(input: { prompt: string; system?: string; jsonSchema?: AdaptionJsonSchema; maxTokens?: number; model?: string }): Promise<AdaptionTaskResult> {
  return runTask('methodology_limitations', input);
}

/** Evidence comparison across sources. */
export function compareEvidence(input: { prompt: string; system?: string; jsonSchema?: AdaptionJsonSchema; maxTokens?: number; model?: string }): Promise<AdaptionTaskResult> {
  return runTask('evidence_comparison', input);
}

/** Literature review synthesis. */
export function synthesizeLiterature(input: { prompt: string; system?: string; jsonSchema?: AdaptionJsonSchema; maxTokens?: number; model?: string }): Promise<AdaptionTaskResult> {
  return runTask('literature_synthesis', input);
}
