import { NextRequest } from 'next/server';
import { HttpError, parseJSON, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { logActivity } from '@/server/agent';
import { getAdaptiveSummary, recordFeedbackAndLearn } from '@/server/adaptive';
import { adaptAfterFeedback } from '@/server/adaptive-ai';
import { rateLimitUser, readJson, withRoute } from '@/server/http';
import { truncate } from '@/server/evidence.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Explicit feedback on one recommended or included paper:
 *   { action: 'rate', rating: 1..5, note? }
 *   { action: 'correct', relevant?: boolean, note? | correction? }
 *   { action: 'save' | 'reject', note? }   (records feedback; inclusion is set by PATCH /papers/:id)
 * Every event is tied to the signed-in user and this project, and updates learned memory.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; paperId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('paper-feedback', user.id, 120, 10 * 60 * 1000);
    const { id, paperId } = await params;
    const body = await readJson(req);
    const action = String(body.action || '').trim();
    if (!['rate', 'correct', 'save', 'reject'].includes(action)) {
      throw new HttpError(400, 'Choose a feedback action: rate, correct, save, or reject.');
    }
    const note = truncate(String(body.note ?? body.correction ?? '').trim(), 400);

    let rating: number | null = null;
    if (action === 'rate') {
      const raw = body.rating === 'up' ? 5 : body.rating === 'down' ? 1 : Number(body.rating);
      if (!Number.isFinite(raw) || raw < 1 || raw > 5) {
        throw new HttpError(400, 'Give a rating from 1 to 5.');
      }
      rating = Math.round(raw);
    }
    let relevant: boolean | undefined;
    if (action === 'correct') {
      if (typeof body.relevant === 'boolean') relevant = body.relevant;
      if (relevant === undefined && !note) {
        throw new HttpError(400, 'Say what was wrong or mark the paper as relevant or not relevant.');
      }
    }

    const result = await withUser(user.id, async (tx) => {
      const projectRows = await tx.query('select id from public.research_projects where id = $1', [id]);
      if (!projectRows.rows.length) throw new HttpError(404, 'Project not found.');
      const paperRows = await tx.query('select * from public.papers where id = $1 and project_id = $2', [paperId, id]);
      if (!paperRows.rows.length) throw new HttpError(404, 'Source not found.');
      const paper = paperRows.rows[0];
      const outcome = await recordFeedbackAndLearn(tx, {
        projectId: id,
        userId: user.id,
        kind: action === 'rate' ? 'paper_rated' : action === 'correct' ? 'paper_corrected' : action === 'save' ? 'paper_saved' : 'paper_rejected',
        signal: 'explicit',
        targetType: 'paper',
        targetId: paperId,
        rating,
        note,
        paper: {
          id: paper.id,
          title: paper.title,
          topics: parseJSON(paper.topics, []),
          venue: paper.venue,
          year: paper.year,
          relevance: paper.relevance,
          searchOrigin: paper.search_origin,
        },
        value: {
          action,
          ...(relevant !== undefined ? { relevant } : {}),
          ...(note ? { correction: note } : {}),
        },
      });
      await logActivity(
        tx,
        id,
        user.id,
        'feedback',
        action === 'rate'
          ? `Paper rated ${rating}/5: ${truncate(paper.title, 100)}`
          : action === 'correct'
            ? `Paper feedback corrected: ${truncate(paper.title, 100)}`
            : action === 'save'
              ? `Paper marked relevant: ${truncate(paper.title, 100)}`
              : `Paper marked not relevant: ${truncate(paper.title, 100)}`,
        note
          ? `Note: ${note}`
          : outcome.memories.length
            ? `Learned ${outcome.memories.length} preference signal${outcome.memories.length === 1 ? '' : 's'}.`
            : 'Saved to the project feedback history.',
        { paperId, action, rating, memories: outcome.memories.map((m) => ({ kind: m.kind, label: m.label, confidence: m.confidence })) },
      );
      return outcome;
    });

    // Batched adaptation: ask the adaptive engine about the new feedback.
    // A failure never loses the feedback that was already saved.
    const { adaptation, warning: adaptationWarning } = await adaptAfterFeedback(user.id, id);
    const summary = await withUser(user.id, (tx) => getAdaptiveSummary(tx, id, user.id));
    return {
      feedback: result.feedback,
      memories: result.memories,
      decisions: result.decisions,
      adaptive: summary,
      adaptation,
      adaptationWarning,
    };
  });
}
