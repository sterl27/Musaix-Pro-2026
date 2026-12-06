-- Ownership and RLS for public.musaix_analysis_jobs.
--
-- public.musaix_tracks already has NOT NULL user_id and owner-only
-- select/insert/update/delete policies from
-- 20260626000000_musaix_v2_audio_intelligence_foundation.sql.
-- This migration does not change musaix_tracks.
--
-- The live project already has this table (applied outside the repo as
-- 20260728122629_musaix_analysis_jobs). Create it when it is missing, and
-- harden it when it is already there. Unknown columns are left in place.
--
-- Assumed types for columns that already exist: user_id uuid, track_id uuid,
-- status text, created_at timestamptz, updated_at timestamptz. A primary key
-- must already exist and is not replaced. Fresh databases get
-- id uuid primary key default gen_random_uuid().
-- Allowed status values: queued, processing, complete, failed.
--
-- Service role bypasses RLS. Audio API workers that use the service role
-- key are not subject to these policies and must set user_id to the track
-- owner themselves. Do not add a broad authenticated write policy.

create table if not exists public.musaix_analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id uuid not null references public.musaix_tracks(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'processing', 'complete', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.musaix_analysis_jobs add column if not exists user_id uuid;
alter table public.musaix_analysis_jobs add column if not exists track_id uuid;
alter table public.musaix_analysis_jobs add column if not exists status text;
alter table public.musaix_analysis_jobs add column if not exists created_at timestamptz;
alter table public.musaix_analysis_jobs add column if not exists updated_at timestamptz;

-- Null timestamps and a null status are not ownership data. Stamp them so
-- the NOT NULL constraints can land. Null user_id and null track_id are not
-- invented; those alterations fail until the audit script is clean.
update public.musaix_analysis_jobs
set created_at = now()
where created_at is null;

update public.musaix_analysis_jobs
set updated_at = coalesce(created_at, now())
where updated_at is null;

update public.musaix_analysis_jobs
set status = 'queued'
where status is null;

alter table public.musaix_analysis_jobs
  alter column user_id set not null,
  alter column track_id set not null,
  alter column status set default 'queued',
  alter column status set not null,
  alter column created_at set default now(),
  alter column created_at set not null,
  alter column updated_at set default now(),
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

-- Keep an existing foreign key that already targets the right table, including
-- its delete action. Abort if it targets a different table.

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

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.conrelid = 'public.musaix_analysis_jobs'::regclass
      and con.contype = 'c'
      and array_length(con.conkey, 1) = 1
      and att.attname = 'status'
  loop
    execute format(
      'alter table public.musaix_analysis_jobs drop constraint %I',
      constraint_name
    );
  end loop;
end $$;

alter table public.musaix_analysis_jobs
  add constraint musaix_analysis_jobs_status_check
  check (status in ('queued', 'processing', 'complete', 'failed'));

-- RLS does not rewrite rows that are already stored. Refuse to finish while
-- a job's user_id disagrees with the parent track owner.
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

-- Permissive policies are OR-combined. Drop every policy on this table so a
-- broad authenticated write policy cannot sit beside the owner checks.
-- Service role bypasses RLS and does not need a policy for the audio API workers.
do $$
declare
  existing_policy text;
begin
  for existing_policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
  loop
    execute format(
      'drop policy if exists %I on public.musaix_analysis_jobs',
      existing_policy
    );
  end loop;
end $$;

drop policy if exists musaix_analysis_jobs_select_own on public.musaix_analysis_jobs;
create policy musaix_analysis_jobs_select_own
  on public.musaix_analysis_jobs
  for select
  using (auth.uid() = user_id);

drop policy if exists musaix_analysis_jobs_insert_own on public.musaix_analysis_jobs;
create policy musaix_analysis_jobs_insert_own
  on public.musaix_analysis_jobs
  for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.musaix_tracks as owned_track
      where owned_track.id = track_id
        and owned_track.user_id = auth.uid()
    )
  );

drop policy if exists musaix_analysis_jobs_update_own on public.musaix_analysis_jobs;
create policy musaix_analysis_jobs_update_own
  on public.musaix_analysis_jobs
  for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.musaix_tracks as owned_track
      where owned_track.id = track_id
        and owned_track.user_id = auth.uid()
    )
  );

drop policy if exists musaix_analysis_jobs_delete_own on public.musaix_analysis_jobs;
create policy musaix_analysis_jobs_delete_own
  on public.musaix_analysis_jobs
  for delete
  using (auth.uid() = user_id);

do $$
begin
  if to_regprocedure('public.set_musaix_updated_at()') is null then
    execute $fn$
      create function public.set_musaix_updated_at()
      returns trigger
      language plpgsql
      as $body$
      begin
        new.updated_at = now();
        return new;
      end;
      $body$;
    $fn$;
  end if;
end $$;

drop trigger if exists set_musaix_analysis_jobs_updated_at on public.musaix_analysis_jobs;
create trigger set_musaix_analysis_jobs_updated_at
  before update on public.musaix_analysis_jobs
  for each row execute function public.set_musaix_updated_at();

create index if not exists idx_musaix_analysis_jobs_user_id
  on public.musaix_analysis_jobs(user_id);
create index if not exists idx_musaix_analysis_jobs_track_id
  on public.musaix_analysis_jobs(track_id);
create index if not exists idx_musaix_analysis_jobs_status
  on public.musaix_analysis_jobs(status);

revoke all on table public.musaix_analysis_jobs from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.musaix_analysis_jobs from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select, insert, update, delete on table public.musaix_analysis_jobs to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on table public.musaix_analysis_jobs to service_role';
  end if;
end $$;

comment on table public.musaix_analysis_jobs is
  'Audio analysis jobs owned by auth.users. RLS is owner-only. Service role bypasses RLS for audio API workers.';
