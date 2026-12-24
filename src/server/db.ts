import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { HttpError } from './errors.js';
import { nowISO } from './time.js';

export { HttpError, nowISO };

export type Row = Record<string, any>;

export interface DbTx {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface DbInfo {
  mode: 'supabase' | 'pglite';
  target: string;
}

interface DbState {
  initPromise: Promise<void> | null;
  pglite: PGlite | null;
  pool: Pool | null;
  lock: Promise<unknown>;
}

const globalForDb = globalThis as unknown as { __sagacityDb?: DbState };

function state(): DbState {
  if (!globalForDb.__sagacityDb) {
    globalForDb.__sagacityDb = { initPromise: null, pglite: null, pool: null, lock: Promise.resolve() };
  }
  return globalForDb.__sagacityDb;
}

/**
 * Return DATABASE_URL only when it looks like a real connection string.
 * Dashboard templates contain placeholders such as `[YOUR-PASSWORD]`; using
 * one only causes every request to fail, so treat it as unset.
 */
export function configuredDatabaseUrl(): string | null {
  const url = (process.env.DATABASE_URL || '').trim();
  if (!url) return null;
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    /* keep the raw value */
  }
  // Placeholder templates look like `[YOUR-PASSWORD]`, `<password>`, or
  // `YOUR_PASSWORD`. Real passwords may contain brackets, so only match
  // explicit placeholder markers.
  if (/YOUR[-_ ]?PASSWORD|YOUR[-_ ]?DB|\[YOUR|PLACEHOLDER|<[^>]*>/i.test(decoded)) {
    return null;
  }
  return url;
}

export function isLocalDb(): boolean {
  return !configuredDatabaseUrl();
}

function localDir(): string {
  return process.env.PGLITE_DATA_DIR || path.join(process.cwd(), '.data', 'pgdata');
}

function migrationSql(): string {
  const dir = path.join(process.cwd(), 'supabase', 'migrations');
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  if (!files.length) throw new Error('No database migration files were found.');
  return files.map((name) => fs.readFileSync(path.join(dir, name), 'utf8')).join('\n\n');
}

function useSslFor(url: string): boolean {
  return /supabase\.co|supabase\.com|sslmode=require|sslmode=verify/i.test(url);
}

/** Local-only bootstrap: Supabase already provides these roles and auth.uid(). */
const LOCAL_BOOTSTRAP_SQL = `
do $bootstrap$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'create role anon nologin';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'create role authenticated nologin';
  end if;
end
$bootstrap$;

create schema if not exists auth;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'sub',
    ''
  )::uuid
$$;

grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
`;

function withLocalLock<T>(fn: () => Promise<T>): Promise<T> {
  const s = state();
  const run = s.lock.then(fn, fn);
  s.lock = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function initialize(): Promise<void> {
  const s = state();
  const sql = migrationSql();
  const configuredUrl = configuredDatabaseUrl();
  if (process.env.DATABASE_URL && !configuredUrl) {
    console.warn('[db] DATABASE_URL still contains a placeholder password. Using the local database instead.');
  }

  if (configuredUrl) {
    const url = configuredUrl;
    const pool = new Pool({
      connectionString: url,
      ssl: useSslFor(url) ? { rejectUnauthorized: false } : undefined,
      max: 5,
      connectionTimeoutMillis: 20_000,
      idleTimeoutMillis: 30_000,
    });
    try {
      // Idempotent migration. On Supabase this runs as the privileged connection
      // role; auth.uid() and the anon/authenticated roles already exist.
      await pool.query(sql);
      s.pool = pool;
      return;
    } catch (err: any) {
      const reason = err?.code === '28P01' || /password authentication/i.test(String(err?.message))
        ? 'the database rejected user/password authentication'
        : String(err?.message || 'connection failed').slice(0, 200);
      console.error(`[db] Could not use DATABASE_URL (${reason}). Falling back to the local database.`);
      await pool.end().catch(() => undefined);
    }
  }

  const dir = localDir();
  const memory = dir === ':memory:' || dir === 'memory://';
  if (!memory) fs.mkdirSync(dir, { recursive: true });
  const db = memory ? new PGlite() : new PGlite(dir);
  s.pglite = db;
  await db.exec(LOCAL_BOOTSTRAP_SQL);
  await db.exec(sql);
}

export function initDb(): Promise<void> {
  const s = state();
  if (!s.initPromise) {
    s.initPromise = initialize().catch((err) => {
      s.initPromise = null;
      throw err;
    });
  }
  return s.initPromise;
}

/** Run a server-only query as the privileged table owner (bypasses RLS). */
export async function privilegedQuery<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const s = state();
  await initDb();
  if (s.pglite) {
    return withLocalLock(async () => {
      const result = await s.pglite!.query(sql, params as any[]);
      return result.rows as T[];
    });
  }
  if (!s.pool) throw new Error('Database is not initialized.');
  const result = await s.pool.query(sql, params as any[]);
  return result.rows as T[];
}

/**
 * Run a callback inside a transaction authenticated as `userId`.
 * `request.jwt.claims` is set locally and the role is switched to
 * `authenticated`, so Postgres RLS policies (auth.uid()) are enforced.
 */
export async function withUser<T>(userId: string, fn: (tx: DbTx) => Promise<T>): Promise<T> {
  if (!userId) throw new HttpError(401, 'Please sign in to continue.');
  const s = state();
  await initDb();
  const claims = JSON.stringify({ sub: userId, role: 'authenticated' });

  if (s.pglite) {
    return withLocalLock(() =>
      s.pglite!.transaction(async (tx: any) => {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
        await tx.query('set local role authenticated');
        const wrapped: DbTx = {
          query: async <R extends Row = Row>(sql: string, params: unknown[] = []) => {
            const result = await tx.query(sql, params as any[]);
            return { rows: result.rows as R[] };
          },
        };
        return fn(wrapped);
      }),
    );
  }

  if (!s.pool) throw new Error('Database is not initialized.');
  const client = await s.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    await client.query('SET LOCAL ROLE authenticated');
    const wrapped: DbTx = {
      query: async <R extends Row = Row>(sql: string, params: unknown[] = []) => {
        const result = await client.query(sql, params as any[]);
        return { rows: result.rows as R[] };
      },
    };
    const result = await fn(wrapped);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore rollback errors */
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function closeDb(): Promise<void> {
  const s = state();
  if (s.pglite) {
    await s.pglite.close();
    s.pglite = null;
  }
  if (s.pool) {
    await s.pool.end();
    s.pool = null;
  }
  s.initPromise = null;
}

export async function getDbInfo(): Promise<DbInfo> {
  const configuredUrl = configuredDatabaseUrl();
  if (configuredUrl) {
    try {
      const parsed = new URL(configuredUrl);
      return { mode: 'supabase', target: `${parsed.hostname}${parsed.pathname}` };
    } catch {
      return { mode: 'supabase', target: 'configured DATABASE_URL' };
    }
  }
  return { mode: 'pglite', target: localDir() };
}

/* ------------------------------------------------------------------ */
/* Shared mapping helpers                                              */
/* ------------------------------------------------------------------ */

export function toISO(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number') return new Date(value).toISOString();
  const text = String(value);
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? text : parsed.toISOString();
}

export function parseJSON<T = any>(value: unknown, fallback: T): T {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value !== 'string') return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function publicUser(row: any): any {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    hasAiKey: Boolean(row.ai_api_key || row.has_ai_key),
    createdAt: toISO(row.created_at),
  };
}

function normalizeStoredPreferences(raw: any): any {
  const value = raw && typeof raw === 'object' ? raw : {};
  const list = (input: any) => (Array.isArray(input) ? input.map(String).filter(Boolean) : []);
  return {
    preferredMethodologies: list(value.preferredMethodologies),
    excludedTopics: list(value.excludedTopics),
    publicationPreference: ['any', 'peer-reviewed', 'preprints-ok'].includes(value.publicationPreference) ? value.publicationPreference : 'any',
    preferredVenues: list(value.preferredVenues),
    notes: list(value.notes),
    ...(value.updatedAt ? { updatedAt: value.updatedAt } : {}),
  };
}

export function mapProject(row: any): any {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    question: row.question,
    focus: row.focus || '',
    yearFrom: row.year_from ?? null,
    yearTo: row.year_to ?? null,
    openAccessOnly: Boolean(row.open_access_only),
    maxSources: Number(row.max_sources) || 8,
    stage: row.stage,
    queries: parseJSON(row.queries, []),
    strategy: parseJSON(row.strategy, { version: 1 }),
    reviewDraft: row.review_draft || '',
    synthesisStale: Boolean(row.synthesis_stale),
    objectives: row.objectives || '',
    keywords: parseJSON(row.keywords, []),
    tags: parseJSON(row.tags, []),
    archived: Boolean(row.archived),
    preferences: normalizeStoredPreferences(parseJSON(row.preferences, {})),
    layout: parseJSON(row.layout, {}),
    outline: parseJSON(row.outline, {}),
    citationStyle: row.citation_style || 'apa',
    createdAt: toISO(row.created_at),
    updatedAt: toISO(row.updated_at),
  };
}

export function mapPaper(row: any): any {
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    sourceKey: row.source_key,
    title: row.title,
    abstract: row.abstract || '',
    authors: parseJSON(row.authors, []),
    year: row.year ?? null,
    venue: row.venue || '',
    doi: row.doi || '',
    url: row.url || '',
    pdfUrl: row.pdf_url || '',
    citedByCount: Number(row.cited_by_count) || 0,
    openAccess: Boolean(row.open_access),
    source: row.source || '',
    topics: parseJSON(row.topics, []),
    included: Boolean(row.included),
    analysis: parseJSON(row.analysis, null),
    analysisMode: row.analysis_mode || null,
    analysisAt: toISO(row.analysis_at),
    addedAt: toISO(row.added_at),
    publicationStatus: row.publication_status || 'unknown',
    externalIds: parseJSON(row.external_ids, {}),
    relevance: Number(row.relevance) || 0,
    rejectionReason: row.rejection_reason || '',
    searchOrigin: row.search_origin || 'discovery',
  };
}

export function mapSynthesis(row: any): any {
  if (!row) return null;
  const payload = parseJSON(row.payload, {}) as any;
  return {
    id: row.id,
    projectId: row.project_id,
    mode: row.mode,
    model: row.model,
    payload,
    sourceCount: Number(row.source_count) || 0,
    createdAt: toISO(row.created_at),
    fallbackReason: payload?.fallbackReason || null,
  };
}

export function mapActivity(row: any): any {
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    type: row.type,
    title: row.title,
    detail: row.detail || '',
    meta: parseJSON(row.meta, {}),
    createdAt: toISO(row.created_at),
  };
}

export function mapFeedback(row: any): any {
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    message: row.message,
    interpretation: row.interpretation || '',
    changes: parseJSON(row.changes, {}),
    createdAt: toISO(row.created_at),
  };
}
