-- Sagacity: normalized research schema (idempotent).
--
-- Canonical tables (all user-owned data has Row-Level Security):
--   profiles, research_projects, research_questions, papers, project_papers,
--   paper_analysis, evidence, paper_relationships, research_themes,
--   user_feedback, agent_memory, search_history, research_notes,
--   review_outlines, citations, workspace_preferences.
--
-- The earlier tables keep their names for the primary stores:
--   research_projects (was projects), user_feedback (was feedback),
--   research_notes (was project_notes), agent_memory (was research_memory).
-- Normalized child tables are kept in sync from the aggregate records with
-- triggers, so every write path fills them automatically.

-- ------------------------------------------------------------------ */
-- 1. profiles                                                        */
-- ------------------------------------------------------------------ */

create table if not exists public.profiles (
  id uuid primary key references public.users(id) on delete cascade,
  display_name text not null default '',
  email text not null default '',
  affiliation text not null default '',
  role text not null default 'researcher',
  bio text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ */
-- 2. research_questions                                              */
-- ------------------------------------------------------------------ */

create table if not exists public.research_questions (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  question text not null,
  objectives text not null default '',
  is_primary boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ */
-- 3. project_papers (project <-> paper membership and decisions)     */
-- ------------------------------------------------------------------ */

create table if not exists public.project_papers (
  project_id uuid not null references public.research_projects(id) on delete cascade,
  paper_id uuid not null references public.papers(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  included boolean not null default true,
  rejection_reason text not null default '',
  relevance real not null default 0,
  search_origin text not null default 'discovery',
  added_at timestamptz not null default now(),
  primary key (project_id, paper_id)
);

-- ------------------------------------------------------------------ */
-- 4. paper_analysis (one structured analysis per paper)              */
-- ------------------------------------------------------------------ */

create table if not exists public.paper_analysis (
  id uuid primary key,
  paper_id uuid not null unique references public.papers(id) on delete cascade,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  summary text not null default '',
  research_question text,
  hypothesis text,
  methodology text,
  dataset text,
  sample_size text,
  main_findings jsonb not null default '[]'::jsonb,
  limitations jsonb not null default '[]'::jsonb,
  conclusion text,
  future_directions jsonb not null default '[]'::jsonb,
  claims jsonb not null default '[]'::jsonb,
  basis text,
  incomplete boolean not null default false,
  incomplete_reason text not null default '',
  mode text not null default 'scan',
  analyzed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ */
-- 5. paper_relationships (cross-study relations from syntheses)      */
-- ------------------------------------------------------------------ */

create table if not exists public.paper_relationships (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  synthesis_id uuid references public.syntheses(id) on delete set null,
  source_paper_id uuid not null references public.papers(id) on delete cascade,
  target_paper_id uuid not null references public.papers(id) on delete cascade,
  relation_type text not null default 'related',
  explanation text not null default '',
  scope_note text not null default '',
  evidence jsonb not null default '[]'::jsonb,
  origin text not null default 'evidence',
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ */
-- 6. research_themes (themes from syntheses)                         */
-- ------------------------------------------------------------------ */

create table if not exists public.research_themes (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  synthesis_id uuid references public.syntheses(id) on delete set null,
  title text not null default '',
  summary text not null default '',
  source_refs jsonb not null default '[]'::jsonb,
  paper_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ */
-- 7. review_outlines (saved outline + draft per project)             */
-- ------------------------------------------------------------------ */

create table if not exists public.review_outlines (
  id uuid primary key,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  lens text not null default 'current',
  title text not null default 'Literature review',
  outline jsonb not null default '{}'::jsonb,
  markdown text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, lens)
);

-- ------------------------------------------------------------------ */
-- 8. citations (verified bibliographic metadata per paper)           */
-- ------------------------------------------------------------------ */

create table if not exists public.citations (
  id uuid primary key,
  paper_id uuid not null unique references public.papers(id) on delete cascade,
  project_id uuid not null references public.research_projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null default '',
  authors jsonb not null default '[]'::jsonb,
  year integer,
  venue text not null default '',
  doi text not null default '',
  url text not null default '',
  publication_status text not null default 'unknown',
  source text not null default '',
  style text not null default 'apa',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ */
-- 9. workspace_preferences (per-project and per-user layout/prefs)   */
-- ------------------------------------------------------------------ */

create table if not exists public.workspace_preferences (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  project_id uuid references public.research_projects(id) on delete cascade,
  layout jsonb not null default '{}'::jsonb,
  citation_style text not null default 'apa',
  preferences jsonb not null default '{}'::jsonb,
  theme text not null default 'system',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id)
);

-- ------------------------------------------------------------------ */
-- Indexes                                                            */
-- ------------------------------------------------------------------ */

create index if not exists profiles_email_idx on public.profiles (lower(email));
create index if not exists research_questions_project_idx on public.research_questions (project_id, is_primary desc, created_at desc);
create index if not exists research_questions_user_idx on public.research_questions (user_id);
create index if not exists project_papers_project_idx on public.project_papers (project_id, added_at desc);
create index if not exists project_papers_paper_idx on public.project_papers (paper_id);
create index if not exists paper_analysis_project_idx on public.paper_analysis (project_id, updated_at desc);
create index if not exists paper_relationships_project_idx on public.paper_relationships (project_id, created_at desc);
create index if not exists paper_relationships_source_idx on public.paper_relationships (source_paper_id);
create index if not exists paper_relationships_target_idx on public.paper_relationships (target_paper_id);
create index if not exists research_themes_project_idx on public.research_themes (project_id, created_at desc);
create index if not exists review_outlines_project_idx on public.review_outlines (project_id, updated_at desc);
create index if not exists citations_project_idx on public.citations (project_id, created_at desc);
create index if not exists workspace_preferences_user_idx on public.workspace_preferences (user_id, updated_at desc);

-- ------------------------------------------------------------------ */
-- Sync functions + triggers                                          */
-- ------------------------------------------------------------------ */

-- users -> profiles (and a global workspace_preferences row per user)
create or replace function public.sync_profile_from_user()
returns trigger
language plpgsql
as $$
begin
  insert into public.profiles (id, display_name, email, created_at, updated_at)
  values (new.id, coalesce(new.name, ''), coalesce(new.email, ''), coalesce(new.created_at, now()), coalesce(new.updated_at, now()))
  on conflict (id) do update
    set display_name = excluded.display_name,
        email = excluded.email,
        updated_at = now();

  if not exists (select 1 from public.workspace_preferences where user_id = new.id and project_id is null) then
    insert into public.workspace_preferences (id, user_id, project_id, created_at, updated_at)
    values (gen_random_uuid(), new.id, null, now(), now());
  end if;
  return new;
end;
$$;

drop trigger if exists users_profile_sync on public.users;
create trigger users_profile_sync
  after insert or update of name, email on public.users
  for each row execute function public.sync_profile_from_user();

-- research_projects -> research_questions (one primary question per project)
create or replace function public.sync_project_questions()
returns trigger
language plpgsql
as $$
begin
  if not exists (select 1 from public.research_questions where project_id = new.id and is_primary = true) then
    insert into public.research_questions (id, project_id, user_id, question, objectives, is_primary, sort_order, created_at, updated_at)
    values (gen_random_uuid(), new.id, new.user_id, coalesce(new.question, ''), coalesce(new.objectives, ''), true, 0, now(), now());
  else
    update public.research_questions
      set question = coalesce(new.question, ''),
          objectives = coalesce(new.objectives, ''),
          user_id = new.user_id,
          updated_at = now()
      where project_id = new.id and is_primary = true
        and (question is distinct from coalesce(new.question, '')
             or objectives is distinct from coalesce(new.objectives, '')
             or user_id is distinct from new.user_id);
  end if;
  return new;
end;
$$;

drop trigger if exists research_projects_questions_sync on public.research_projects;
create trigger research_projects_questions_sync
  after insert or update of question, objectives, user_id on public.research_projects
  for each row execute function public.sync_project_questions();

-- research_projects -> review_outlines + workspace_preferences
create or replace function public.sync_project_preferences()
returns trigger
language plpgsql
as $$
begin
  if coalesce(new.outline, '{}'::jsonb) <> '{}'::jsonb or coalesce(new.review_draft, '') <> '' then
    insert into public.review_outlines (id, project_id, user_id, lens, title, outline, markdown, created_at, updated_at)
    values (
      gen_random_uuid(), new.id, new.user_id, 'current',
      coalesce(nullif(new.outline->>'variant', ''), 'Literature review'),
      coalesce(new.outline, '{}'::jsonb),
      coalesce(nullif(new.outline->>'text', ''), new.review_draft, ''),
      now(), now()
    )
    on conflict (project_id, lens) do update
      set user_id = excluded.user_id,
          title = excluded.title,
          outline = excluded.outline,
          markdown = excluded.markdown,
          updated_at = now();
  end if;

  insert into public.workspace_preferences (id, user_id, project_id, layout, citation_style, preferences, created_at, updated_at)
  values (gen_random_uuid(), new.user_id, new.id, coalesce(new.layout, '{}'::jsonb), coalesce(new.citation_style, 'apa'), coalesce(new.preferences, '{}'::jsonb), now(), now())
  on conflict (project_id) do update
    set user_id = excluded.user_id,
        layout = excluded.layout,
        citation_style = excluded.citation_style,
        preferences = excluded.preferences,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists research_projects_preferences_sync on public.research_projects;
create trigger research_projects_preferences_sync
  after insert or update of outline, review_draft, layout, citation_style, preferences on public.research_projects
  for each row execute function public.sync_project_preferences();

-- papers -> project_papers, citations, paper_analysis
create or replace function public.sync_paper_children()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.project_papers where paper_id = old.id;
    delete from public.citations where paper_id = old.id;
    delete from public.paper_analysis where paper_id = old.id;
    return old;
  end if;

  insert into public.project_papers (project_id, paper_id, user_id, included, rejection_reason, relevance, search_origin, added_at)
  values (new.project_id, new.id, new.user_id, coalesce(new.included, true), coalesce(new.rejection_reason, ''), coalesce(new.relevance, 0), coalesce(new.search_origin, 'discovery'), coalesce(new.added_at, now()))
  on conflict (project_id, paper_id) do update
    set user_id = excluded.user_id,
        included = excluded.included,
        rejection_reason = excluded.rejection_reason,
        relevance = excluded.relevance,
        search_origin = excluded.search_origin,
        added_at = excluded.added_at;

  insert into public.citations (id, paper_id, project_id, user_id, title, authors, year, venue, doi, url, publication_status, source, style, created_at, updated_at)
  values (
    gen_random_uuid(), new.id, new.project_id, new.user_id, coalesce(new.title, ''), coalesce(new.authors, '[]'::jsonb), new.year,
    coalesce(new.venue, ''), coalesce(new.doi, ''), coalesce(new.url, ''), coalesce(new.publication_status, 'unknown'),
    coalesce(new.source, ''), 'apa', coalesce(new.added_at, now()), now()
  )
  on conflict (paper_id) do update
    set project_id = excluded.project_id,
        user_id = excluded.user_id,
        title = excluded.title,
        authors = excluded.authors,
        year = excluded.year,
        venue = excluded.venue,
        doi = excluded.doi,
        url = excluded.url,
        publication_status = excluded.publication_status,
        source = excluded.source,
        updated_at = now();

  if new.analysis is not null then
    insert into public.paper_analysis
      (id, paper_id, project_id, user_id, summary, research_question, hypothesis, methodology, dataset, sample_size, main_findings, limitations, conclusion, future_directions, claims, basis, incomplete, incomplete_reason, mode, analyzed_at, created_at, updated_at)
    values (
      gen_random_uuid(), new.id, new.project_id, new.user_id,
      coalesce(new.analysis->>'summary', ''),
      new.analysis->>'researchQuestion',
      new.analysis->>'hypothesis',
      new.analysis->>'methodology',
      new.analysis->>'dataset',
      new.analysis->>'sampleSize',
      coalesce(new.analysis->'mainFindings', '[]'::jsonb),
      coalesce(new.analysis->'limitations', '[]'::jsonb),
      new.analysis->>'conclusion',
      coalesce(new.analysis->'futureDirections', '[]'::jsonb),
      coalesce(new.analysis->'claims', '[]'::jsonb),
      new.analysis->>'basis',
      coalesce((new.analysis->>'incomplete')::boolean, false),
      coalesce(new.analysis->>'incompleteReason', ''),
      coalesce(new.analysis_mode, 'scan'),
      coalesce(new.analysis_at, now()),
      now(), now()
    )
    on conflict (paper_id) do update
      set project_id = excluded.project_id,
          user_id = excluded.user_id,
          summary = excluded.summary,
          research_question = excluded.research_question,
          hypothesis = excluded.hypothesis,
          methodology = excluded.methodology,
          dataset = excluded.dataset,
          sample_size = excluded.sample_size,
          main_findings = excluded.main_findings,
          limitations = excluded.limitations,
          conclusion = excluded.conclusion,
          future_directions = excluded.future_directions,
          claims = excluded.claims,
          basis = excluded.basis,
          incomplete = excluded.incomplete,
          incomplete_reason = excluded.incomplete_reason,
          mode = excluded.mode,
          analyzed_at = excluded.analyzed_at,
          updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists papers_children_sync on public.papers;
create trigger papers_children_sync
  after insert or update of project_id, user_id, included, rejection_reason, relevance, search_origin, title, authors, year, venue, doi, url, publication_status, source, analysis, analysis_mode, analysis_at or delete on public.papers
  for each row execute function public.sync_paper_children();

-- syntheses -> paper_relationships + research_themes
create or replace function public.sync_synthesis_children(sid uuid)
returns void
language plpgsql
as $$
declare
  s record;
  item jsonb;
  src_map jsonb := '{}'::jsonb;
  from_ref text;
  to_ref text;
  from_id uuid;
  to_id uuid;
  relation text;
  theme_refs jsonb;
  theme_papers jsonb;
  ref_text text;
  mapped text;
begin
  select * into s from public.syntheses where id = sid;
  if not found then
    return;
  end if;

  delete from public.paper_relationships where synthesis_id = sid;
  delete from public.research_themes where synthesis_id = sid;

  for item in select value from jsonb_array_elements(coalesce(s.payload->'sources', '[]'::jsonb)) loop
    if item ? 'ref' and item ? 'paperId' then
      src_map := jsonb_set(src_map, array[item->>'ref'], to_jsonb(item->>'paperId'));
    end if;
  end loop;

  for item in select value from jsonb_array_elements(coalesce(s.payload->'relations', '[]'::jsonb)) loop
    from_ref := coalesce(item->>'from', '');
    to_ref := coalesce(item->>'to', '');
    from_id := null;
    to_id := null;
    begin
      from_id := nullif(src_map->>from_ref, '')::uuid;
    exception when others then
      from_id := null;
    end;
    begin
      to_id := nullif(src_map->>to_ref, '')::uuid;
    exception when others then
      to_id := null;
    end;
    if from_id is not null and to_id is not null then
      relation := lower(coalesce(item->>'relation', 'related'));
      if relation not in ('supports', 'contradicts', 'extends', 'replicates', 'challenges', 'related') then
        relation := 'related';
      end if;
      insert into public.paper_relationships
        (id, project_id, user_id, synthesis_id, source_paper_id, target_paper_id, relation_type, explanation, scope_note, evidence, origin, created_at)
      values (
        gen_random_uuid(), s.project_id, s.user_id, s.id, from_id, to_id, relation,
        coalesce(item->>'explanation', ''), coalesce(item->>'scopeNote', ''),
        coalesce(item->'evidence', '[]'::jsonb), coalesce(s.mode, 'evidence'), coalesce(s.created_at, now())
      );
    end if;
  end loop;

  for item in select value from jsonb_array_elements(coalesce(s.payload->'themes', '[]'::jsonb)) loop
    theme_refs := coalesce(item->'sourceIds', '[]'::jsonb);
    theme_papers := '[]'::jsonb;
    for ref_text in select value from jsonb_array_elements_text(theme_refs) loop
      if src_map ? ref_text then
        mapped := src_map->>ref_text;
        if mapped is not null and mapped <> '' then
          theme_papers := theme_papers || to_jsonb(mapped);
        end if;
      end if;
    end loop;
    insert into public.research_themes
      (id, project_id, user_id, synthesis_id, title, summary, source_refs, paper_ids, created_at)
    values (
      gen_random_uuid(), s.project_id, s.user_id, s.id,
      coalesce(item->>'title', ''), coalesce(item->>'summary', ''),
      theme_refs,
      (select coalesce(jsonb_agg(distinct value), '[]'::jsonb) from jsonb_array_elements_text(theme_papers)),
      coalesce(s.created_at, now())
    );
  end loop;
end;
$$;

create or replace function public.syntheses_children_trigger()
returns trigger
language plpgsql
as $$
begin
  perform public.sync_synthesis_children(new.id);
  return new;
end;
$$;

drop trigger if exists syntheses_children_sync on public.syntheses;
create trigger syntheses_children_sync
  after insert on public.syntheses
  for each row execute function public.syntheses_children_trigger();

-- ------------------------------------------------------------------ */
-- Backfill from existing rows (idempotent)                           */
-- ------------------------------------------------------------------ */

insert into public.profiles (id, display_name, email, created_at, updated_at)
select id, name, email, created_at, updated_at from public.users
on conflict (id) do nothing;

insert into public.workspace_preferences (id, user_id, project_id, created_at, updated_at)
select gen_random_uuid(), u.id, null, now(), now() from public.users u
where not exists (select 1 from public.workspace_preferences w where w.user_id = u.id and w.project_id is null);

insert into public.research_questions (id, project_id, user_id, question, objectives, is_primary, sort_order, created_at, updated_at)
select gen_random_uuid(), p.id, p.user_id, coalesce(p.question, ''), coalesce(p.objectives, ''), true, 0, p.created_at, p.updated_at
from public.research_projects p
where not exists (select 1 from public.research_questions q where q.project_id = p.id and q.is_primary = true);

insert into public.project_papers (project_id, paper_id, user_id, included, rejection_reason, relevance, search_origin, added_at)
select project_id, id, user_id, coalesce(included, true), coalesce(rejection_reason, ''), coalesce(relevance, 0), coalesce(search_origin, 'discovery'), coalesce(added_at, now())
from public.papers
on conflict (project_id, paper_id) do nothing;

insert into public.citations (id, paper_id, project_id, user_id, title, authors, year, venue, doi, url, publication_status, source, style, created_at, updated_at)
select gen_random_uuid(), p.id, p.project_id, p.user_id, coalesce(p.title, ''), coalesce(p.authors, '[]'::jsonb), p.year, coalesce(p.venue, ''), coalesce(p.doi, ''), coalesce(p.url, ''), coalesce(p.publication_status, 'unknown'), coalesce(p.source, ''), 'apa', coalesce(p.added_at, now()), now()
from public.papers p
on conflict (paper_id) do nothing;

insert into public.paper_analysis
  (id, paper_id, project_id, user_id, summary, research_question, hypothesis, methodology, dataset, sample_size, main_findings, limitations, conclusion, future_directions, claims, basis, incomplete, incomplete_reason, mode, analyzed_at, created_at, updated_at)
select
  gen_random_uuid(), p.id, p.project_id, p.user_id,
  coalesce(p.analysis->>'summary', ''), p.analysis->>'researchQuestion', p.analysis->>'hypothesis', p.analysis->>'methodology',
  p.analysis->>'dataset', p.analysis->>'sampleSize', coalesce(p.analysis->'mainFindings', '[]'::jsonb), coalesce(p.analysis->'limitations', '[]'::jsonb),
  p.analysis->>'conclusion', coalesce(p.analysis->'futureDirections', '[]'::jsonb), coalesce(p.analysis->'claims', '[]'::jsonb),
  p.analysis->>'basis', coalesce((p.analysis->>'incomplete')::boolean, false), coalesce(p.analysis->>'incompleteReason', ''),
  coalesce(p.analysis_mode, 'scan'), coalesce(p.analysis_at, now()), now(), now()
from public.papers p
where p.analysis is not null
on conflict (paper_id) do nothing;

insert into public.review_outlines (id, project_id, user_id, lens, title, outline, markdown, created_at, updated_at)
select gen_random_uuid(), p.id, p.user_id, 'current',
  coalesce(nullif(p.outline->>'variant', ''), 'Literature review'), coalesce(p.outline, '{}'::jsonb),
  coalesce(nullif(p.outline->>'text', ''), p.review_draft, ''), now(), now()
from public.research_projects p
where coalesce(p.outline, '{}'::jsonb) <> '{}'::jsonb or coalesce(p.review_draft, '') <> ''
on conflict (project_id, lens) do nothing;

insert into public.workspace_preferences (id, user_id, project_id, layout, citation_style, preferences, created_at, updated_at)
select gen_random_uuid(), p.user_id, p.id, coalesce(p.layout, '{}'::jsonb), coalesce(p.citation_style, 'apa'), coalesce(p.preferences, '{}'::jsonb), now(), now()
from public.research_projects p
on conflict (project_id) do nothing;

do $$
declare
  s record;
begin
  for s in select id from public.syntheses loop
    perform public.sync_synthesis_children(s.id);
  end loop;
end
$$;

-- ------------------------------------------------------------------ */
-- Row-Level Security                                                 */
-- ------------------------------------------------------------------ */

alter table public.profiles enable row level security;
alter table public.research_questions enable row level security;
alter table public.project_papers enable row level security;
alter table public.paper_analysis enable row level security;
alter table public.paper_relationships enable row level security;
alter table public.research_themes enable row level security;
alter table public.review_outlines enable row level security;
alter table public.citations enable row level security;
alter table public.workspace_preferences enable row level security;

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.research_questions from anon, authenticated;
revoke all on table public.project_papers from anon, authenticated;
revoke all on table public.paper_analysis from anon, authenticated;
revoke all on table public.paper_relationships from anon, authenticated;
revoke all on table public.research_themes from anon, authenticated;
revoke all on table public.review_outlines from anon, authenticated;
revoke all on table public.citations from anon, authenticated;
revoke all on table public.workspace_preferences from anon, authenticated;

grant select, insert, update, delete on table public.profiles to authenticated;
grant select, insert, update, delete on table public.research_questions to authenticated;
grant select, insert, update, delete on table public.project_papers to authenticated;
grant select, insert, update, delete on table public.paper_analysis to authenticated;
grant select, insert, update, delete on table public.paper_relationships to authenticated;
grant select, insert, update, delete on table public.research_themes to authenticated;
grant select, insert, update, delete on table public.review_outlines to authenticated;
grant select, insert, update, delete on table public.citations to authenticated;
grant select, insert, update, delete on table public.workspace_preferences to authenticated;

drop policy if exists profiles_owner on public.profiles;
create policy profiles_owner on public.profiles
  for all to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists research_questions_owner on public.research_questions;
create policy research_questions_owner on public.research_questions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists project_papers_owner on public.project_papers;
create policy project_papers_owner on public.project_papers
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists paper_analysis_owner on public.paper_analysis;
create policy paper_analysis_owner on public.paper_analysis
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists paper_relationships_owner on public.paper_relationships;
create policy paper_relationships_owner on public.paper_relationships
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists research_themes_owner on public.research_themes;
create policy research_themes_owner on public.research_themes
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists review_outlines_owner on public.review_outlines;
create policy review_outlines_owner on public.review_outlines
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists citations_owner on public.citations;
create policy citations_owner on public.citations
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists workspace_preferences_owner on public.workspace_preferences;
create policy workspace_preferences_owner on public.workspace_preferences
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
