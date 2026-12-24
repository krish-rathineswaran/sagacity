import { NextRequest } from 'next/server';
import { HttpError, mapProject, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { readJson, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PANELS = ['brief', 'library', 'paper', 'synthesis', 'review', 'agent'];

function cleanPanelList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(String).filter((id) => PANELS.includes(id)))];
}

/** Persist workspace customization: panel order, hidden panels, collapsed panels, citation style. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await readJson(req);
    const raw = body.layout && typeof body.layout === 'object' ? body.layout : body;
    const layout = {
      version: 1,
      order: cleanPanelList(raw.order),
      hidden: cleanPanelList(raw.hidden),
      collapsed: cleanPanelList(raw.collapsed),
      updatedAt: nowISO(),
    };
    const citationStyle = ['apa', 'mla', 'chicago', 'ieee'].includes(String(body.citationStyle || '')) ? String(body.citationStyle) : undefined;

    const project = await withUser(user.id, async (tx) => {
      const rows = await tx.query('select * from public.research_projects where id = $1', [id]);
      if (!rows.rows.length) throw new HttpError(404, 'Project not found.');
      const current = mapProject(rows.rows[0]);
      const nextStyle = citationStyle || current.citationStyle || 'apa';
      const updated = await tx.query(
        'update public.research_projects set layout = $1::jsonb, citation_style = $2, updated_at = $3 where id = $4 returning *',
        [JSON.stringify(layout), nextStyle, nowISO(), id],
      );
      return mapProject(updated.rows[0]);
    });
    return { project };
  });
}
