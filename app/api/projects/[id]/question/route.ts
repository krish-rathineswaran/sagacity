import { NextRequest } from 'next/server';
import { requireAuth } from '@/server/auth';
import { refineResearchQuestion } from '@/server/agent';
import { consumeAIUse, rateLimitUser, readJson, withRoute } from '@/server/http';
import { agentErrorText } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Generate or refine research questions with the primary research engine
 * (Groq) using the project memory as adaptive context. Never falls back to
 * fabricated questions: if the engine is unavailable the route returns a clear
 * error and the project stays unchanged.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('research-question', user.id, 30, 10 * 60 * 1000);
    consumeAIUse(user.id);
    const { id } = await params;
    const body = await readJson(req);
    try {
      const result = await refineResearchQuestion(user.id, id, user, {
        question: body.question !== undefined ? String(body.question || '') : undefined,
        focus: body.focus !== undefined ? String(body.focus || '') : undefined,
      });
      return { questions: result.questions, contextUsed: result.contextUsed };
    } catch (err: any) {
      if (err?.status) throw err;
      throw Object.assign(new Error(agentErrorText(err, 'The research engine could not generate questions right now.')), { status: 502 });
    }
  });
}
