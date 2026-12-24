import { NextRequest, NextResponse } from 'next/server';
import { endSession } from '@/server/auth';
import { withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return withRoute(async () => {
    const res = NextResponse.json({ ok: true });
    await endSession(req, res);
    return res;
  });
}
