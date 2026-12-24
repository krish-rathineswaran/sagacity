import { NextRequest } from 'next/server';
import { HttpError, mapProject, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { getProjectBundle } from '@/server/agent';
import { readJson, withRoute } from '@/server/http';
import { truncate } from '@/server/evidence.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    return getProjectBundle(user.id, id);
  });
}

/** Organize a project: archive or restore it, and update its tags. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await readJson(req);
    const project = await withUser(user.id, async (tx) => {
      const rows = await tx.query('select * from public.research_projects where id = $1', [id]);
      if (!rows.rows.length) throw new HttpError(404, 'Project not found.');
      const current = mapProject(rows.rows[0]);
      const archived = body.archived !== undefined ? Boolean(body.archived) : current.archived;
      let tags = current.tags || [];
      if (body.tags !== undefined) {
        const arr = Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(',');
        tags = [];
        for (const raw of arr) {
          const tag = truncate(String(raw ?? '').trim(), 40);
          if (tag && !tags.some((t: string) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
          if (tags.length >= 12) break;
        }
      }
      const updated = await tx.query('update public.research_projects set archived = $1, tags = $2::jsonb, updated_at = $3 where id = $4 returning *', [
        archived,
        JSON.stringify(tags),
        nowISO(),
        id,
      ]);
      return mapProject(updated.rows[0]);
    });
    return getProjectBundle(user.id, id).then((bundle) => ({ ...bundle, project }));
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    await withUser(user.id, async (tx) => {
      const deleted = await tx.query('delete from public.research_projects where id = $1 returning id', [id]);
      if (!deleted.rows.length) throw new HttpError(404, 'Project not found.');
    });
    return { ok: true };
  });
}
