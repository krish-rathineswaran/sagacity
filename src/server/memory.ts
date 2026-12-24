import crypto from 'node:crypto';
import type { DbTx } from './db';
import { nowISO } from './time.js';

/**
 * Persist a research-memory entry for the project. Must be called inside a
 * withUser transaction so RLS applies.
 */
export async function remember(
  tx: DbTx,
  projectId: string,
  userId: string,
  kind: string,
  title: string,
  content: string,
  metadata: Record<string, unknown> = {},
): Promise<string> {
  const id = crypto.randomUUID();
  const now = nowISO();
  await tx.query(
    `insert into public.agent_memory (id, project_id, user_id, kind, title, content, metadata, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $8)`,
    [id, projectId, userId, kind, String(title).slice(0, 180), String(content ?? '').slice(0, 8000), JSON.stringify(metadata || {}), now],
  );
  return id;
}
