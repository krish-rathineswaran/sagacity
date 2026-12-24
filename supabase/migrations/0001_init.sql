-- Sagacity initial schema for Supabase Postgres (and local PGlite).
-- Idempotent: safe to run more than once with `npm run db:migrate` or the Supabase SQL editor.
--
-- Row-Level Security:
--   * Every user-owned table stores user_id and is protected by a policy that
--     compares user_id with auth.uid().
--   * The Next.js server sets `request.jwt.claims` and runs `SET LOCAL ROLE
--     authenticated` inside each request transaction, so policies are enforced
--     for project data.
--   * `sessions` and `private_ai_credentials` are server-only tables. RLS is
--     enabled and all privileges are revoked from anon/authenticated; only the
--     privileged server connection can read or write them.
--
-- This migration expects the `anon` and `authenticated` roles and `auth.uid()`
-- to exist (Supabase provides them). The local PGlite bootstrap creates them.

-- ------------------------------------------------------------------ */
-- Tables                                                              */
-- ------------------------------------------------------------------ */

create table if not exists public.users (
  id uuid primary key,
  name text not null,
  email text not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists users_email_lower_key on public.users (lower(email));

create table if not exists public.sessions (
  token_hash text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.research_projects (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  question text not null,
  focus text not null default '',
  year_from integer,
  year_to integer,
  open_access_only boolean not null default false,
  max_sources integer not null default 8,
  stage text not null default 'discover',
  queries jsonb not null default '[]'::jsonb,
  strategy jsonb not null default '{}'::jsonb,
  review_draft text not null default '',
  synthesis_stale boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.papers (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  source_key text not null,
  title text not null,
  abstract text not null default '',
  authors jsonb not null default '[]'::jsonb,
  year integer,
  venue text not null default '',
  doi text not null default '',
  url text not null default '',
  pdf_url text not null default '',
  cited_by_count integer not null default 0,
  open_access boolean not null default false,
  source text not null default '',
  topics jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  included boolean not null default true,
  analysis jsonb,
  analysis_mode text,
  analysis_at timestamptz,
  added_at timestamptz not null default now(),
  unique (project_id, source_key)
);

create table if not exists public.syntheses (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  mode text not null,
  model text not null default '',
  payload jsonb not null,
  source_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.user_feedback (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  message text not null,
  interpretation text not null default '',
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.activities (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null,
  title text not null,
  detail text not null default '',
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Server-only table: API keys for user-configured AI providers. Never exposed
-- to the browser and never granted to anon/authenticated.
create table if not exists public.private_ai_credentials (
  user_id uuid primary key references public.users(id) on delete cascade,
  provider text,
  base_url text,
  model text,
  api_key text,
  updated_at timestamptz not null default now()
);

-- Persistent document memory: full text extracted with PyMuPDF (Python).
create table if not exists public.paper_documents (
  paper_id uuid primary key references public.papers(id) on delete cascade,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  full_text text not null default '',
  page_count integer not null default 0,
  extracted_pages integer not null default 0,
  char_count integer not null default 0,
  status text not null default 'ready',
  error text not null default '',
  extracted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Persistent research memory: brief changes, feedback, syntheses, and source notes.
create table if not exists public.agent_memory (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null,
  title text not null,
  content text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_user_updated_idx on public.research_projects (user_id, updated_at desc);
create index if not exists papers_project_added_idx on public.papers (project_id, added_at, id);
create index if not exists papers_user_idx on public.papers (user_id);
create index if not exists syntheses_project_created_idx on public.syntheses (project_id, created_at desc, id desc);
create index if not exists activities_project_created_idx on public.activities (project_id, created_at desc, id desc);
create index if not exists feedback_project_created_idx on public.user_feedback (project_id, created_at desc, id desc);
create index if not exists sessions_user_idx on public.sessions (user_id);
create index if not exists sessions_expires_idx on public.sessions (expires_at);
create index if not exists paper_documents_project_idx on public.paper_documents (project_id);
create index if not exists research_memory_project_created_idx on public.agent_memory (project_id, created_at desc, id desc);

-- ------------------------------------------------------------------ */
-- Row-Level Security                                                  */
-- ------------------------------------------------------------------ */

alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.research_projects enable row level security;
alter table public.papers enable row level security;
alter table public.syntheses enable row level security;
alter table public.user_feedback enable row level security;
alter table public.activities enable row level security;
alter table public.private_ai_credentials enable row level security;
alter table public.paper_documents enable row level security;
alter table public.agent_memory enable row level security;

-- Start from a clean, explicit permission set on every run.
revoke all on table public.users from anon, authenticated;
revoke all on table public.sessions from anon, authenticated;
revoke all on table public.research_projects from anon, authenticated;
revoke all on table public.papers from anon, authenticated;
revoke all on table public.syntheses from anon, authenticated;
revoke all on table public.user_feedback from anon, authenticated;
revoke all on table public.activities from anon, authenticated;
revoke all on table public.private_ai_credentials from anon, authenticated;
revoke all on table public.paper_documents from anon, authenticated;
revoke all on table public.agent_memory from anon, authenticated;

grant usage on schema public to authenticated;

-- Users may read and update only their own profile row. Inserts and deletes
-- happen through the privileged auth path.
grant select, update on table public.users to authenticated;

-- Project data: full access for the owner, through RLS.
grant select, insert, update, delete on table public.research_projects to authenticated;
grant select, insert, update, delete on table public.papers to authenticated;
grant select, insert, update, delete on table public.syntheses to authenticated;
grant select, insert, update, delete on table public.user_feedback to authenticated;
grant select, insert, update, delete on table public.activities to authenticated;
grant select, insert, update, delete on table public.paper_documents to authenticated;
grant select, insert, update, delete on table public.agent_memory to authenticated;

drop policy if exists users_select_own on public.users;
create policy users_select_own on public.users
  for select to authenticated
  using (id = auth.uid());

drop policy if exists users_update_own on public.users;
create policy users_update_own on public.users
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists projects_owner on public.research_projects;
create policy projects_owner on public.research_projects
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists papers_owner on public.papers;
create policy papers_owner on public.papers
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists syntheses_owner on public.syntheses;
create policy syntheses_owner on public.syntheses
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists feedback_owner on public.user_feedback;
create policy feedback_owner on public.user_feedback
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists activities_owner on public.activities;
create policy activities_owner on public.activities
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists paper_documents_owner on public.paper_documents;
create policy paper_documents_owner on public.paper_documents
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists research_memory_owner on public.agent_memory;
create policy research_memory_owner on public.agent_memory
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
