import { NextRequest } from 'next/server';
import { HttpError } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { AI_PRESETS, buildConfigInput, testAIConfig } from '@/server/ai.js';
import { testAdaptionConnection } from '@/lib/ai/adaption';
import { testGroqConnection } from '@/lib/ai/groq';
import { consumeAIUse, rateLimit, readJson, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Connection tests for both engines.
 *   { target: 'adaptive' }                    tests Adaption Labs (server env only)
 *   { target: 'research', provider: 'groq' }  tests Groq (saved or server env)
 *   { provider, baseUrl, model, apiKey? }     tests any research provider
 * Keys are used on the server and never returned.
 */
export async function POST(req: NextRequest) {
  return withRoute(async () => {
    rateLimit('settings-test', req, 30, 15 * 60 * 1000);
    const user = await requireAuth(req);
    const body = await readJson(req);
    consumeAIUse(user.id);

    if (String(body.target || '') === 'adaptive') {
      // Always use the server-side Adaption Labs configuration.
      const result = await testAdaptionConnection();
      return {
        ok: result.ok,
        message: result.message,
        sample: result.sample,
        latencyMs: result.latencyMs,
        model: result.model,
      };
    }

    const provider = String(body.provider || '');
    if (!(AI_PRESETS as Record<string, any>)[provider]) throw new HttpError(400, 'Choose a supported AI provider.');

    const enteredKey = typeof body.apiKey === 'string' && body.apiKey.trim().length > 0;
    const canReuse = user.ai_provider === provider && !body.clearKey;

    if (provider === 'groq' && !enteredKey && !canReuse) {
      // No saved key: use the server GROQ_API_KEY/GROQ_MODEL.
      const result = await testGroqConnection({
        baseUrl: typeof body.baseUrl === 'string' && body.baseUrl.trim() ? body.baseUrl.trim() : undefined,
        model: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined,
      });
      return { ok: result.ok, message: result.message, sample: result.sample, latencyMs: result.latencyMs, model: result.model };
    }

    if (provider === 'adaption' && !enteredKey && !canReuse) {
      // No saved key: use the server ADAPTION_API_KEY/ADAPTION_MODEL.
      const result = await testAdaptionConnection({
        baseUrl: typeof body.baseUrl === 'string' && body.baseUrl.trim() ? body.baseUrl.trim() : undefined,
        model: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined,
      });
      return { ok: result.ok, message: result.message, sample: result.sample, latencyMs: result.latencyMs, model: result.model };
    }
    const config: any = buildConfigInput({
      provider,
      baseUrl: body.baseUrl,
      model: body.model,
      apiKey: body.apiKey,
      existingKey: canReuse ? user.ai_api_key || '' : '',
    });
    return testAIConfig(config);
  });
}
