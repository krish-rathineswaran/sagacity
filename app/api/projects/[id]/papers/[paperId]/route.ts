import { NextRequest } from 'next/server';
import { HttpError, nowISO, parseJSON, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { buildProjectBundle, logActivity } from '@/server/agent';
import { remember } from '@/server/memory';
import { recordFeedbackAndLearn } from '@/server/adaptive';
import { adaptAfterFeedback } from '@/server/adaptive-ai';
import { truncate } from '@/server/evidence.js';
import { readJson, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; paperId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id, paperId } = await params;
    const body = await readJson(req);
    if (typeof body.included !== 'boolean') throw new HttpError(400, 'Set included to true or false.');
    const wantIncluded = body.included as boolean;
    const rejectionReason = wantIncluded ? '' : truncate(String(body.reason || '').trim(), 240);

    const result = await withUser(user.id, async (tx) => {
      const projectRows = await tx.query('select * from public.research_projects where id = $1', [id]);
      if (!projectRows.rows.length) throw new HttpError(404, 'Project not found.');
      const projectRow = projectRows.rows[0];
      const paperRows = await tx.query('select * from public.papers where id = $1 and project_id = $2', [paperId, id]);
      if (!paperRows.rows.length) throw new HttpError(404, 'Source not found.');
      const paper = paperRows.rows[0];
      let feedbackRecorded = false;

      if (Boolean(paper.included) !== wantIncluded) {
        if (wantIncluded) {
          const countRows = await tx.query('select count(*)::int as n from public.papers where project_id = $1 and included = true', [id]);
          const count = Number(countRows.rows[0]?.n) || 0;
          if (count >= Number(projectRow.max_sources)) {
            throw new HttpError(
              400,
              `Source limit reached (${projectRow.max_sources}). Exclude a source or raise the limit in Edit brief.`,
            );
          }
        }
        await tx.query('update public.papers set included = $1, rejection_reason = $2 where id = $3', [
          wantIncluded,
          rejectionReason,
          paper.id,
        ]);
        await tx.query('update public.research_projects set synthesis_stale = true, updated_at = $1 where id = $2', [nowISO(), id]);
        await logActivity(
          tx,
          id,
          user.id,
          'library',
          `${wantIncluded ? 'Source accepted' : 'Source rejected'}: ${paper.title}`,
          wantIncluded
            ? 'The source now counts toward the synthesis evidence base.'
            : `The source stays in the library as a candidate.${rejectionReason ? ` Rejection reason: ${rejectionReason}` : ''}`,
          { paperId: paper.id, included: wantIncluded, rejectionReason },
        );
        // Adaptive learning: every accept and reject is a feedback event tied to
        // this user and project. A reject with a reason is explicit feedback; a
        // plain accept or reject is an inferred preference signal.
        await recordFeedbackAndLearn(tx, {
          projectId: id,
          userId: user.id,
          kind: wantIncluded ? 'paper_saved' : 'paper_rejected',
          note: rejectionReason,
          paper: {
            id: paper.id,
            title: paper.title,
            topics: parseJSON(paper.topics, []),
            venue: paper.venue,
            year: paper.year,
            relevance: paper.relevance,
            searchOrigin: paper.search_origin,
          },
          value: { included: wantIncluded, rejectionReason, searchOrigin: paper.search_origin || 'discovery' },
        });
        feedbackRecorded = true;
        if (!wantIncluded) {
          await remember(
            tx,
            id,
            user.id,
            'rejection',
            `Rejected: ${truncate(paper.title, 110)}`,
            rejectionReason ? `Reason: ${rejectionReason}` : 'No rejection reason was given.',
            { paperId: paper.id, rejectionReason },
          );
        }
      }
      return { bundle: await buildProjectBundle(tx, id), feedbackRecorded };
    });
    if (!result.feedbackRecorded) return result.bundle;
    const { adaptation, warning: adaptationWarning } = await adaptAfterFeedback(user.id, id);
    return { ...result.bundle, adaptation, adaptationWarning };
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; paperId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id, paperId } = await params;

    return withUser(user.id, async (tx) => {
      const projectRows = await tx.query('select * from public.research_projects where id = $1', [id]);
      if (!projectRows.rows.length) throw new HttpError(404, 'Project not found.');
      const paperRows = await tx.query('select * from public.papers where id = $1 and project_id = $2', [paperId, id]);
      if (!paperRows.rows.length) throw new HttpError(404, 'Source not found.');
      const paper = paperRows.rows[0];

      await tx.query('delete from public.papers where id = $1', [paper.id]);
      if (paper.included) {
        await tx.query('update public.research_projects set synthesis_stale = true, updated_at = $1 where id = $2', [nowISO(), id]);
      }
      await logActivity(
        tx,
        id,
        user.id,
        'library',
        `Source removed: ${paper.title}`,
        paper.included
          ? 'An included source was removed, so the synthesis needs a rebuild.'
          : 'A candidate was removed from the library.',
        { paperId: paper.id },
      );
      return buildProjectBundle(tx, id);
    });
  });
}
