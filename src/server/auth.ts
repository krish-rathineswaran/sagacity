import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { HttpError, nowISO, privilegedQuery, toISO } from './db';

const COOKIE_NAME = 'sagacity_session';
const SESSION_DAYS = 30;
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [saltHex, hashHex] = String(stored).split(':');
    if (!saltHex || !hashHex) return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function normalizeEmail(email: unknown): string {
  return String(email || '').trim().toLowerCase();
}

export function validateSignup(input: Record<string, any>): { name: string; email: string; password: string } {
  const cleanName = String(input.name || '').trim();
  const cleanEmail = normalizeEmail(input.email);
  const password = input.password;
  if (cleanName.length < 1 || cleanName.length > 70) {
    throw new HttpError(400, 'Enter your name (1–70 characters).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 254) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw new HttpError(400, 'Use a password with at least 8 characters.');
  }
  if (password.length > 200) {
    throw new HttpError(400, 'That password is too long.');
  }
  return { name: cleanName, email: cleanEmail, password };
}

/* ------------------------------------------------------------------ */
/* Session cookie + DB helpers                                         */
/* ------------------------------------------------------------------ */

function isSecureRequest(req: NextRequest): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  const forwardedProto = req.headers.get('x-forwarded-proto');
  if (forwardedProto && forwardedProto.split(',')[0].trim() === 'https') return true;
  return req.nextUrl.protocol === 'https:';
}

interface SessionCookieOptions {
  secure: boolean;
  sameSite: 'lax' | 'none';
  partitioned?: boolean;
}

/**
 * Over HTTPS the session cookie uses SameSite=None + Partitioned. A browser
 * does not send SameSite=Lax cookies on fetches from a cross-site iframe, so
 * the embedded preview panel would loop back to sign-in. Partitioned keeps
 * the cookie scoped to the top-level site, so other sites cannot use it.
 */
function sessionCookieOptions(req: NextRequest): SessionCookieOptions {
  if (isSecureRequest(req)) {
    return { secure: true, sameSite: 'none', partitioned: true };
  }
  return { secure: false, sameSite: 'lax' };
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  created_at: string | null;
  updated_at: string | null;
  ai_provider: string | null;
  ai_base_url: string | null;
  ai_model: string | null;
  ai_api_key: string | null;
  has_ai_key: boolean;
}

/** Privileged lookup used by auth, settings, and AI orchestration only. */
export async function loadAuthUserById(userId: string): Promise<AuthUser | null> {
  const users = await privilegedQuery('select * from public.users where id = $1', [userId]);
  if (!users.length) return null;
  const credentials = await privilegedQuery('select * from public.private_ai_credentials where user_id = $1', [userId]);
  const cred = credentials[0] || null;
  const user = users[0];
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    password_hash: user.password_hash,
    created_at: toISO(user.created_at),
    updated_at: toISO(user.updated_at),
    ai_provider: cred?.provider || null,
    ai_base_url: cred?.base_url || null,
    ai_model: cred?.model || null,
    ai_api_key: cred?.api_key || null,
    has_ai_key: Boolean(cred?.api_key),
  };
}

export async function loadAuthUserByEmail(email: string): Promise<AuthUser | null> {
  const rows = await privilegedQuery('select id from public.users where lower(email) = lower($1)', [normalizeEmail(email)]);
  if (!rows.length) return null;
  return loadAuthUserById(rows[0].id);
}

export async function getSessionToken(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(COOKIE_NAME)?.value || '';
  if (!token) return null;
  const tokenHash = hashToken(token);
  const sessions = await privilegedQuery('select token_hash, user_id, expires_at from public.sessions where token_hash = $1', [
    tokenHash,
  ]);
  const session = sessions[0];
  if (!session) return null;
  const expiresAt = new Date(session.expires_at).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    await privilegedQuery('delete from public.sessions where token_hash = $1', [tokenHash]);
    return null;
  }
  return session.user_id as string;
}

export async function getAuthUser(req: NextRequest): Promise<AuthUser | null> {
  const userId = await getSessionToken(req);
  if (!userId) return null;
  return loadAuthUserById(userId);
}

export async function requireAuth(req: NextRequest): Promise<AuthUser> {
  const user = await getAuthUser(req);
  if (!user) throw new HttpError(401, 'Please sign in to continue.');
  return user;
}

export async function startSession(res: NextResponse, req: NextRequest, userId: string): Promise<void> {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_SECONDS * 1000);
  await privilegedQuery(
    'insert into public.sessions (token_hash, user_id, expires_at, created_at) values ($1, $2, $3, $4)',
    [hashToken(token), userId, expires.toISOString(), nowISO()],
  );
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    path: '/',
    maxAge: SESSION_SECONDS,
    ...sessionCookieOptions(req),
  });
}

export async function endSession(req: NextRequest, res: NextResponse): Promise<void> {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (token) {
    await privilegedQuery('delete from public.sessions where token_hash = $1', [hashToken(token)]);
  }
  const options = sessionCookieOptions(req);
  res.cookies.set(COOKIE_NAME, '', {
    httpOnly: true,
    path: '/',
    maxAge: 0,
    ...options,
  });
  if (options.secure) {
    // Clear the non-partitioned cookie left by earlier top-level sessions.
    res.headers.append('Set-Cookie', `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  }
}

export async function cleanupExpiredSessions(): Promise<void> {
  await privilegedQuery('delete from public.sessions where expires_at < $1', [nowISO()]);
}
