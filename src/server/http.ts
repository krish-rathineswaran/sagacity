import { NextRequest, NextResponse } from 'next/server';
import { HttpError } from './errors.js';

/* ------------------------------------------------------------------ */
/* In-memory rate limits                                               */
/* ------------------------------------------------------------------ */

interface Bucket {
  start: number;
  count: number;
}

const globalForLimits = globalThis as unknown as { __sagacityRateLimits?: Map<string, Bucket> };
const buckets: Map<string, Bucket> = globalForLimits.__sagacityRateLimits || new Map();
globalForLimits.__sagacityRateLimits = buckets;

function clientKey(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'local';
}

function limitByKey(name: string, id: string, max: number, windowMs: number): void {
  const key = `${name}:${id || 'local'}`;
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now - entry.start > windowMs) {
    buckets.set(key, { start: now, count: 1 });
  } else {
    entry.count += 1;
    if (entry.count > max) {
      const waitSec = Math.max(1, Math.ceil((entry.start + windowMs - now) / 1000));
      const waitText = waitSec >= 120 ? `${Math.ceil(waitSec / 60)} minutes` : `${waitSec} seconds`;
      const limited = new HttpError(429, `Too many requests. Try again in ${waitText}.`) as HttpError & { details?: unknown };
      limited.details = { retryAfter: waitSec };
      throw limited;
    }
  }
  // Opportunistic cleanup so the map cannot grow without bound.
  if (buckets.size > 5000) {
    for (const [bucketKey, bucket] of buckets) {
      if (now - bucket.start > 60 * 60 * 1000) buckets.delete(bucketKey);
    }
  }
}

/** Rate limit by client IP. Use for sign-in, sign-up, and other anonymous routes. */
export function rateLimit(name: string, req: NextRequest, max: number, windowMs: number): void {
  limitByKey(name, clientKey(req), max, windowMs);
}

/** Rate limit by signed-in user id. Use for expensive research actions. */
export function rateLimitUser(name: string, userId: string, max: number, windowMs: number): void {
  limitByKey(name, userId, max, windowMs);
}

/* ------------------------------------------------------------------ */
/* Daily AI usage cap per user                                         */
/* ------------------------------------------------------------------ */

interface UsageEntry {
  day: string;
  count: number;
  last: number;
}

const globalForUsage = globalThis as unknown as { __sagacityAIUsage?: Map<string, UsageEntry> };
const aiUsage: Map<string, UsageEntry> = globalForUsage.__sagacityAIUsage || new Map();
globalForUsage.__sagacityAIUsage = aiUsage;

const DEFAULT_AI_DAILY_LIMIT = 30;

function usageDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function nextUtcMidnight(now: number): number {
  const date = new Date(now);
  date.setUTCHours(24, 0, 0, 0);
  return date.getTime();
}

/** AI uses allowed per user per UTC day. Set AI_DAILY_USE_LIMIT on the server to change it. */
export function aiDailyLimit(): number {
  const raw = Number(process.env.AI_DAILY_USE_LIMIT || 0);
  return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : DEFAULT_AI_DAILY_LIMIT;
}

export interface AIUsageSummary {
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string;
}

/** Read-only view of today's AI uses for a signed-in user. */
export function aiUsageFor(userId: string): AIUsageSummary {
  const now = Date.now();
  const entry = aiUsage.get(userId || 'local');
  const used = entry && entry.day === usageDay(now) ? entry.count : 0;
  const limit = aiDailyLimit();
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetsAt: new Date(nextUtcMidnight(now)).toISOString(),
  };
}

/**
 * Count one AI feature use against the user's daily cap. Throws 429 when the
 * cap is reached. Call this before a route makes a model request.
 */
export function consumeAIUse(userId: string): AIUsageSummary {
  const now = Date.now();
  const day = usageDay(now);
  const limit = aiDailyLimit();
  const key = userId || 'local';
  const entry = aiUsage.get(key);
  const used = entry && entry.day === day ? entry.count : 0;
  if (used >= limit) {
    const waitSec = Math.max(1, Math.ceil((nextUtcMidnight(now) - now) / 1000));
    const limited = new HttpError(
      429,
      `You reached the daily AI limit (${limit} uses per day). The limit resets at 00:00 UTC.`,
    ) as HttpError & { details?: unknown };
    limited.details = { retryAfter: waitSec, limit, remaining: 0 };
    throw limited;
  }
  const next = used + 1;
  aiUsage.set(key, { day, count: next, last: now });
  if (aiUsage.size > 5000) {
    for (const [entryKey, value] of aiUsage) {
      if (now - value.last > 48 * 60 * 60 * 1000) aiUsage.delete(entryKey);
    }
  }
  return {
    used: next,
    limit,
    remaining: Math.max(0, limit - next),
    resetsAt: new Date(nextUtcMidnight(now)).toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Duplicate-processing guard                                          */
/* ------------------------------------------------------------------ */

const globalForLocks = globalThis as unknown as { __sagacityInflight?: Set<string> };
const inflight: Set<string> = globalForLocks.__sagacityInflight || new Set();
globalForLocks.__sagacityInflight = inflight;

/**
 * Run one heavy action at a time per key (for example, one synthesis per
 * project). A double click or a second tab gets a clear 409 instead of
 * running the work twice.
 */
export async function withExclusive<T>(key: string, actionLabel: string, fn: () => Promise<T>): Promise<T> {
  if (inflight.has(key)) {
    throw new HttpError(409, `This ${actionLabel} is already running. Wait for it to finish, then try again.`);
  }
  inflight.add(key);
  try {
    return await fn();
  } finally {
    inflight.delete(key);
  }
}

/* ------------------------------------------------------------------ */
/* JSON helpers                                                        */
/* ------------------------------------------------------------------ */

const MAX_BODY_BYTES = 200_000;

async function readBodyObject(req: NextRequest): Promise<Record<string, any>> {
  const declared = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new HttpError(413, 'The request is too large. Shorten the text and try again.');
  }
  const text = await req.text().catch(() => '');
  if (text.length > MAX_BODY_BYTES) {
    throw new HttpError(413, 'The request is too large. Shorten the text and try again.');
  }
  return { text };
}

export async function readJson(req: NextRequest): Promise<Record<string, any>> {
  const { text } = await readBodyObject(req);
  try {
    const body = JSON.parse(text);
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new HttpError(400, 'The request body must be a JSON object.');
    }
    return body as Record<string, any>;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'The request body is not valid JSON.');
  }
}

export async function readJsonOptional(req: NextRequest): Promise<Record<string, any>> {
  const { text } = await readBodyObject(req);
  if (!text.trim()) return {};
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, any>) : {};
  } catch {
    throw new HttpError(400, 'The request body is not valid JSON.');
  }
}

/* ------------------------------------------------------------------ */
/* Error + response helpers                                            */
/* ------------------------------------------------------------------ */

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Map database and network failures to short, useful messages. */
function databaseMessage(err: any): { status: number; message: string } | null {
  const code = String(err?.code || '');
  const message = String(err?.message || '');
  if (code === '22P02') return { status: 400, message: 'The project or item ID is not valid.' };
  if (code === '23503') return { status: 409, message: 'That change refers to a record that no longer exists. Reload and try again.' };
  if (code === '23505') return { status: 409, message: 'That record already exists.' };
  if (code === '57014' || /statement timeout|canceling statement due to statement timeout/i.test(message)) {
    return { status: 503, message: 'The database query took too long. Try again.' };
  }
  if (code === '53300' || code === '53400') return { status: 503, message: 'The server is busy right now. Try again shortly.' };
  if (
    ['08000', '08001', '08003', '08004', '08006', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET'].includes(code) ||
    /connection terminated|timeout expired|connect ECONNREFUSED|getaddrinfo/i.test(message)
  ) {
    return { status: 503, message: 'The database is not reachable right now. Try again shortly.' };
  }
  return null;
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    const headers: Record<string, string> = { ...NO_STORE };
    const retryAfter = (err as any).details?.retryAfter;
    if (err.status === 429 && retryAfter) headers['Retry-After'] = String(retryAfter);
    return NextResponse.json({ error: err.message, details: (err as any).details || undefined }, { status: err.status, headers });
  }
  const mapped = databaseMessage(err as any);
  if (mapped) {
    return NextResponse.json({ error: mapped.message }, { status: mapped.status, headers: NO_STORE });
  }
  console.error('[api] unhandled error:', err);
  return NextResponse.json({ error: 'Something went wrong on the server. Try again.' }, { status: 500, headers: NO_STORE });
}

/** Run a handler and turn its return value (or error) into a Response. */
export async function withRoute(fn: () => Promise<unknown>): Promise<Response> {
  try {
    const result = await fn();
    if (result instanceof Response) return result;
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    return errorResponse(err);
  }
}

export function truncateClientText(text: unknown, max: number): string {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}
