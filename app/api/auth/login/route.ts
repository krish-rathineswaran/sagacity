import { NextRequest, NextResponse } from 'next/server';
import { HttpError, publicUser } from '@/server/db';
import { hashPassword, loadAuthUserByEmail, normalizeEmail, startSession, verifyPassword } from '@/server/auth';
import { aiStatus, getAIConfig } from '@/server/ai.js';
import { rateLimit, readJson, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DUMMY_HASH = hashPassword('sagacity-unknown-account-placeholder');

export async function POST(req: NextRequest) {
  return withRoute(async () => {
    rateLimit('login', req, 40, 15 * 60 * 1000);
    const body = await readJson(req);
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const user = await loadAuthUserByEmail(email);
    // Always run the slow password hash, even for an unknown email, so the
    // response time does not show which emails have accounts.
    const storedHash = user?.password_hash || DUMMY_HASH;
    const passwordOk = verifyPassword(password, storedHash);
    if (!user || !passwordOk) {
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    const res = NextResponse.json({ user: publicUser(user), ai: aiStatus(getAIConfig(user)) });
    await startSession(res, req, user.id);
    return res;
  });
}
