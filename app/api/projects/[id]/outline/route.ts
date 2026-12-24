import { NextRequest } from 'next/server';
import { HttpError, mapProject, nowISO, withUser, toISO } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { readJson, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Save the user's editable literature review outline (text) for this project. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await readJson(req);
    const draft = body.outline;
    if (typeof draft !== 'string') throw new HttpError(400, 'The outline must be text.');
    if (draft.length > 120000) throw new HttpError(400, 'The outline is too long to save.');
    const variant = ['themes', 'chronology', 'methodology', 'researchQuestion'].includes(String(body.variant || '')) ? String(body.variant) : '';
    const now = nowISO();
    const project = await withUser(user.id, async (tx) => {
      const rows = await tx.query('select * from public.research_projects where id = $1', [id]);
      if (!rows.rows.length) throw new HttpError(404, 'Project not found.');
      const current = mapProject(rows.rows[0]);
      const outline = { ...(current.outline || {}), text: draft, variant: variant || (current.outline || {}).variant || 'themes', updatedAt: now };
      const updated = await tx.query('update public.research_projects set outline = $1::jsonb, updated_at = $2 where id = $3 returning *', [
        JSON.stringify(outline),
        now,
        id,
      ]);
      return mapProject(updated.rows[0]);
    });
    return { project, outline: project.outline, updatedAt: toISO(project.updatedAt) };
  });
}
