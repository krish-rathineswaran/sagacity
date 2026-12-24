import { NextRequest } from 'next/server';
import { requireAuth } from '@/server/auth';
import { discoverPaperCitations, getProjectBundle } from '@/server/agent';
import { rateLimitUser, readJsonOptional, withExclusive, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; paperId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('citations', user.id, 40, 10 * 60 * 1000);
    const { id, paperId } = await params;
    const body = await readJsonOptional(req);
    const direction = body.direction === 'references' ? 'references' : 'citations';
    const limit = Math.max(1, Math.min(Number(body.limit) || 12, 20));
    return withExclusive(`citations:${user.id}:${id}:${paperId}`, 'citation discovery', async () => {
      const discovery = await discoverPaperCitations(user.id, id, paperId, direction, limit);
      const bundle = await getProjectBundle(user.id, id);
      return { ...bundle, discovery };
    });
  });
}
