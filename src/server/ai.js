import { HttpError } from './errors.js';
import {
  ADAPTION_BASE_URL,
  ADAPTION_DEFAULT_MODEL,
  callAdaption,
  getAdaptionConfig,
  testAdaptionConnection,
} from '../lib/ai/adaption.ts';
import {
  CLOUDFLARE_BASE_URL_TEMPLATE,
  CLOUDFLARE_DEFAULT_MODEL,
  callCloudflare,
  getCloudflareConfig,
  isCloudflareBaseTemplate,
  testCloudflareConnection,
} from '../lib/ai/cloudflare.ts';
import { GROQ_BASE_URL, GROQ_DEFAULT_MODEL, callGroq, getGroqConfig, testGroqConnection } from '../lib/ai/groq.ts';

export const AI_PRESETS = {
  cloudflare: {
    label: 'Cloudflare Workers AI (primary research engine)',
    baseUrl: CLOUDFLARE_BASE_URL_TEMPLATE,
    model: CLOUDFLARE_DEFAULT_MODEL,
    note: 'Cloudflare Workers AI is tried first. Groq is used automatically when Cloudflare is rate-limited, out of quota, or unavailable. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN on the server. The base URL is built from the account ID.',
    requiresKey: true,
  },
  groq: {
    label: 'Groq (fallback research engine)',
    baseUrl: GROQ_BASE_URL,
    model: GROQ_DEFAULT_MODEL,
    note: 'Groq handles research questions, paper analysis, synthesis, and summaries when Cloudflare Workers AI is unavailable, rate-limited, or out of quota, or when Groq is selected here. Set GROQ_API_KEY and GROQ_MODEL on the server, or save a key here.',
    requiresKey: true,
  },
  adaption: {
    label: 'Adaptive engine',
    baseUrl: ADAPTION_BASE_URL,
    model: ADAPTION_DEFAULT_MODEL,
    note: 'The adaptive engine interprets research feedback and proposes search, ranking, and instruction adjustments. It is not used for ordinary paper analysis or synthesis.',
    requiresKey: true,
  },
  kilo: {
    label: 'Kilo Gateway (free, no key)',
    baseUrl: 'https://ai-gateway.kilo.ai/api/v1',
    model: 'upstage/solar-mini-4-5-free',
    note: 'Anonymous free models on Kilo AI Gateway (about 200 requests per hour per network). Free providers may log prompts; do not send private data.',
    requiresKey: false,
  },
  pollinations: {
    label: 'Pollinations (legacy free)',
    baseUrl: 'https://text.pollinations.ai',
    model: 'openai-fast',
    note: 'Legacy anonymous endpoint. Upstream availability has been unstable since 15 December 2026; use Kilo unless you have a key.',
    requiresKey: false,
  },
  openrouter: {
    label: 'OpenRouter (free models)',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    note: 'OpenAI-compatible endpoint. Free model IDs end in :free; limits depend on your account.',
    requiresKey: true,
  },
  'openai-compatible': {
    label: 'Custom (OpenAI-compatible)',
    baseUrl: '',
    model: '',
    note: 'Any online OpenAI-compatible chat completions endpoint.',
    requiresKey: false,
  },
};

const POLLINATIONS_MIN_GAP_MS = 47_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let aiQueue = Promise.resolve();
let lastFreeCallAt = 0;

function enqueue(task) {
  const run = aiQueue.then(task, task);
  aiQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function isForbiddenProvider({ provider = '', baseUrl = '', model = '' }) {
  const haystack = `${provider} ${baseUrl} ${model}`.toLowerCase();
  return /gemini|generativelanguage\.googleapis\.com|aistudio\.google\.com/.test(haystack);
}

function adaptionEnvConfig() {
  const cfg = getAdaptionConfig();
  return { baseUrl: cfg.baseUrl, model: cfg.model, apiKey: cfg.apiKey, ready: cfg.configured };
}

function cloudflareEnvConfig() {
  const cfg = getCloudflareConfig();
  return { baseUrl: cfg.baseUrl, model: cfg.model, apiKey: cfg.apiKey, ready: cfg.configured };
}

export function getAIConfig(userRow) {
  let provider;
  let baseUrl;
  let model;
  let apiKey;

  const envGroq = getGroqConfig();
  const envCloudflare = cloudflareEnvConfig();

  if (userRow && userRow.ai_provider && AI_PRESETS[userRow.ai_provider]) {
    provider = userRow.ai_provider;
    baseUrl = userRow.ai_base_url || '';
    model = userRow.ai_model || '';
    apiKey = userRow.ai_api_key || '';
    // Server environment keys are reused when no saved key exists. For Groq
    // and Adaption Labs the server can hold the only key.
    if (provider === 'groq') {
      return {
        provider,
        baseUrl: String(baseUrl || envGroq.baseUrl).replace(/\/+$/, ''),
        model: String(model || envGroq.model),
        apiKey: String(apiKey || envGroq.apiKey),
      };
    }
    if (provider === 'adaption') {
      const env = adaptionEnvConfig();
      return {
        provider,
        baseUrl: String(baseUrl || env.baseUrl).replace(/\/+$/, ''),
        model: String(model || env.model),
        apiKey: String(apiKey || env.apiKey),
      };
    }
    if (provider === 'cloudflare') {
      return {
        provider,
        baseUrl: String(baseUrl || envCloudflare.baseUrl).replace(/\/+$/, ''),
        model: String(model || envCloudflare.model),
        apiKey: String(apiKey || envCloudflare.apiKey),
      };
    }
  } else {
    // Primary research engine: Cloudflare Workers AI when the server configures
    // it, otherwise Groq. Adaption Labs is the adaptive engine and is only the
    // research engine when selected on purpose.
    const explicitProvider = (process.env.AI_PROVIDER || '').toLowerCase();
    const envAdaption = adaptionEnvConfig();
    if (explicitProvider === 'adaption') {
      provider = 'adaption';
      baseUrl = envAdaption.baseUrl;
      model = envAdaption.model;
      apiKey = envAdaption.apiKey;
    } else if (explicitProvider === 'cloudflare' || (envCloudflare.ready && (!explicitProvider || explicitProvider === 'groq'))) {
      provider = 'cloudflare';
      baseUrl = envCloudflare.baseUrl;
      model = envCloudflare.model;
      apiKey = envCloudflare.apiKey;
    } else if (explicitProvider === 'groq' || (envGroq.configured && !explicitProvider)) {
      provider = 'groq';
      baseUrl = envGroq.baseUrl;
      model = envGroq.model;
      apiKey = envGroq.apiKey;
    } else {
      provider = explicitProvider || 'kilo';
      baseUrl = process.env.AI_BASE_URL || '';
      model = process.env.AI_MODEL || '';
      apiKey = process.env.AI_API_KEY || '';
    }
  }

  if (!AI_PRESETS[provider]) provider = envCloudflare.ready ? 'cloudflare' : envGroq.configured ? 'groq' : 'kilo';
  const preset = AI_PRESETS[provider];
  const env = provider === 'adaption' ? adaptionEnvConfig() : provider === 'cloudflare' ? envCloudflare : provider === 'groq' ? envGroq : { baseUrl: '', model: '', apiKey: '' };
  return {
    provider,
    baseUrl: String(baseUrl || preset.baseUrl || env.baseUrl || '').replace(/\/+$/, ''),
    model: String(model || preset.model || env.model || ''),
    apiKey: String(apiKey || env.apiKey || ''),
  };
}

export function isAnonymousFreeConfig(config) {
  return config.provider === 'pollinations' && !config.apiKey && /text\.pollinations\.ai/i.test(config.baseUrl);
}

export function aiStatus(config) {
  const preset = AI_PRESETS[config.provider] || AI_PRESETS['openai-compatible'];
  const free = (config.provider === 'kilo' && !config.apiKey) || isAnonymousFreeConfig(config);
  const ready = Boolean(config.baseUrl && config.model) && (!preset.requiresKey || Boolean(config.apiKey));
  let mode = 'api';
  if (free) mode = 'free';
  else if (config.provider === 'pollinations') mode = 'keyed';
  let note = free
    ? preset.note
    : config.apiKey
      ? 'Online AI calls use your saved configuration.'
      : 'An API key is needed for this provider.';
  let envKey = false;
  if (config.provider === 'adaption') {
    const env = adaptionEnvConfig();
    envKey = Boolean(env.apiKey);
    if (config.apiKey && !env.apiKey) note = 'Using the saved adaptive engine key.';
    else if (env.apiKey) note = 'Using the server adaptive engine key from the environment.';
    if (!config.apiKey) note = 'The adaptive engine is not configured on the server.';
  }
  if (config.provider === 'cloudflare') {
    const env = getCloudflareConfig();
    envKey = Boolean(env.envKey);
    if (config.apiKey && env.envKey && config.apiKey === env.apiKey) {
      note = 'Using the server CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID from the environment. Groq is used when Cloudflare is unavailable.';
    } else if (config.apiKey) {
      note = 'Cloudflare Workers AI calls use your saved configuration.';
    }
    if (!config.apiKey) note = 'Cloudflare Workers AI is not configured on the server.';
  }
  if (config.provider === 'groq') {
    const env = getGroqConfig();
    envKey = Boolean(env.envKey);
    if (config.apiKey && env.envKey && config.apiKey === env.apiKey) note = 'Using the server GROQ_API_KEY from the environment.';
    else if (config.apiKey) note = 'Groq calls use your saved configuration.';
    if (!config.apiKey) note = 'Groq is not configured. Set GROQ_API_KEY on the server or save a key.';
  }
  return {
    provider: config.provider,
    providerLabel: preset.label,
    baseUrl: config.baseUrl,
    model: config.model,
    mode,
    hasKey: Boolean(config.apiKey),
    envKey,
    ready,
    note,
  };
}

export function buildConfigInput({ provider, baseUrl, model, apiKey, existingKey = '' }) {
  const cleanProvider = String(provider || '').trim();
  if (!AI_PRESETS[cleanProvider]) throw new HttpError(400, 'Choose a supported AI provider.');
  const preset = AI_PRESETS[cleanProvider];
  let cleanBase = String(baseUrl || preset.baseUrl || '').trim().replace(/\/+$/, '');
  const cleanModel = String(model || preset.model || '').trim();
  if (!cleanModel) throw new HttpError(400, 'Enter a model name.');
  if (cleanModel.length > 140) throw new HttpError(400, 'The model name is too long.');
  if (cleanProvider !== 'pollinations' && !cleanBase) {
    throw new HttpError(400, 'Enter the provider base URL.');
  }
  if (cleanBase) {
    let parsed;
    try {
      parsed = new URL(cleanBase);
    } catch {
      throw new HttpError(400, 'Enter a valid provider base URL.');
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new HttpError(400, 'The provider base URL must use http or https.');
    }
    cleanBase = parsed.toString().replace(/\/+$/, '');
  }
  if (isForbiddenProvider({ provider: cleanProvider, baseUrl: cleanBase, model: cleanModel })) {
    throw new HttpError(400, 'This endpoint is not supported. Use an OpenAI-compatible chat completions endpoint.');
  }
  let key = typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : existingKey || '';
  if (cleanProvider === 'groq' && !key) {
    const env = getGroqConfig();
    if (env.apiKey) key = env.apiKey;
    if (!key) throw new HttpError(400, 'Set GROQ_API_KEY on the server or enter an API key for Groq.');
  }
  if (cleanProvider === 'cloudflare') {
    const env = getCloudflareConfig();
    if (isCloudflareBaseTemplate(cleanBase)) cleanBase = env.baseUrl;
    if (!key) key = env.apiKey;
    if (!key) throw new HttpError(400, 'Set CLOUDFLARE_API_TOKEN on the server or enter an API token for Cloudflare.');
    if (!cleanBase) throw new HttpError(400, 'Set CLOUDFLARE_ACCOUNT_ID on the server or enter the Cloudflare base URL.');
  }
  if (cleanProvider === 'adaption') {
    const env = adaptionEnvConfig();
    if (!cleanBase) cleanBase = env.baseUrl;
    const cleanModelFinal = cleanModel || env.model;
    if (!cleanModelFinal) throw new HttpError(400, 'Enter a model name.');
    if (!key) key = env.apiKey;
    if (!key) throw new HttpError(400, 'The adaptive engine is not configured on the server.');
    if (key.length > 500) throw new HttpError(400, 'The API key is too long.');
    return { provider: cleanProvider, baseUrl: cleanBase, model: cleanModelFinal, apiKey: key };
  }
  if (key.length > 500) throw new HttpError(400, 'The API key is too long.');
  return { provider: cleanProvider, baseUrl: cleanBase, model: cleanModel, apiKey: key };
}

function chatCompletionsUrl(config) {
  const base = config.baseUrl.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(base)) return base;
  if (config.provider === 'pollinations') {
    if (/text\.pollinations\.ai/i.test(base)) return 'https://gen.pollinations.ai/v1/chat/completions';
    return `${base}/chat/completions`;
  }
  return `${base}/chat/completions`;
}

function friendlyHttpError(status, bodyText = '') {
  if (status === 401 || status === 403) return 'AI is not available right now. Try again later.';
  if (status === 404) return 'AI is not available right now. Try again later.';
  if (status === 429) return 'AI is busy right now. Try again shortly.';
  if (status === 400 && /model|alias/i.test(bodyText)) return 'AI is not available right now. Try again later.';
  if (status >= 500) return 'The AI service has a temporary problem. Try again shortly.';
  return `The AI service returned an error (HTTP ${status}).`;
}

function isRateLimitText(text) {
  return /free limit reached|too many requests|rate.?limit|quota exceeded|\b429\b/i.test(text.slice(0, 600));
}

async function callFreePollinations(config, fullPrompt) {
  if (lastFreeCallAt && Date.now() - lastFreeCallAt < POLLINATIONS_MIN_GAP_MS) {
    await sleep(POLLINATIONS_MIN_GAP_MS - (Date.now() - lastFreeCallAt));
  }
  const base = config.baseUrl.replace(/\/+$/, '');
  const url = `${base}/${encodeURIComponent(fullPrompt)}`;

  const attempt = async () => {
    lastFreeCallAt = Date.now();
    let res;
    try {
      res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'text/plain' },
        signal: AbortSignal.timeout(85_000),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new HttpError(503, 'AI took too long to answer. Try again.');
      }
      throw new HttpError(503, 'Could not reach AI. Check the network connection.');
    }
    const text = (await res.text().catch(() => '')).trim();
    return { res, text };
  };

  let { res, text } = await attempt();
  if (!res.ok || isRateLimitText(text) || !text) {
    const waitMatch = text.match(/wait\s+(\d+)\s+seconds/i);
    if (waitMatch) {
      const waitSec = Math.min(55, Number(waitMatch[1]) + 2);
      await sleep(waitSec * 1000);
      ({ res, text } = await attempt());
    }
  }
  if (!res.ok || isRateLimitText(text) || !text) {
    const waitMatch = text.match(/wait\s+(\d+)\s+seconds/i);
    if (waitMatch) {
      throw new HttpError(503, `AI is busy. Try again in about ${waitMatch[1]} seconds.`);
    }
    if (isRateLimitText(text)) throw new HttpError(503, 'AI has reached its rate limit. Try again later.');
    throw new HttpError(503, friendlyHttpError(res.status, text));
  }
  if (/^\s*</.test(text) && /<html/i.test(text)) {
    throw new HttpError(503, 'AI returned an invalid response. Try again later.');
  }
  return text.replace(/^```(?:json|text)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

function sanitizeSchemaName(name) {
  const clean = String(name || 'response').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
  return clean || 'response';
}

async function callChatCompletions(config, system, prompt, { json, maxTokens, temperature, schemaName = '', schema = null }) {
  const url = chatCompletionsUrl(config);
  const responseFormat = json
    ? schema && schemaName
      ? { type: 'json_schema', json_schema: { name: sanitizeSchemaName(schemaName), strict: true, schema } }
      : { type: 'json_object' }
    : null;
  const body = {
    model: config.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: json ? `${prompt}\n\nReturn ONLY one valid JSON object. No markdown fences. No commentary.` : prompt },
    ],
    temperature,
    max_tokens: maxTokens,
    stream: false,
    ...(responseFormat ? { response_format: responseFormat } : {}),
  };
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Title': 'Sagacity',
  };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  if (config.provider === 'openrouter') {
    headers['HTTP-Referer'] = process.env.APP_URL || 'https://sagacity.local';
  }

  const request = async () => {
    try {
      return await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new HttpError(503, 'AI took too long to answer. Try again.');
      }
      throw new HttpError(503, 'Could not reach AI. Check the network connection.');
    }
  };

  let res = await request();
  let raw = await res.text().catch(() => '');

  // Not every OpenAI-compatible provider/model accepts strict JSON Schema.
  // If it rejects the response_format, retry once with plain JSON mode.
  if (
    !res.ok &&
    responseFormat?.type === 'json_schema' &&
    [400, 404, 422].includes(res.status) &&
    /response_format|json_schema|json schema|schema|structured/i.test(raw)
  ) {
    body.response_format = { type: 'json_object' };
    res = await request();
    raw = await res.text().catch(() => '');
  }

  if (!res.ok) {
    let detail = raw.slice(0, 400);
    try {
      const parsed = JSON.parse(raw);
      detail = parsed?.error?.message || parsed?.message || detail;
    } catch {
      /* keep raw */
    }
    throw new HttpError(res.status === 503 ? 503 : 502, friendlyHttpError(res.status, detail));
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new HttpError(502, 'AI returned an unreadable response. Try again.');
  }
  const choice = data?.choices?.[0];
  const message = choice?.message?.content;
  let text = '';
  if (typeof message === 'string') text = message;
  else if (Array.isArray(message)) text = message.map((part) => part?.text || part?.content || '').join('');
  else if (typeof data?.content === 'string') text = data.content;
  text = text.trim();
  if (!text) {
    if (choice?.finish_reason === 'length') {
      throw new HttpError(502, 'The AI reply hit its limit before it finished. Try again with a shorter prompt.');
    }
    throw new HttpError(502, 'AI returned an empty answer. Try again.');
  }
  return text;
}

/**
 * Run one online AI completion. Every call goes through a queue so the free
 * anonymous endpoint is never hit concurrently.
 */
export function callAI({ userRow, config = null, system, prompt, json = false, maxTokens = 1200, temperature = 0.2, schemaName = '', schema = null, task = '' }) {
  const cfg = config || getAIConfig(userRow);
  return enqueue(async () => {
    if (!cfg.baseUrl || !cfg.model) {
      throw new HttpError(400, 'AI is not available right now. Try again later.');
    }
    if (isForbiddenProvider(cfg)) {
      throw new HttpError(400, 'AI is not available right now. Try again later.');
    }
    const free = isAnonymousFreeConfig(cfg);
    if (free) {
      const fullPrompt = `${system}\n\n---\n\n${prompt}${
        json ? '\n\nReturn ONLY the requested JSON object. No markdown fences. No commentary.' : ''
      }`;
      if (fullPrompt.length > 15_500) {
        throw new HttpError(413, 'The prompt is too long. Shorten it and try again.');
      }
      const text = await callFreePollinations(cfg, fullPrompt);
      return { text, model: cfg.model, provider: cfg.provider, mode: 'free' };
    }
    if (cfg.provider === 'cloudflare') {
      const outcome = await callCloudflare({
        system,
        prompt,
        json: Boolean(json),
        schemaName,
        schema,
        maxTokens,
        temperature,
        apiKey: cfg.apiKey,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
      });
      if (outcome.ok) {
        return { text: outcome.text, model: outcome.model, provider: 'cloudflare', mode: 'api' };
      }
      const fallback = getGroqConfig();
      if (fallback.configured) {
        const fallbackOutcome = await callGroq({
          system,
          prompt,
          json: Boolean(json),
          schemaName,
          schema,
          maxTokens,
          temperature,
          apiKey: fallback.apiKey,
          model: fallback.model,
          baseUrl: fallback.baseUrl,
        });
        if (fallbackOutcome.ok) {
          return { text: fallbackOutcome.text, model: fallbackOutcome.model, provider: 'groq', mode: 'api' };
        }
        const status = fallbackOutcome.code === 'rate_limited' ? 429 : fallbackOutcome.code === 'unauthorized' ? 502 : fallbackOutcome.code === 'timeout' ? 504 : 502;
        throw new HttpError(status, fallbackOutcome.message);
      }
      const status =
        outcome.code === 'rate_limited'
          ? 429
          : outcome.code === 'timeout'
            ? 504
            : outcome.code === 'capacity' || outcome.code === 'server_error'
              ? 503
              : 502;
      throw new HttpError(status, outcome.message);
    }
    if (cfg.provider === 'groq') {
      const outcome = await callGroq({
        system,
        prompt,
        json: Boolean(json),
        schemaName,
        schema,
        maxTokens,
        temperature,
        apiKey: cfg.apiKey,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
      });
      if (!outcome.ok) {
        const status = outcome.code === 'rate_limited' ? 429 : outcome.code === 'unauthorized' ? 502 : outcome.code === 'timeout' ? 504 : 502;
        throw new HttpError(status, outcome.message);
      }
      return { text: outcome.text, model: outcome.model, provider: 'groq', mode: 'api' };
    }
    if (cfg.provider === 'adaption') {
      const jsonSchema = json && schema && schemaName
        ? { name: schemaName, strict: true, schema }
        : undefined;
      const outcome = await callAdaption({
        system,
        prompt,
        json: Boolean(json),
        jsonSchema,
        maxTokens: Math.max(2048, Number(maxTokens) || 0),
        temperature,
        apiKey: cfg.apiKey,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
        task: task || 'literature_synthesis',
      });
      if (!outcome.ok) {
        const status = outcome.code === 'rate_limited' ? 429 : outcome.code === 'unauthorized' ? 502 : outcome.code === 'timeout' ? 504 : 502;
        throw new HttpError(status === 502 ? 502 : status, outcome.message);
      }
      return { text: outcome.text, model: outcome.model, provider: 'adaption', mode: 'api' };
    }
    const text = await callChatCompletions(cfg, system, prompt, { json, maxTokens, temperature, schemaName, schema });
    return { text, model: cfg.model, provider: cfg.provider, mode: cfg.apiKey ? 'keyed' : 'api' };
  });
}

export async function testAIConfig(config) {
  try {
    if (config?.provider === 'cloudflare') {
      const result = await testCloudflareConnection({
        apiKey: config.apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
      });
      return { ok: result.ok, message: result.message, sample: result.sample };
    }
    if (config?.provider === 'adaption') {
      const result = await testAdaptionConnection({
        apiKey: config.apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
      });
      return { ok: result.ok, message: result.message, sample: result.sample };
    }
    if (config?.provider === 'groq') {
      const result = await testGroqConnection({
        apiKey: config.apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
      });
      return { ok: result.ok, message: result.message, sample: result.sample };
    }
    const result = await callAI({
      config,
      system: 'You are a connection test. Follow the user instruction exactly.',
      prompt: 'Reply with only the word OK.',
      json: false,
      maxTokens: 64,
      temperature: 0,
    });
    return { ok: true, message: 'Connected to AI.', sample: result.text.slice(0, 60) };
  } catch (err) {
    return { ok: false, message: err?.message || 'Could not connect to AI.' };
  }
}

/** Extract the first complete JSON object from a model reply. */
export function parseAIJson(text) {
  if (typeof text !== 'string') throw new Error('AI reply is not text.');
  const source = text
    .replace(/^\uFEFF/, '')
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();

  const tryParse = (candidate) => {
    try {
      const cleaned = candidate.replace(/,\s*([}\]])/g, '$1');
      const value = JSON.parse(cleaned);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(source);
  if (direct) return direct;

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
        if (parsed) return parsed;
        start = -1;
      }
    }
  }
  throw new Error('The AI reply did not contain valid JSON.');
}
