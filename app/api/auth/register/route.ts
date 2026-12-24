import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { HttpError, nowISO, privilegedQuery, publicUser } from '@/server/db';
import { hashPassword, loadAuthUserById, startSession, validateSignup } from '@/server/auth';
import { aiStatus, getAIConfig } from '@/server/ai.js';
import { rateLimit, readJson, withRoute } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return withRoute(async () => {
    rateLimit('register', req, 20, 15 * 60 * 1000);
    const body = await readJson(req);
    const { name, email, password } = validateSignup(body);
    const existing = await privilegedQuery('select id from public.users where lower(email) = lower($1)', [email]);
    if (existing.length) throw new HttpError(409, 'An account already exists for this email. Sign in instead.');
    const id = crypto.randomUUID();
    const now = nowISO();
    await privilegedQuery(
      'insert into public.users (id, name, email, password_hash, created_at, updated_at) values ($1, $2, $3, $4, $5, $6)',
      [id, name, email, hashPassword(password), now, now],
    );
    const user = await loadAuthUserById(id);
    if (!user) throw new HttpError(500, 'The account was created but could not be loaded.');
    const res = NextResponse.json({ user: publicUser(user), ai: aiStatus(getAIConfig(user)) }, { status: 201 });
    await startSession(res, req, id);
    return res;
  });
}
