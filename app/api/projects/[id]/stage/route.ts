import { NextRequest } from 'next/server';
import { HttpError, mapProject, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { readJson, withRoute } from '@/server/http';
import { STAGES } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await readJson(req);
    const stage = String(body.stage || '');
    if (!STAGES.has(stage)) throw new HttpError(400, 'Unknown workspace stage.');
    const project = await withUser(user.id, async (tx) => {
      const updated = await tx.query('update public.research_projects set stage = $1, updated_at = $2 where id = $3 returning *', [
        stage,
        nowISO(),
        id,
      ]);
      if (!updated.rows.length) throw new HttpError(404, 'Project not found.');
      return mapProject(updated.rows[0]);
    });
    return { project };
  });
}
