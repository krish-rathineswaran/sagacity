import { NextRequest } from 'next/server';
import { HttpError, mapPaper, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { buildProjectBundle, logActivity } from '@/server/agent';
import { remember } from '@/server/memory';
import { correctPaperAnalysis } from '@/server/adaptive';
import { adaptAfterFeedback } from '@/server/adaptive-ai';
import { rateLimitUser, readJson, withRoute } from '@/server/http';
import { truncate } from '@/server/evidence.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Correct the AI-generated paper brief for one source.
 * Body: { corrections: { summary?, researchQuestion?, methodology?, dataset?, sampleSize?, conclusion?, mainFindings?, limitations? }, note? }
 * Corrections are saved on the paper, recorded as explicit feedback, and
 * learned as project memory so later briefs follow the same standard.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; paperId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('analysis-correction', user.id, 80, 10 * 60 * 1000);
    const { id, paperId } = await params;
    const body = await readJson(req);
    const corrections = body.corrections && typeof body.corrections === 'object' ? body.corrections : body.fields;
    if (!corrections || typeof corrections !== 'object' || Array.isArray(corrections)) {
      throw new HttpError(400, 'Send the corrected fields in a corrections object.');
    }
    const note = truncate(String(body.note || '').trim(), 300);

    const result = await withUser(user.id, async (tx) => {
      const correction = await correctPaperAnalysis(tx, {
        projectId: id,
        userId: user.id,
        paperId,
        corrections,
        note,
      });
      const paper = mapPaper(correction.paper);
      const fields = [...new Set(correction.memories.map((m) => m.label))];
      await logActivity(
        tx,
        id,
        user.id,
        'analysis',
        `AI brief corrected: ${truncate(paper.title, 100)}`,
        `The researcher corrected ${fields.join(', ') || 'the brief'}. The correction is kept with the brief and used as project memory for later analyses.`,
        { paperId, fields, note, memories: correction.memories.map((m) => ({ kind: m.kind, label: m.label, confidence: m.confidence })) },
      );
      await remember(
        tx,
        id,
        user.id,
        'analysis_correction',
        `AI brief corrected: ${truncate(paper.title, 100)}`,
        `Corrected fields: ${fields.join(', ') || 'none'}${note ? `. Note: ${note}` : ''}`,
        { paperId, fields, note: note || null },
      );
      const bundle = await buildProjectBundle(tx, id);
      return {
        ...bundle,
        paper: bundle.papers.find((p: any) => p.id === paperId) || paper,
        feedback: correction.feedback,
        memories: correction.memories,
        decisions: correction.decisions,
      };
    });
    const { adaptation, warning: adaptationWarning } = await adaptAfterFeedback(user.id, id);
    return { ...result, adaptation, adaptationWarning };
  });
}
