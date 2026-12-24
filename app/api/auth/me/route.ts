import { NextRequest } from 'next/server';
import { publicUser } from '@/server/db';
import { getAuthUser } from '@/server/auth';
import { aiStatus, getAIConfig } from '@/server/ai.js';
import { withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return withRoute(async () => {
    const user = await getAuthUser(req);
    if (!user) return { user: null, ai: null };
    return { user: publicUser(user), ai: aiStatus(getAIConfig(user)) };
  });
}
