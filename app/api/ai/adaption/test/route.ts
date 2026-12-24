import { NextRequest } from 'next/server';
import { requireAuth } from '@/server/auth';
import { consumeAIUse, rateLimitUser, withRoute } from '@/server/http';
import { testAdaptionConnection } from '@/lib/ai/adaption';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Server-side connection test for the deployed Adaption Labs model.
 * Requires a signed-in user. Never returns the API key.
 */
export async function POST(req: NextRequest) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('adaption-test', user.id, 10, 10 * 60 * 1000);
    consumeAIUse(user.id);
    // Use the server environment only (ADAPTION_API_KEY, ADAPTION_MODEL).
    // A request body can select a model, but never an API key.
    const result = await testAdaptionConnection();
    return {
      ok: result.ok,
      status: result.ok ? 'ok' : 'failed',
      message: result.message,
      model: result.model,
      task: result.task,
      sample: result.sample,
      latencyMs: result.latencyMs,
      configured: Boolean(process.env.ADAPTION_API_KEY || process.env.ADAPTION_MODEL),
    };
  });
}
