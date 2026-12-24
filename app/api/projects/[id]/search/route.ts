import { NextRequest } from 'next/server';
import { HttpError, mapProject, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { discoverProject, getProjectBundle, logActivity } from '@/server/agent';
import { truncate } from '@/server/evidence.js';
import { rateLimitUser, readJson, withExclusive, withRoute } from '@/server/http';
import { parseYear } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('search', user.id, 40, 10 * 60 * 1000);
    const { id } = await params;
    const body = await readJson(req);
    const query = truncate(
      String(body.query || '')
        .trim()
        .replace(/\s+/g, ' '),
      200,
    );
    if (query.length < 2) throw new HttpError(400, 'Enter a search query with at least 2 characters.');

    const rawFilters = body.filters && typeof body.filters === 'object' ? body.filters : {};
    const filters: any = {};
    if (typeof rawFilters.author === 'string' && rawFilters.author.trim()) filters.author = truncate(rawFilters.author.trim(), 80);
    if (typeof rawFilters.subject === 'string' && rawFilters.subject.trim()) filters.subject = truncate(rawFilters.subject.trim(), 80);
    const yearFrom = parseYear(rawFilters.yearFrom, 'start');
    const yearTo = parseYear(rawFilters.yearTo, 'end');
    if (yearFrom !== null) filters.yearFrom = yearFrom;
    if (yearTo !== null) filters.yearTo = yearTo;
    if (filters.yearFrom && filters.yearTo && filters.yearFrom > filters.yearTo) {
      throw new HttpError(400, 'The start year must not be after the end year.');
    }
    if (rawFilters.publicationStatus === 'peer-reviewed' || rawFilters.publicationStatus === 'preprint') {
      filters.publicationStatus = rawFilters.publicationStatus;
    }
    if (rawFilters.sort === 'newest' || rawFilters.sort === 'cited' || rawFilters.sort === 'relevance') filters.sort = rawFilters.sort;
    if (typeof rawFilters.openAccessOnly === 'boolean') filters.openAccessOnly = rawFilters.openAccessOnly;

    return withExclusive(`search:${user.id}:${id}`, 'search', async () => {
    await withUser(user.id, async (tx) => {
      const rows = await tx.query('select * from public.research_projects where id = $1', [id]);
      if (!rows.rows.length) throw new HttpError(404, 'Project not found.');
      const project = mapProject(rows.rows[0]);
      let queries = (project.queries || []).filter((q: string) => q.toLowerCase() !== query.toLowerCase());
      queries.unshift(query);
      queries = queries.slice(0, 6);
      const version = (Number(project.strategy?.version) || 1) + 1;
      const entry = {
        interpretation: 'Manual search query added by the researcher.',
        rationale: 'A custom query joins the active strategy for this discovery pass.',
        mode: 'manual',
        addedQueries: [query],
        removedQueries: [],
        changedAt: nowISO(),
      };
      const strategy = {
        ...(project.strategy || { version: 1 }),
        version,
        lastAdaptation: entry,
        history: [...(Array.isArray(project.strategy?.history) ? project.strategy.history : []), entry].slice(-8),
      };
      await tx.query('update public.research_projects set queries = $1::jsonb, strategy = $2::jsonb, updated_at = $3 where id = $4', [
        JSON.stringify(queries),
        JSON.stringify(strategy),
        nowISO(),
        id,
      ]);
      await logActivity(tx, id, user.id, 'strategy', 'Manual query added', query, {
        version,
        query,
        mode: 'manual',
      });
    });

    const discovery = await discoverProject(user.id, id, { queries: [query], limitPerQuery: 10, filters: Object.keys(filters).length ? filters : null });
    if (!discovery.totalFound && discovery.errors?.length) {
      throw new HttpError(502, discovery.errors[0]);
    }
    const bundle = await getProjectBundle(user.id, id);
    return { ...bundle, discovery };
    });
  });
}
