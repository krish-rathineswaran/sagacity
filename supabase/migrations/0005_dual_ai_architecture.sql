-- Sagacity: dual-AI architecture (idempotent).
--
-- Groq is the primary research engine and Adaption Labs is the adaptive
-- intelligence engine. This migration extends the existing adaptive tables
-- (0004) instead of duplicating them:
--   * adaptive_memory can now hold user-level memory (project_id is null,
--     scope = 'user') next to project-level memory (scope = 'project').
--   * adaptive_feedback tracks whether Adaption Labs processed the event, so
--     feedback is batched and queued while the adaptive engine is unavailable.
--   * adaptive_adaptations stores every adaptation record: the original
--     feedback, the Adaption Labs interpretation, proposed adjustments, what
--     was applied, confidence, status, and timestamps.
--
-- Isolation: every row stores user_id. Row-Level Security lets only the owner
-- read or write a row. Project rows also require ownership of that project;
-- user-level rows have no project and are visible only to their own user.

-- ------------------------------------------------------------------ */
-- 1. User-level memory                                               */
-- ------------------------------------------------------------------ */

alter table public.adaptive_memory alter column project_id drop not null;
alter table public.adaptive_memory add column if not exists scope text not null default 'project';

do $scope$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'adaptive_memory_scope_check'
  ) then
    alter table public.adaptive_memory
      add constraint adaptive_memory_scope_check check (scope in ('project', 'user'));
  end if;
end
$scope$;

-- Project rows keep the existing unique (project_id, kind, memory_key).
-- User rows need their own uniqueness because NULL project_id values do not
-- conflict in a regular unique constraint.
create unique index if not exists adaptive_memory_user_scope_key
  on public.adaptive_memory (user_id, kind, memory_key)
  where project_id is null;

create index if not exists adaptive_memory_user_scope_idx
  on public.adaptive_memory (user_id, scope, status, updated_at desc);

-- ------------------------------------------------------------------ */
-- 2. Feedback processing state                                       */
-- ------------------------------------------------------------------ */

alter table public.adaptive_feedback add column if not exists adaptation_status text not null default 'skipped';
alter table public.adaptive_feedback add column if not exists adaptation_error text not null default '';
alter table public.adaptive_feedback add column if not exists adapted_at timestamptz;

do $status$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'adaptive_feedback_adaptation_status_check'
  ) then
    alter table public.adaptive_feedback
      add constraint adaptive_feedback_adaptation_status_check
      check (adaptation_status in ('pending', 'queued', 'processed', 'skipped'));
  end if;
end
$status$;

create index if not exists adaptive_feedback_pending_idx
  on public.adaptive_feedback (project_id, user_id, adaptation_status, created_at asc);

-- ------------------------------------------------------------------ */
-- 3. Adaptation records                                              */
-- ------------------------------------------------------------------ */

create table if not exists public.adaptive_adaptations (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  project_id uuid references public.research_projects(id) on delete cascade,
  feedback_ids jsonb not null default '[]'::jsonb,
  original_feedback jsonb not null default '[]'::jsonb,
  feedback_interpretation text not null default '',
  preference_updates jsonb not null default '[]'::jsonb,
  search_adjustments jsonb not null default '[]'::jsonb,
  ranking_adjustments jsonb not null default '[]'::jsonb,
  research_instruction_updates jsonb not null default '[]'::jsonb,
  confidence real not null default 0,
  reasoning_summary text not null default '',
  status text not null default 'proposed' check (status in ('proposed', 'applied', 'rejected', 'failed', 'superseded')),
  applied_adjustments jsonb not null default '{}'::jsonb,
  engine text not null default 'adaption',
  error text not null default '',
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists adaptive_adaptations_project_idx
  on public.adaptive_adaptations (project_id, created_at desc, id desc);
create index if not exists adaptive_adaptations_user_idx
  on public.adaptive_adaptations (user_id, created_at desc);

alter table public.adaptive_adaptations enable row level security;
revoke all on table public.adaptive_adaptations from anon, authenticated;
grant select, insert, update, delete on table public.adaptive_adaptations to authenticated;

-- ------------------------------------------------------------------ */
-- 4. Row-Level Security (owner only, no cross-user access)           */
-- ------------------------------------------------------------------ */

drop policy if exists adaptive_memory_owner on public.adaptive_memory;
create policy adaptive_memory_owner on public.adaptive_memory
  for all to authenticated
  using (
    user_id = auth.uid()
    and (
      (project_id is null and scope = 'user')
      or exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
    )
  )
  with check (
    user_id = auth.uid()
    and (
      (project_id is null and scope = 'user')
      or exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
    )
  );

drop policy if exists adaptive_adaptations_owner on public.adaptive_adaptations;
create policy adaptive_adaptations_owner on public.adaptive_adaptations
  for all to authenticated
  using (
    user_id = auth.uid()
    and (
      project_id is null
      or exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
    )
  )
  with check (
    user_id = auth.uid()
    and (
      project_id is null
      or exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
    )
  );
