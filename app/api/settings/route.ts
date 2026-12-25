import { NextRequest } from 'next/server';
import { HttpError, nowISO, privilegedQuery, publicUser } from '@/server/db';
import { loadAuthUserById, requireAuth } from '@/server/auth';
import { AI_PRESETS, aiStatus, buildConfigInput, getAIConfig } from '@/server/ai.js';
import { getAdaptionConfig, isAdaptionConfigured } from '@/lib/ai/adaption';
import { getGroqConfig, isGroqConfigured } from '@/lib/ai/groq';
import { getCloudflareConfig, isCloudflareConfigured } from '@/lib/ai/cloudflare';
import { aiUsageFor, readJson, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Provider configuration is kept separate for the two engines:
 *   research — Groq (or a saved research provider) for research intelligence.
 *   adaptive — the adaptive engine for feedback interpretation.
 * Model names and key presence are shown here (Settings) only. Keys never leave
 * the server.
 */
function providerSummary(config: any, user: any) {
  const status = aiStatus(config);
  const adaption = getAdaptionConfig();
  const groq = getGroqConfig();
  const cloudflare = getCloudflareConfig();
  return {
    research: {
      provider: config.provider,
      label: status.providerLabel,
      model: config.model,
      ready: status.ready,
      mode: status.mode,
      hasKey: status.hasKey,
      envKey: Boolean(status.envKey),
      source: user?.ai_provider ? 'saved' : 'environment',
    },
    adaptive: {
      provider: 'adaption',
      label: 'Adaptive engine',
      model: adaption.model,
      baseUrl: adaption.baseUrl,
      ready: isAdaptionConfigured(),
      hasKey: Boolean(adaption.apiKey),
      envKey: Boolean(process.env.ADAPTION_API_KEY),
    },
    cloudflare: {
      configured: isCloudflareConfigured(),
      envKey: Boolean(cloudflare.envKey),
      model: cloudflare.model,
      baseUrl: cloudflare.baseUrl,
    },
    groq: {
      configured: isGroqConfigured(),
      envKey: Boolean(groq.envKey),
      model: groq.model,
      baseUrl: groq.baseUrl,
    },
  };
}

export async function GET(req: NextRequest) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const config: any = getAIConfig(user);
    const presets: Record<string, any> = {};
    for (const [key, value] of Object.entries(AI_PRESETS as Record<string, any>)) presets[key] = { ...value };
    return {
      provider: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      hasKey: Boolean(config.apiKey),
      usingEnv: !user.ai_provider,
      ai: aiStatus(config),
      aiUsage: aiUsageFor(user.id),
      ...providerSummary(config, user),
      presets,
    };
  });
}

export async function PUT(req: NextRequest) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const body = await readJson(req);
    const provider = String(body.provider || '');
    if (!(AI_PRESETS as Record<string, any>)[provider]) throw new HttpError(400, 'Choose a supported AI provider.');
    const canReuse = user.ai_provider === provider && !body.clearKey;
    const config: any = buildConfigInput({
      provider,
      baseUrl: body.baseUrl,
      model: body.model,
      apiKey: body.apiKey,
      existingKey: canReuse ? user.ai_api_key || '' : '',
    });
    const now = nowISO();
    await privilegedQuery(
      `insert into public.private_ai_credentials (user_id, provider, base_url, model, api_key, updated_at)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (user_id) do update set provider = excluded.provider, base_url = excluded.base_url,
         model = excluded.model, api_key = excluded.api_key, updated_at = excluded.updated_at`,
      [user.id, config.provider, config.baseUrl, config.model, config.apiKey || '', now],
    );
    await privilegedQuery('update public.users set updated_at = $1 where id = $2', [now, user.id]);
    const fresh = await loadAuthUserById(user.id);
    if (!fresh) throw new HttpError(404, 'User not found.');
    const freshConfig = getAIConfig(fresh);
    return {
      ai: aiStatus(freshConfig),
      ...providerSummary(freshConfig, fresh),
      user: publicUser(fresh),
      message: 'AI settings saved.',
    };
  });
}
