-- Codify public.musaix_analysis_jobs to match the live table.
--
-- Live already has this table (applied outside the repo as
-- 20260728122629_musaix_analysis_jobs, plus
-- 20260728122809_index_musaix_analysis_jobs_track). Against that shape this
-- file is a no-op: it does not drop policies, rewrite checks, or add a
-- second index for a key that is already indexed.
--
-- public.musaix_tracks is already owner-scoped by
-- 20260626000000_musaix_v2_audio_intelligence_foundation.sql and is not
-- altered here.
--
-- Status values are queued, processing, completed, and failed.
-- There is no user UPDATE policy. Service role bypasses RLS, which is how
-- audio API workers update progress and results. Do not add a user update
-- policy or a broad authenticated write policy.

create table if not exists public.musaix_analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id uuid not null references public.musaix_tracks(id) on delete cascade,
  status text not null default 'queued',
  progress smallint not null default 0,
  input_path text not null,
  result jsonb,
  error_message text,
  worker_region text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  constraint musaix_analysis_jobs_status_check
    check (status in ('queued', 'processing', 'completed', 'failed')),
  constraint musaix_analysis_jobs_progress_check
    check (progress between 0 and 100),
  constraint musaix_analysis_jobs_input_path_check
    check (starts_with(input_path, user_id::text || '/'))
);

alter table public.musaix_analysis_jobs add column if not exists user_id uuid;
alter table public.musaix_analysis_jobs add column if not exists track_id uuid;
alter table public.musaix_analysis_jobs add column if not exists status text;
alter table public.musaix_analysis_jobs add column if not exists progress smallint default 0;
alter table public.musaix_analysis_jobs add column if not exists input_path text;
alter table public.musaix_analysis_jobs add column if not exists result jsonb;
alter table public.musaix_analysis_jobs add column if not exists error_message text;
alter table public.musaix_analysis_jobs add column if not exists worker_region text;
alter table public.musaix_analysis_jobs add column if not exists created_at timestamptz default now();
alter table public.musaix_analysis_jobs add column if not exists updated_at timestamptz default now();
alter table public.musaix_analysis_jobs add column if not exists started_at timestamptz;
alter table public.musaix_analysis_jobs add column if not exists completed_at timestamptz;

alter table public.musaix_analysis_jobs
  alter column status set default 'queued',
  alter column progress set default 0,
  alter column created_at set default now(),
  alter column updated_at set default now();

alter table public.musaix_analysis_jobs
  alter column user_id set not null,
  alter column track_id set not null,
  alter column status set not null,
  alter column progress set not null,
  alter column input_path set not null,
  alter column created_at set not null,
  alter column updated_at set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.musaix_analysis_jobs'::regclass
      and contype = 'p'
  ) then
    raise exception 'public.musaix_analysis_jobs has no primary key; this migration will not invent one';
  end if;
end $$;

-- Keep an existing foreign key that already targets the right table,
-- including its ON DELETE action. Abort if it targets a different table.

do $$
declare
  target regclass;
begin
  select c.confrelid
    into target
  from pg_constraint c
  join pg_attribute a
    on a.attrelid = c.conrelid
   and a.attnum = any (c.conkey)
  where c.conrelid = 'public.musaix_analysis_jobs'::regclass
    and c.contype = 'f'
    and a.attname = 'user_id'
    and array_length(c.conkey, 1) = 1
  limit 1;

  if target is null then
    alter table public.musaix_analysis_jobs
      add constraint musaix_analysis_jobs_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete cascade;
  elsif target <> 'auth.users'::regclass then
    raise exception 'musaix_analysis_jobs.user_id foreign key targets %, expected auth.users', target;
  end if;
end $$;

do $$
declare
  target regclass;
begin
  select c.confrelid
    into target
  from pg_constraint c
  join pg_attribute a
    on a.attrelid = c.conrelid
   and a.attnum = any (c.conkey)
  where c.conrelid = 'public.musaix_analysis_jobs'::regclass
    and c.contype = 'f'
    and a.attname = 'track_id'
    and array_length(c.conkey, 1) = 1
  limit 1;

  if target is null then
    alter table public.musaix_analysis_jobs
      add constraint musaix_analysis_jobs_track_id_fkey
      foreign key (track_id) references public.musaix_tracks(id) on delete cascade;
  elsif target <> 'public.musaix_tracks'::regclass then
    raise exception 'musaix_analysis_jobs.track_id foreign key targets %, expected public.musaix_tracks', target;
  end if;
end $$;

-- Add a check only when the live table does not already have one. Do not
-- drop a check that already allows completed.

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.musaix_analysis_jobs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
      and pg_get_constraintdef(oid) ilike '%completed%'
  ) then
    alter table public.musaix_analysis_jobs
      add constraint musaix_analysis_jobs_status_check
      check (status in ('queued', 'processing', 'completed', 'failed'));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.musaix_analysis_jobs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%progress%'
  ) then
    alter table public.musaix_analysis_jobs
      add constraint musaix_analysis_jobs_progress_check
      check (progress between 0 and 100);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.musaix_analysis_jobs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%input_path%'
  ) then
    alter table public.musaix_analysis_jobs
      add constraint musaix_analysis_jobs_input_path_check
      check (starts_with(input_path, user_id::text || '/'));
  end if;
end $$;

do $$
declare
  mismatched bigint;
begin
  select count(*)
    into mismatched
  from public.musaix_analysis_jobs as job
  join public.musaix_tracks as track
    on track.id = job.track_id
  where job.user_id is distinct from track.user_id;

  if mismatched > 0 then
    raise exception
      '% musaix_analysis_jobs row(s) have a user_id that differs from the parent musaix_tracks owner. Clean them with supabase/audits/musaix_analysis_jobs_ownership_audit.sql before applying.',
      mismatched;
  end if;
end $$;

alter table public.musaix_analysis_jobs enable row level security;

-- Permissive policies are OR-combined, so this migration does not drop the
-- live policies and does not add an UPDATE policy. A SELECT policy that is
-- already present is left alone, whatever its name. The insert and delete
-- names are the live names.

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
      and cmd = 'SELECT'
  ) then
    create policy "Users can read own analysis jobs"
      on public.musaix_analysis_jobs
      for select
      to authenticated
      using (auth.uid() = user_id);
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
      and policyname = 'Users can queue analysis for own tracks'
  ) then
    create policy "Users can queue analysis for own tracks"
      on public.musaix_analysis_jobs
      for insert
      to authenticated
      with check (
        auth.uid() = user_id
        and status = 'queued'
        and progress = 0
        and result is null
        and error_message is null
        and exists (
          select 1
          from public.musaix_tracks as owned_track
          where owned_track.id = track_id
            and owned_track.user_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
      and policyname = 'Users can delete own queued analysis jobs'
  ) then
    create policy "Users can delete own queued analysis jobs"
      on public.musaix_analysis_jobs
      for delete
      to authenticated
      using (
        auth.uid() = user_id
        and status = 'queued'
      );
  end if;
end $$;

-- Index names: the track index follows live migration
-- 20260728122809_index_musaix_analysis_jobs_track. The other two live indexes
-- were not named in the audit, so each is created only when no equivalent
-- index exists. This does not add idx_musaix_analysis_jobs_user_id,
-- idx_musaix_analysis_jobs_track_id, or idx_musaix_analysis_jobs_status.

do $$
begin
  if not exists (
    select 1
    from pg_index i
    join pg_class t on t.oid = i.indrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'musaix_analysis_jobs'
      and i.indpred is null
      and not i.indisprimary
      and pg_get_indexdef(i.indexrelid) ~ '\(track_id\)'
      and pg_get_indexdef(i.indexrelid) !~ '\(track_id,'
  ) then
    create index index_musaix_analysis_jobs_track
      on public.musaix_analysis_jobs (track_id);
  end if;

  if not exists (
    select 1
    from pg_index i
    join pg_class t on t.oid = i.indrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'musaix_analysis_jobs'
      and pg_get_indexdef(i.indexrelid) ~* '\(user_id, created_at desc\)'
  ) then
    create index musaix_analysis_jobs_user_id_created_at_idx
      on public.musaix_analysis_jobs (user_id, created_at desc);
  end if;

  if not exists (
    select 1
    from pg_index i
    join pg_class t on t.oid = i.indrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'musaix_analysis_jobs'
      and i.indpred is not null
      and pg_get_indexdef(i.indexrelid) ~* '\(status, created_at\)'
      and pg_get_indexdef(i.indexrelid) ~* 'queued'
      and pg_get_indexdef(i.indexrelid) ~* 'processing'
  ) then
    create index musaix_analysis_jobs_status_created_at_active_idx
      on public.musaix_analysis_jobs (status, created_at)
      where status in ('queued', 'processing');
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select, insert, delete on table public.musaix_analysis_jobs to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on table public.musaix_analysis_jobs to service_role';
  end if;
end $$;
