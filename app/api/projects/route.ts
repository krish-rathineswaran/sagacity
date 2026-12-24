import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { discoverProject, getProjectBundle, listProjects, logActivity } from '@/server/agent';
import { buildQueries, truncate } from '@/server/evidence.js';
import { remember } from '@/server/memory';
import { rateLimitUser, readJson, withRoute } from '@/server/http';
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

export async function GET(req: NextRequest) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const projects = await listProjects(user.id);
    return { projects };
  });
}

export async function POST(req: NextRequest) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('project-create', user.id, 20, 10 * 60 * 1000);
    const body = await readJson(req);
    const question = validateQuestion(body.question);
    const title = cleanTitle(body.title, question);
    const yearFrom = parseYear(body.yearFrom, 'start');
    const yearTo = parseYear(body.yearTo, 'end');
    verifyScope(yearFrom, yearTo);
    const openAccessOnly = Boolean(body.openAccessOnly);
    const maxSources = parseMaxSources(body.maxSources, 8);
    const focus = truncate(String(body.focus || '').trim(), 180);
    const queries: string[] = buildQueries(question, focus);
    const id = crypto.randomUUID();
    const now = nowISO();
    const strategy = {
      version: 1,
      createdAt: now,
      lastAdaptation: {
        interpretation: 'Initial search plan built from the research question.',
        rationale: 'Generated a question query, core-term queries, and review and empirical variants.',
        mode: 'initial',
        addedQueries: queries,
        removedQueries: [],
        changedAt: now,
      },
      history: [],
    };

    await withUser(user.id, async (tx) => {
      await tx.query(
        `insert into public.research_projects
          (id, user_id, title, question, focus, year_from, year_to, open_access_only, max_sources, stage, queries, strategy, review_draft, synthesis_stale, created_at, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'discover',$10::jsonb,$11::jsonb,'',false,$12,$12)`,
        [
          id,
          user.id,
          title,
          question,
          focus,
          yearFrom,
          yearTo,
          openAccessOnly,
          maxSources,
          JSON.stringify(queries),
          JSON.stringify(strategy),
          now,
        ],
      );
      await logActivity(tx, id, user.id, 'project', 'Project created', question, {});
      await logActivity(tx, id, user.id, 'strategy', 'Initial search plan created', `Queries: ${queries.join(', ')}`, {
        version: 1,
        queries,
        mode: 'initial',
      });
      await remember(tx, id, user.id, 'brief', 'Initial research brief', `Question: ${question}\nFocus: ${focus || 'general synthesis'}`, {
        yearFrom,
        yearTo,
        openAccessOnly,
        maxSources,
      });
    });

    let discovery: any = null;
    try {
      discovery = await discoverProject(user.id, id, { queries: queries.slice(0, 3), limitPerQuery: 6 });
    } catch (err) {
      discovery = {
        added: 0,
        includedAdded: 0,
        candidatesAdded: 0,
        totalFound: 0,
        queries,
        sourcesUsed: [],
        errors: [agentErrorText(err, 'Discovery failed.')],
      };
    }

    const bundle = await getProjectBundle(user.id, id);
    return NextResponse.json({ ...bundle, discovery }, { status: 201 });
  });
}
