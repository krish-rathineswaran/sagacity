import { NextRequest } from 'next/server';
import { HttpError, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { buildProjectBundle } from '@/server/agent';
import { readJson, withRoute } from '@/server/http';
import { truncate } from '@/server/evidence.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; noteId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id, noteId } = await params;
    const body = await readJson(req);
    const bundle = await withUser(user.id, async (tx) => {
      const rows = await tx.query('select * from public.research_notes where id = $1 and project_id = $2', [noteId, id]);
      if (!rows.rows.length) throw new HttpError(404, 'Note not found.');
      const current = rows.rows[0];
      const title = body.title !== undefined ? truncate(String(body.title || '').trim(), 140) : current.title;
      const content = body.content !== undefined ? truncate(String(body.content || '').trim(), 4000) : current.content;
      if (!title && !content) throw new HttpError(400, 'A note needs a title or some text.');
      await tx.query('update public.research_notes set title = $1, content = $2, updated_at = $3 where id = $4', [
        title || truncate(content, 80),
        content,
        nowISO(),
        noteId,
      ]);
      return buildProjectBundle(tx, id);
    });
    return { ...bundle, ok: true };
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; noteId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id, noteId } = await params;
    const bundle = await withUser(user.id, async (tx) => {
      const deleted = await tx.query('delete from public.research_notes where id = $1 and project_id = $2 returning id', [noteId, id]);
      if (!deleted.rows.length) throw new HttpError(404, 'Note not found.');
      return buildProjectBundle(tx, id);
    });
    return { ...bundle, ok: true };
  });
}
