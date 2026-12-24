import { NextRequest } from 'next/server';
import { HttpError, mapPaper, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { buildProjectBundle, logActivity } from '@/server/agent';
import { callAI, getAIConfig, parseAIJson } from '@/server/ai.js';
import { buildSinglePaperPrompt, normalizePaperAnalysis, scanPaper, truncate } from '@/server/evidence.js';
import {
  PAPER_ANALYSIS_JSON_SCHEMA,
  PAPER_ANALYSIS_SCHEMA_NAME,
  PaperAnalysisZod,
  validateStructuredOutput,
} from '@/server/schemas';
import { remember } from '@/server/memory';
import {
  buildAdaptiveContextText,
  buildAdaptiveResearchContext,
  hasAdaptiveContext,
  loadProjectMemory,
  recordMemoryUse,
} from '@/server/adaptive';
import { buildEvidenceFromAI, buildEvidenceFromScan, replaceAutoEvidence } from '@/server/research';
import { consumeAIUse, rateLimitUser, readJsonOptional, withExclusive, withRoute } from '@/server/http';
import { agentErrorText } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; paperId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('analyze', user.id, 60, 10 * 60 * 1000);
    const { id, paperId } = await params;
    const body = await readJsonOptional(req);
    const requestedMode = body.mode === 'scan' ? 'scan' : 'ai';
    if (requestedMode === 'ai') consumeAIUse(user.id);

    return withExclusive(`analyze:${user.id}:${id}:${paperId}`, 'paper analysis', async () => {
    const prep = await withUser(user.id, async (tx) => {
      const projectRows = await tx.query('select * from public.research_projects where id = $1', [id]);
      if (!projectRows.rows.length) throw new HttpError(404, 'Project not found.');
      const paperRows = await tx.query('select * from public.papers where id = $1 and project_id = $2', [paperId, id]);
      if (!paperRows.rows.length) throw new HttpError(404, 'Source not found.');
      const docRows = await tx.query(
        "select full_text, page_count from public.paper_documents where paper_id = $1 and status = 'ready'",
        [paperId],
      );
      const memories = await loadProjectMemory(tx, id, user.id);
      return {
        paperRow: paperRows.rows[0],
        doc: docRows.rows[0] || null,
        adaptiveCtx: buildAdaptiveResearchContext(memories),
        adaptiveText: buildAdaptiveContextText(memories),
      };
    });

    const paper = mapPaper(prep.paperRow);
    let analysis: any = null;
    let modeUsed: 'ai' | 'scan' = 'scan';
    let modelUsed = '';
    let warning: string | null = null;
    let usedFullText = false;

    if (requestedMode === 'ai') {
      try {
        const fullText = prep.doc?.full_text || '';
        usedFullText = Boolean(fullText);
        const hasAbstract = Boolean(paper.abstract && paper.abstract.trim().length >= 30);
        if (!hasAbstract && !usedFullText) {
          throw new HttpError(400, 'This record has no abstract or full text, so AI analysis cannot go beyond its metadata.');
        }
        const { system, prompt: basePrompt } = buildSinglePaperPrompt(paper, fullText) as { system: string; prompt: string };
        const prompt = prep.adaptiveText
          ? `${basePrompt}\n\n${prep.adaptiveText}\nApply the researcher's earlier corrections as a style and standards guide. Never add facts that are not in the supplied text.`
          : basePrompt;
        const result: any = await callAI({
          userRow: user,
          system,
          prompt,
          json: true,
          maxTokens: 1900,
          temperature: 0.2,
          schemaName: PAPER_ANALYSIS_SCHEMA_NAME,
          schema: PAPER_ANALYSIS_JSON_SCHEMA as any,
          task: 'paper_analysis',
        });
        const parsed = parseAIJson(result.text);
        const validated = validateStructuredOutput(parsed, PaperAnalysisZod, 'The paper analysis');
        analysis = normalizePaperAnalysis(validated, { fullTextUsed: usedFullText, hasAbstract });
        modeUsed = 'ai';
        modelUsed = result.model || (getAIConfig(user) as any).model;
      } catch (err) {
        warning = `AI analysis was not used: ${agentErrorText(err, 'The AI provider did not answer.')}`;
        if (!paper.analysis || prep.paperRow.analysis_mode !== 'ai') {
          analysis = scanPaper(paper);
          modeUsed = 'scan';
        }
      }
    } else {
      analysis = scanPaper(paper);
      modeUsed = 'scan';
    }

    const corpus = `${paper.abstract || ''}\n${prep.doc?.full_text || ''}`;
    const bundle = await withUser(user.id, async (tx) => {
      const now = nowISO();
      if (analysis) {
        await tx.query('update public.papers set analysis = $1::jsonb, analysis_mode = $2, analysis_at = $3 where id = $4', [
          JSON.stringify(analysis),
          modeUsed,
          analysis.generatedAt || now,
          paperId,
        ]);
        // Replace auto-extracted evidence for this paper. User-added and
        // user-verified records are kept.
        const evidenceRows =
          modeUsed === 'ai' ? buildEvidenceFromAI(paper, analysis, prep.doc?.full_text || '') : buildEvidenceFromScan(paper, analysis);
        await replaceAutoEvidence(tx, id, user.id, paperId, evidenceRows, now);
        if (modeUsed === 'ai') {
          await logActivity(
            tx,
            id,
            user.id,
            'analysis',
            `AI paper brief created: ${paper.title}`,
            `Basis: ${analysis.basis === 'full-text' ? 'abstract and saved full text' : 'abstract and metadata only (incomplete)'}. ${evidenceRows.length} evidence record${
              evidenceRows.length === 1 ? '' : 's'
            } extracted.`,
            { paperId, mode: 'ai', usedFullText, basis: analysis.basis, evidence: evidenceRows.length },
          );
        }
        await remember(
          tx,
          id,
          user.id,
          'paper_analysis',
          `Paper brief: ${truncate(paper.title, 120)}`,
          String(analysis.summary || ''),
          {
            paperId,
            mode: modeUsed,
            model: modeUsed === 'ai' ? modelUsed : null,
            usedFullText,
            basis: analysis.basis || modeUsed,
            incomplete: Boolean(analysis.incomplete),
          },
        );
        if (modeUsed === 'ai' && hasAdaptiveContext(prep.adaptiveCtx)) {
          await recordMemoryUse(tx, {
            projectId: id,
            userId: user.id,
            feature: 'Paper analysis',
            ctx: prep.adaptiveCtx,
            detail: { paperId, model: modelUsed },
          });
        }
      }
      return buildProjectBundle(tx, id);
    });

    return {
      ...bundle,
      paper: bundle.papers.find((p: any) => p.id === paperId) || null,
      warning,
    };
    });
  });
}
