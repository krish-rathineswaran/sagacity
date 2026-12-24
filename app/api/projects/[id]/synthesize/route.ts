import { NextRequest } from 'next/server';
import { requireAuth } from '@/server/auth';
import { getProjectBundle, synthesizeProject } from '@/server/agent';
import { consumeAIUse, rateLimitUser, readJsonOptional, withExclusive, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('synthesize', user.id, 30, 10 * 60 * 1000);
    const { id } = await params;
    const body = await readJsonOptional(req);
    if (body.allowAI !== false) consumeAIUse(user.id);
    return withExclusive(`synthesize:${user.id}:${id}`, 'synthesis', async () => {
      const synthesis = await synthesizeProject(user.id, id, user, { allowAI: body.allowAI !== false });
      const bundle = await getProjectBundle(user.id, id);
      return { ...bundle, synthesis };
    });
  });
}
