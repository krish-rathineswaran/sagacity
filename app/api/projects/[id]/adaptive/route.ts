import { NextRequest } from 'next/server';
import { HttpError, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { getAdaptiveSummary, updateAdaptiveMemory } from '@/server/adaptive';
import { acceptAdaptation, processFeedbackAdaptation, rejectAdaptation } from '@/server/adaptive-ai';
import { consumeAIUse, rateLimitUser, readJson, readJsonOptional, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Inspect the project's adaptive memory, adaptation records, feedback, metrics, and audit log. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    return withUser(user.id, (tx) => getAdaptiveSummary(tx, id, user.id));
  });
}

/**
 * Adaptive intelligence controls:
 *   { action: 'correct', memoryId, label?, detail?, confidence? }
 *   { action: 'reset', memoryId? }               (no memoryId resets one scope)
 *   { action: 'reset', scope: 'user' }           (resets general user preferences)
 *   { action: 'add', kind, label, detail?, confidence?, scope? }
 *   { action: 'deactivate' | 'activate', memoryId }
 *   { action: 'accept_adaptation' | 'reject_adaptation', adaptationId }
 *   { action: 'retry_adaptation' }               (retry queued feedback)
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('adaptive', user.id, 90, 10 * 60 * 1000);
    const { id } = await params;
    const body = await readJsonOptional(req);
    const action = String(body.action || '').trim();
    const allowed = [
      'correct',
      'reset',
      'add',
      'deactivate',
      'activate',
      'accept_adaptation',
      'reject_adaptation',
      'retry_adaptation',
    ];
    if (!allowed.includes(action)) {
      throw new HttpError(400, 'Choose a memory action: correct, reset, add, deactivate, activate, accept_adaptation, reject_adaptation, or retry_adaptation.');
    }

    if (action === 'accept_adaptation' || action === 'reject_adaptation') {
      const adaptationId = String(body.adaptationId || '').trim();
      if (!adaptationId) throw new HttpError(400, 'Choose an adaptation to review.');
      const result = await withUser(user.id, async (tx) => {
        const adaptation =
          action === 'accept_adaptation'
            ? await acceptAdaptation(tx, { projectId: id, userId: user.id, adaptationId })
            : await rejectAdaptation(tx, { projectId: id, userId: user.id, adaptationId });
        const summary = await getAdaptiveSummary(tx, id, user.id);
        return { adaptation, summary };
      });
      return { ...result, ok: true };
    }

    if (action === 'retry_adaptation') {
      consumeAIUse(user.id);
      const adaptation = await processFeedbackAdaptation(user.id, id);
      const summary = await withUser(user.id, (tx) => getAdaptiveSummary(tx, id, user.id));
      return { ok: adaptation.ok, adaptation, summary };
    }

    const result = await withUser(user.id, (tx) =>
      updateAdaptiveMemory(tx, {
        projectId: id,
        userId: user.id,
        action: action as 'correct' | 'reset' | 'add' | 'deactivate' | 'activate',
        memoryId: body.memoryId !== undefined ? String(body.memoryId || '') : undefined,
        kind: body.kind !== undefined ? String(body.kind || '') : undefined,
        label: body.label !== undefined ? String(body.label || '') : undefined,
        detail: body.detail !== undefined ? String(body.detail || '') : undefined,
        confidence: body.confidence !== undefined && body.confidence !== '' ? Number(body.confidence) : undefined,
        scope: body.scope === 'user' ? 'user' : body.scope === 'project' ? 'project' : undefined,
      }),
    );
    return { ...result, ok: true };
  });
}

// Keep readJson referenced for future JSON validation parity with other routes.
void readJson;
