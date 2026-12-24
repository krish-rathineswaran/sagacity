import { NextRequest } from 'next/server';
import { HttpError, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { applyInboxAction, buildRecommendationInbox, INBOX_ACTIONS, type InboxAction } from '@/server/adaptive';
import { adaptAfterFeedback } from '@/server/adaptive-ai';
import { buildProjectBundle, logActivity } from '@/server/agent';
import { rateLimitUser, readJson, withRoute } from '@/server/http';
import { truncate } from '@/server/evidence.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ranked recommendations for this project, with the learned memory that adjusts the ranks. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    return withUser(user.id, (tx) => buildRecommendationInbox(tx, id, user.id));
  });
}

/**
 * Inbox actions for one recommended paper:
 *   { paperId, action: 'save' | 'reject', note? }
 *   { paperId, action: 'rate', rating: 1..5, note? }
 *   { paperId, action: 'correct', relevant?: boolean, note? | correction? }
 * Save and reject update inclusion. Every action records feedback and updates
 * this project's adaptive memory through the existing learning pipeline.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('recommendation-inbox', user.id, 120, 10 * 60 * 1000);
    const { id } = await params;
    const body = await readJson(req);
    const action = String(body.action || '').trim();
    if (!(INBOX_ACTIONS as readonly string[]).includes(action)) {
      throw new HttpError(400, 'Choose an inbox action: save, reject, rate, or correct.');
    }
    const paperId = String(body.paperId || '').trim();
    if (!paperId) throw new HttpError(400, 'Choose a paper for this action.');
    const note = truncate(String(body.note ?? body.correction ?? '').trim(), 400);
    const relevant = typeof body.relevant === 'boolean' ? body.relevant : undefined;

    const result = await withUser(user.id, async (tx) => {
      const outcome = await applyInboxAction(tx, {
        projectId: id,
        userId: user.id,
        paperId,
        action: action as InboxAction,
        rating: body.rating,
        note,
        relevant,
      });
      const title = truncate(outcome.paperTitle, 100);
      const titles: Record<InboxAction, string> = {
        save: `Recommendation saved: ${title}`,
        reject: `Recommendation rejected: ${title}`,
        rate: `Recommendation rated ${outcome.feedback.rating}/5: ${title}`,
        correct: `Recommendation corrected: ${title}`,
      };
      await logActivity(
        tx,
        id,
        user.id,
        'feedback',
        titles[action as InboxAction],
        note
          ? `Note: ${note}`
          : outcome.memories.length
            ? `Learned ${outcome.memories.length} preference signal${outcome.memories.length === 1 ? '' : 's'}.`
            : 'Saved to the project feedback history.',
        {
          paperId,
          action,
          inbox: true,
          includedChanged: outcome.includedChanged,
          rating: outcome.feedback.rating,
          memories: outcome.memories.map((m) => ({ kind: m.kind, label: m.label, confidence: m.confidence })),
        },
      );
      const inbox = await buildRecommendationInbox(tx, id, user.id);
      const bundle = await buildProjectBundle(tx, id);
      return {
        feedback: outcome.feedback,
        memories: outcome.memories,
        decisions: outcome.decisions,
        includedChanged: outcome.includedChanged,
        inbox,
        bundle,
      };
    });
    const { adaptation, warning: adaptationWarning } = await adaptAfterFeedback(user.id, id);
    return { ...result, ok: true, adaptation, adaptationWarning };
  });
}
