import { NextRequest } from 'next/server';
import { HttpError, mapProject, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { discoverProject, getProjectBundle, logActivity } from '@/server/agent';
import { buildQueries, truncate } from '@/server/evidence.js';
import { remember } from '@/server/memory';
import { recordQuestionChange, recordScopePreference } from '@/server/adaptive';
import { adaptAfterFeedback } from '@/server/adaptive-ai';
import { readJson, withRoute } from '@/server/http';
import {
  agentErrorText,
  cleanTitle,
  parseMaxSources,
  parseYear,
  validateQuestion,
  verifyScope,
} from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await readJson(req);

    const existing = await withUser(user.id, async (tx) => {
      const rows = await tx.query('select * from public.research_projects where id = $1', [id]);
      if (!rows.rows.length) throw new HttpError(404, 'Project not found.');
      const project = mapProject(rows.rows[0]);
      const included = await tx.query('select count(*)::int as n from public.papers where project_id = $1 and included = true', [id]);
      return { project, includedCount: Number(included.rows[0]?.n) || 0 };
    });

    const question = body.question !== undefined ? validateQuestion(body.question) : existing.project.question;
    const title = body.title !== undefined ? cleanTitle(body.title, question) : existing.project.title;
    const yearFrom = body.yearFrom !== undefined ? parseYear(body.yearFrom, 'start') : existing.project.yearFrom;
    const yearTo = body.yearTo !== undefined ? parseYear(body.yearTo, 'end') : existing.project.yearTo;
    verifyScope(yearFrom, yearTo);
    const openAccessOnly = body.openAccessOnly !== undefined ? Boolean(body.openAccessOnly) : existing.project.openAccessOnly;
    const maxSources =
      body.maxSources !== undefined ? parseMaxSources(body.maxSources, existing.project.maxSources) : existing.project.maxSources;
    const focus = body.focus !== undefined ? truncate(String(body.focus || '').trim(), 180) : existing.project.focus;
    const objectives = body.objectives !== undefined ? truncate(String(body.objectives || '').trim(), 1200) : existing.project.objectives || '';
    const cleanList = (value: unknown, fallback: string[], max = 12) => {
      if (value === undefined) return fallback;
      const arr = Array.isArray(value) ? value : String(value || '').split(',');
      const out: string[] = [];
      for (const raw of arr) {
        const item = truncate(String(raw ?? '').trim(), 60);
        if (item && !out.some((x) => x.toLowerCase() === item.toLowerCase())) out.push(item);
        if (out.length >= max) break;
      }
      return out;
    };
    const keywords = cleanList(body.keywords, existing.project.keywords || []);
    const tags = cleanList(body.tags, existing.project.tags || []);

    if (maxSources < existing.includedCount) {
      throw new HttpError(
        400,
        `${existing.includedCount} sources are included. Exclude sources before lowering the limit to ${maxSources}.`,
      );
    }

    const questionChanged = question !== existing.project.question;
    const focusChanged = focus !== existing.project.focus;
    const scopeChanged =
      yearFrom !== existing.project.yearFrom || yearTo !== existing.project.yearTo || openAccessOnly !== existing.project.openAccessOnly;
    const planChanged = questionChanged || focusChanged || scopeChanged;

    let queries: string[] = existing.project.queries || [];
    let strategy: any = { ...(existing.project.strategy || { version: 1 }) };
    let version = Number(strategy.version) || 1;
    let queriesToRun: string[] = [];

    if (planChanged) {
      const regenerate = questionChanged || focusChanged;
      queries = regenerate ? buildQueries(question, focus) : queries;
      version += 1;
      const interpretation = regenerate
        ? questionChanged
          ? 'Research question updated; search queries were regenerated.'
          : 'Research focus updated; search queries were regenerated.'
        : 'Scope filters updated; the top queries will run under the new filters.';
      const entry = {
        interpretation,
        rationale: regenerate
          ? 'The agent rebuilt its queries so the next discovery pass matches the revised brief.'
          : 'The agent kept the queries and will rerun the top ones with the new filters.',
        mode: 'brief',
        addedQueries: regenerate ? queries : [],
        removedQueries: regenerate ? existing.project.queries : [],
        changedAt: nowISO(),
      };
      strategy = {
        ...strategy,
        version,
        lastAdaptation: entry,
        history: [...(Array.isArray(strategy.history) ? strategy.history : []), entry].slice(-8),
      };
      queriesToRun = regenerate ? queries.slice(0, 3) : queries.slice(0, 2);
      if (!queriesToRun.length && queries.length) queriesToRun = queries.slice(0, 2);
    }

    const now = nowISO();
    await withUser(user.id, async (tx) => {
      const updated = await tx.query(
        `update public.research_projects
         set title = $1, question = $2, focus = $3, year_from = $4, year_to = $5, open_access_only = $6,
             max_sources = $7, queries = $8::jsonb, strategy = $9::jsonb,
             synthesis_stale = case when $10::boolean then true else synthesis_stale end,
             updated_at = $11, objectives = $12, keywords = $13::jsonb, tags = $14::jsonb
         where id = $15
         returning id`,
        [
          title,
          question,
          focus,
          yearFrom,
          yearTo,
          openAccessOnly,
          maxSources,
          JSON.stringify(queries),
          JSON.stringify(strategy),
          planChanged,
          now,
          objectives,
          JSON.stringify(keywords),
          JSON.stringify(tags),
          id,
        ],
      );
      if (!updated.rows.length) throw new HttpError(404, 'Project not found.');

      if (planChanged) {
        await logActivity(
          tx,
          id,
          user.id,
          'adaptation',
          'Research brief updated',
          `${strategy.lastAdaptation.interpretation} Queries: ${queries.join(', ')}`,
          { version, queries, yearFrom, yearTo, openAccessOnly, mode: 'brief' },
        );
        await remember(
          tx,
          id,
          user.id,
          'brief',
          'Research brief updated',
                      `Question: ${question}\nFocus: ${focus || 'general synthesis'}\nScope: ${yearFrom ?? 'any'}–${yearTo ?? 'present'}${openAccessOnly ? ', open access only' : ''}${objectives ? `\nObjectives: ${objectives}` : ''}${keywords.length ? `\nKeywords: ${keywords.join(', ')}` : ''}`,
          { version, queries, yearFrom, yearTo, openAccessOnly, objectives, keywords, tags },
        );
      } else {
        await logActivity(tx, id, user.id, 'brief', 'Project details updated', 'No change to the research plan or scope.', {});
      }

      // Adaptive learning: record changes to the research question, focus, and scope.
      if (planChanged) {
        await recordQuestionChange(tx, {
          projectId: id,
          userId: user.id,
          before: { question: existing.project.question, focus: existing.project.focus },
          after: { question, focus },
        });
        await recordScopePreference(tx, {
          projectId: id,
          userId: user.id,
          before: {
            yearFrom: existing.project.yearFrom,
            yearTo: existing.project.yearTo,
            openAccessOnly: Boolean(existing.project.openAccessOnly),
          },
          after: { yearFrom, yearTo, openAccessOnly },
        });
      }
    });

    const { adaptation, warning: adaptationWarning } = planChanged
      ? await adaptAfterFeedback(user.id, id)
      : { adaptation: null, warning: null };

    let discovery: any = null;
    if (planChanged) {
      try {
        discovery = await discoverProject(user.id, id, { queries: queriesToRun, limitPerQuery: 6 });
      } catch (err) {
        discovery = {
          added: 0,
          includedAdded: 0,
          candidatesAdded: 0,
          totalFound: 0,
          queries: queriesToRun,
          sourcesUsed: [],
          errors: [agentErrorText(err, 'Discovery failed.')],
        };
      }
    }

    const bundle = await getProjectBundle(user.id, id);
    return { ...bundle, discovery, changed: planChanged, adaptation, adaptationWarning };
  });
}
