-- Sagacity: Adaptive Intelligence System (idempotent).
--
-- Adds three project-scoped tables for feedback learning and adaptive memory:
--   * adaptive_feedback  — every feedback event (save, reject, rate, correct,
--                          question/preference changes), tagged explicit or inferred.
--   * adaptive_memory    — learned project preferences and patterns with a
--                          confidence score and timestamps.
--   * adaptive_decisions — auditable record of every adaptation decision.
--
-- Isolation: every row stores user_id and project_id. Row-Level Security only
-- lets the owner read or write a row, and the policy also checks that the
-- project belongs to that owner. There is no global or cross-project memory.
-- Memories keep their history: a reset marks rows as 'reset' and a contradicted
-- memory is marked 'superseded'. Rows are never shared between users.

create table if not exists public.adaptive_feedback (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null,
  signal text not null default 'explicit' check (signal in ('explicit', 'inferred')),
  target_type text not null default 'project' check (target_type in ('paper', 'analysis', 'preference', 'project')),
  target_id text not null default '',
  rating integer,
  note text not null default '',
  value jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.adaptive_memory (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null,
  memory_key text not null,
  label text not null,
  detail text not null default '',
  value jsonb not null default '{}'::jsonb,
  source text not null default 'explicit' check (source in ('explicit', 'inferred')),
  confidence real not null default 0.5 check (confidence >= 0 and confidence <= 1),
  evidence_count integer not null default 1,
  status text not null default 'active' check (status in ('active', 'superseded', 'reset')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, kind, memory_key)
);

create table if not exists public.adaptive_decisions (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  feedback_id uuid references public.adaptive_feedback(id) on delete set null,
  decision_type text not null,
  summary text not null,
  detail jsonb not null default '{}'::jsonb,
  memory_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists adaptive_feedback_project_idx on public.adaptive_feedback (project_id, created_at desc, id desc);
create index if not exists adaptive_feedback_user_idx on public.adaptive_feedback (user_id);
create index if not exists adaptive_memory_project_status_idx on public.adaptive_memory (project_id, status, updated_at desc);
create index if not exists adaptive_memory_user_idx on public.adaptive_memory (user_id);
create index if not exists adaptive_decisions_project_idx on public.adaptive_decisions (project_id, created_at desc, id desc);

alter table public.adaptive_feedback enable row level security;
alter table public.adaptive_memory enable row level security;
alter table public.adaptive_decisions enable row level security;

revoke all on table public.adaptive_feedback from anon, authenticated;
revoke all on table public.adaptive_memory from anon, authenticated;
revoke all on table public.adaptive_decisions from anon, authenticated;

grant select, insert, update, delete on table public.adaptive_feedback to authenticated;
grant select, insert, update, delete on table public.adaptive_memory to authenticated;
grant select, insert, update, delete on table public.adaptive_decisions to authenticated;

drop policy if exists adaptive_feedback_owner on public.adaptive_feedback;
create policy adaptive_feedback_owner on public.adaptive_feedback
  for all to authenticated
  using (
    user_id = auth.uid()
    and exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
  );

drop policy if exists adaptive_memory_owner on public.adaptive_memory;
create policy adaptive_memory_owner on public.adaptive_memory
  for all to authenticated
  using (
    user_id = auth.uid()
    and exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
  );

drop policy if exists adaptive_decisions_owner on public.adaptive_decisions;
create policy adaptive_decisions_owner on public.adaptive_decisions
  for all to authenticated
  using (
    user_id = auth.uid()
    and exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.research_projects p where p.id = project_id and p.user_id = auth.uid())
  );
