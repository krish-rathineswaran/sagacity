-- Sagacity: research systems upgrade (idempotent).
-- Adds project context columns, structured evidence, notes/findings, search
-- history, and discovery metadata (provider ids, publication status, relevance).

alter table public.research_projects add column if not exists objectives text not null default '';
alter table public.research_projects add column if not exists keywords jsonb not null default '[]'::jsonb;
alter table public.research_projects add column if not exists tags jsonb not null default '[]'::jsonb;
alter table public.research_projects add column if not exists archived boolean not null default false;
alter table public.research_projects add column if not exists preferences jsonb not null default '{}'::jsonb;
alter table public.research_projects add column if not exists layout jsonb not null default '{}'::jsonb;
alter table public.research_projects add column if not exists outline jsonb not null default '{}'::jsonb;
alter table public.research_projects add column if not exists citation_style text not null default 'apa';

alter table public.papers add column if not exists publication_status text not null default 'unknown';
alter table public.papers add column if not exists external_ids jsonb not null default '{}'::jsonb;
alter table public.papers add column if not exists relevance real not null default 0;
alter table public.papers add column if not exists rejection_reason text not null default '';
alter table public.papers add column if not exists search_origin text not null default 'discovery';

-- Project notebook: notes, saved findings, themes.
create table if not exists public.research_notes (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null default 'note',
  title text not null default '',
  content text not null default '',
  source_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Evidence records: source text stays separate from AI interpretation.
create table if not exists public.evidence (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  paper_id uuid not null references public.papers(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  claim text not null,
  supporting_passage text not null default '',
  page_number integer,
  section text not null default '',
  evidence_type text not null default 'finding',
  extraction_confidence real not null default 0.5,
  verification_status text not null default 'unverified',
  origin text not null default 'ai',
  highlighted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Search history: every discovery pass and manual search, for transparency.
create table if not exists public.search_history (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  query text not null default '',
  kind text not null default 'discovery',
  filters jsonb not null default '{}'::jsonb,
  result_count integer not null default 0,
  added_count integer not null default 0,
  sources_used jsonb not null default '[]'::jsonb,
  errors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists project_notes_project_idx on public.research_notes (project_id, created_at desc, id desc);
create index if not exists evidence_project_idx on public.evidence (project_id, created_at desc, id desc);
create index if not exists evidence_paper_idx on public.evidence (paper_id);
create index if not exists search_history_project_idx on public.search_history (project_id, created_at desc, id desc);

alter table public.research_notes enable row level security;
alter table public.evidence enable row level security;
alter table public.search_history enable row level security;

revoke all on table public.research_notes from anon, authenticated;
revoke all on table public.evidence from anon, authenticated;
revoke all on table public.search_history from anon, authenticated;

grant select, insert, update, delete on table public.research_notes to authenticated;
grant select, insert, update, delete on table public.evidence to authenticated;
grant select, insert, update, delete on table public.search_history to authenticated;

drop policy if exists project_notes_owner on public.research_notes;
create policy project_notes_owner on public.research_notes
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists evidence_owner on public.evidence;
create policy evidence_owner on public.evidence
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists search_history_owner on public.search_history;
create policy search_history_owner on public.search_history
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
