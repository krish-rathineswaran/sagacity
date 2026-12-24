import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { HttpError, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { buildProjectBundle, getProjectBundle, logActivity } from '@/server/agent';
import { readJson, withRoute } from '@/server/http';
import { truncate } from '@/server/evidence.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const KINDS = new Set(['note', 'finding', 'theme', 'outline']);

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const bundle = await getProjectBundle(user.id, id);
    return { notes: bundle.notes };
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await readJson(req);
    const kind = KINDS.has(String(body.kind || 'note')) ? String(body.kind || 'note') : 'note';
    const content = truncate(String(body.content || '').trim(), 4000);
    const title = truncate(String(body.title || '').trim(), 140);
    if (!content && !title) throw new HttpError(400, 'Write a note or a title first.');
    const sourceIds = Array.isArray(body.sourceIds) ? body.sourceIds.map(String).slice(0, 12) : [];
    const now = nowISO();

    const bundle = await withUser(user.id, async (tx) => {
      const projectRows = await tx.query('select id from public.research_projects where id = $1', [id]);
      if (!projectRows.rows.length) throw new HttpError(404, 'Project not found.');
      await tx.query(
        `insert into public.research_notes (id, project_id, user_id, kind, title, content, source_ids, created_at, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$8)`,
        [crypto.randomUUID(), id, user.id, kind, title || truncate(content, 80), content, JSON.stringify(sourceIds), now],
      );
      await tx.query('update public.research_projects set updated_at = $1 where id = $2', [now, id]);
      await logActivity(tx, id, user.id, 'brief', `${kind === 'finding' ? 'Finding' : kind === 'theme' ? 'Theme' : 'Note'} saved`, truncate(title || content, 160), {
        kind,
      });
      return buildProjectBundle(tx, id);
    });
    return { ...bundle, ok: true };
  });
}
