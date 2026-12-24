import { NextRequest } from 'next/server';
import { HttpError, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { readJson, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await readJson(req);
    const draft = body.draft;
    if (typeof draft !== 'string') throw new HttpError(400, 'Draft must be text.');
    if (draft.length > 120000) throw new HttpError(400, 'The draft is too long to save.');
    const now = nowISO();
    await withUser(user.id, async (tx) => {
      const updated = await tx.query('update public.research_projects set review_draft = $1, updated_at = $2 where id = $3 returning id', [
        draft,
        now,
        id,
      ]);
      if (!updated.rows.length) throw new HttpError(404, 'Project not found.');
    });
    return { reviewDraft: draft, updatedAt: now };
  });
}
