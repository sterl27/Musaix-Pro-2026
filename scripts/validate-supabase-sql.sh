#!/usr/bin/env bash
# Apply the repo migrations to a local Postgres and check musaix_analysis_jobs RLS.
# Uses PGHOST/PGUSER/PGPASSWORD/PGDATABASE or DATABASE_URL when set (CI service).
# Otherwise uses the local peer-auth postgres role.
# Does not read Supabase credentials and does not call the Supabase API.

set -euo pipefail

# Notices from idempotent CREATE IF NOT EXISTS are expected. Keep errors.
export PGOPTIONS="${PGOPTIONS:--c client_min_messages=warning}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

MIGRATION_CANVAS="$ROOT/supabase/migrations/202606210001_musaix_canvas_v0_1_schema.sql"
MIGRATION_FOUNDATION="$ROOT/supabase/migrations/20260626000000_musaix_v2_audio_intelligence_foundation.sql"
MIGRATION_JOBS="$ROOT/supabase/migrations/20261206120000_musaix_analysis_jobs_ownership.sql"
AUDIT="$ROOT/supabase/audits/musaix_analysis_jobs_ownership_audit.sql"
HISTORICAL="$ROOT/supabase/audio-analysis-schema.sql"

run_psql() {
  if [[ -n "${PGHOST:-}${DATABASE_URL:-}" ]]; then
    psql -v ON_ERROR_STOP=1 "$@"
  else
    sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${PGDATABASE:-musaix_sql_test}" "$@"
  fi
}

apply_sql() {
  if [[ "$1" == "-" ]]; then
    run_psql --single-transaction -f -
  else
    run_psql --single-transaction -f - < "$1"
  fi
}

expect_failure() {
  local label="$1"
  local needle="$2"
  local file="$3"
  local output
  local status

  set +e
  output="$(run_psql --single-transaction -f - <"$file" 2>&1)"
  status=$?
  set -e

  if [[ "$status" -eq 0 ]]; then
    printf '%s\n' "$output"
    echo "expected failure: $label"
    exit 1
  fi
  if ! grep -Eq "$needle" <<<"$output"; then
    printf '%s\n' "$output"
    echo "failure for $label did not match /$needle/"
    exit 1
  fi
  echo "expected failure: $label"
}

python3 - "$HISTORICAL" <<'PY'
import re
import sys
from pathlib import Path

text = Path(sys.argv[1]).read_text()
if "HISTORICAL" not in text or "DO NOT APPLY" not in text:
    raise SystemExit("audio-analysis-schema.sql is missing its do-not-apply marker")
stripped = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
stripped = re.sub(r"--.*?$", "", stripped, flags=re.M)
if re.search(r"\bcreate\s+table\b", stripped, flags=re.I):
    raise SystemExit("audio-analysis-schema.sql still contains an executable CREATE TABLE")
if re.search(r"\bcreate\s+policy\b", stripped, flags=re.I):
    raise SystemExit("audio-analysis-schema.sql still contains an executable CREATE POLICY")
PY

if compgen -G "$ROOT/supabase/migrations/*audio-analysis-schema*" >/dev/null; then
  echo "historical schema must not live in supabase/migrations"
  exit 1
fi

apply_sql - <<'SQL'
drop extension if exists pgcrypto cascade;
drop schema if exists public cascade;
create schema public;
grant usage on schema public to public;
grant create on schema public to public;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key
);
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text,
  public boolean,
  file_size_limit bigint,
  allowed_mime_types text[]
);

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
SQL

apply_sql "$MIGRATION_CANVAS"
apply_sql "$MIGRATION_FOUNDATION"
apply_sql "$MIGRATION_CANVAS"
apply_sql "$MIGRATION_FOUNDATION"

apply_sql - <<'SQL'
insert into auth.users (id) values
  ('11111111-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222')
on conflict (id) do nothing;

insert into public.musaix_tracks (id, user_id, title) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'owned by a'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'owned by b')
on conflict (id) do nothing;
SQL

workdir="$(mktemp -d)"
chmod 755 "$workdir"
trap 'rm -rf "$workdir"' EXIT

write_case() {
  local dest="$1"
  shift
  cat >"$dest"
  cat "$MIGRATION_JOBS" >>"$dest"
  chmod 644 "$dest"
}

write_case "$workdir/null-user.sql" <<'SQL'
create table public.musaix_analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  track_id uuid,
  status text,
  progress smallint default 0,
  input_path text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
values (
  null,
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'queued',
  0,
  '11111111-1111-1111-1111-111111111111/a.wav'
);
SQL
expect_failure "null user_id" "not-null constraint|null value" "$workdir/null-user.sql"

write_case "$workdir/mismatch.sql" <<'SQL'
create table public.musaix_analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  track_id uuid,
  status text,
  progress smallint default 0,
  input_path text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
values (
  '11111111-1111-1111-1111-111111111111',
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'queued',
  0,
  '11111111-1111-1111-1111-111111111111/a.wav'
);
SQL
expect_failure "owner mismatch" "differs from the parent" "$workdir/mismatch.sql"

write_case "$workdir/bad-status.sql" <<'SQL'
create table public.musaix_analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  track_id uuid,
  status text,
  progress smallint default 0,
  input_path text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
values (
  '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'running',
  0,
  '11111111-1111-1111-1111-111111111111/a.wav'
);
SQL
expect_failure "status outside check" "musaix_analysis_jobs_status_check|check constraint" "$workdir/bad-status.sql"

write_case "$workdir/legacy-complete.sql" <<'SQL'
create table public.musaix_analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  track_id uuid,
  status text,
  progress smallint default 0,
  input_path text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
values (
  '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'complete',
  0,
  '11111111-1111-1111-1111-111111111111/a.wav'
);
SQL
expect_failure "status complete rejected" "musaix_analysis_jobs_status_check|check constraint" "$workdir/legacy-complete.sql"

run_psql -tA -c "select to_regclass('public.musaix_analysis_jobs') is null"
absent="$(run_psql -tA -c "select to_regclass('public.musaix_analysis_jobs') is null")"
if [[ "$absent" != "t" ]]; then
  echo "failed migrations left musaix_analysis_jobs behind"
  exit 1
fi

# Live shape first: policies, checks, and indexes must survive the migration unchanged.
apply_sql - <<'SQL'
create table public.musaix_analysis_jobs (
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

create index index_musaix_analysis_jobs_track
  on public.musaix_analysis_jobs (track_id);
create index musaix_analysis_jobs_user_id_created_at_idx
  on public.musaix_analysis_jobs (user_id, created_at desc);
create index musaix_analysis_jobs_status_created_at_active_idx
  on public.musaix_analysis_jobs (status, created_at)
  where status in ('queued', 'processing');

alter table public.musaix_analysis_jobs enable row level security;

create policy "Users can read own analysis jobs"
  on public.musaix_analysis_jobs
  for select
  to authenticated
  using (auth.uid() = user_id);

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

create policy "Users can delete own queued analysis jobs"
  on public.musaix_analysis_jobs
  for delete
  to authenticated
  using (auth.uid() = user_id and status = 'queued');

insert into public.musaix_analysis_jobs (
  user_id, track_id, status, progress, input_path, result, error_message
) values (
  '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'completed',
  100,
  '11111111-1111-1111-1111-111111111111/song.wav',
  '{"ok":true}'::jsonb,
  null
);

create table public.musaix_policy_snapshot as
select policyname, cmd, qual, with_check, roles::text as roles
from pg_policies
where schemaname = 'public'
  and tablename = 'musaix_analysis_jobs';

create table public.musaix_index_snapshot as
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'musaix_analysis_jobs';
SQL

apply_sql "$MIGRATION_JOBS"
apply_sql "$MIGRATION_JOBS"

apply_sql - <<'SQL'
do $$
begin
  if exists (
    select policyname, cmd, qual, with_check, roles
    from public.musaix_policy_snapshot
    except
    select policyname, cmd, qual, with_check, roles::text
    from pg_policies
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
  ) or exists (
    select policyname, cmd, qual, with_check, roles::text
    from pg_policies
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
    except
    select policyname, cmd, qual, with_check, roles
    from public.musaix_policy_snapshot
  ) then
    raise exception 'live policies changed';
  end if;

  if exists (
    select indexname, indexdef
    from public.musaix_index_snapshot
    except
    select indexname, indexdef
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
  ) or exists (
    select indexname, indexdef
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
    except
    select indexname, indexdef
    from public.musaix_index_snapshot
  ) then
    raise exception 'live indexes changed';
  end if;

  if exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
      and cmd = 'UPDATE'
  ) then
    raise exception 'an update policy was added';
  end if;

  if (
    select status
    from public.musaix_analysis_jobs
    where input_path = '11111111-1111-1111-1111-111111111111/song.wav'
  ) is distinct from 'completed' then
    raise exception 'completed row did not survive';
  end if;
end $$;

drop table public.musaix_policy_snapshot;
drop table public.musaix_index_snapshot;
drop table public.musaix_analysis_jobs;
SQL

apply_sql "$MIGRATION_JOBS"
apply_sql "$MIGRATION_JOBS"

apply_sql - <<'SQL'
do $$
declare
  policy_count integer;
  broad_count integer;
begin
  if not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'musaix_analysis_jobs'
      and c.relrowsecurity
  ) then
    raise exception 'RLS is not enabled on musaix_analysis_jobs';
  end if;

  select count(*)
    into policy_count
  from pg_policies
  where schemaname = 'public'
    and tablename = 'musaix_analysis_jobs';
  if policy_count <> 3 then
    raise exception 'expected 3 live policies, found %', policy_count;
  end if;

  if exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
      and cmd = 'UPDATE'
  ) then
    raise exception 'fresh database gained an update policy';
  end if;

  if (
    select array_agg(policyname order by policyname)
    from pg_policies
    where schemaname = 'public'
      and tablename = 'musaix_analysis_jobs'
  ) is distinct from array[
    'Users can delete own queued analysis jobs',
    'Users can queue analysis for own tracks',
    'Users can read own analysis jobs'
  ]::name[] then
    raise exception 'live policy names did not match';
  end if;

  select count(*)
    into broad_count
  from pg_policy pol
  join pg_class c on c.oid = pol.polrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'musaix_analysis_jobs'
    and (
      pg_get_expr(pol.polqual, pol.polrelid) = 'true'
      or pg_get_expr(pol.polwithcheck, pol.polrelid) = 'true'
    );
  if broad_count <> 0 then
    raise exception 'a policy still uses a broad true expression';
  end if;

  if (
    select count(*)
    from pg_attribute
    where attrelid = 'public.musaix_analysis_jobs'::regclass
      and attname in (
        'user_id', 'track_id', 'status', 'progress', 'input_path', 'created_at', 'updated_at'
      )
      and attnotnull
      and not attisdropped
  ) <> 7 then
    raise exception 'expected NOT NULL user_id, track_id, status, progress, input_path, created_at, and updated_at';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.musaix_analysis_jobs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%completed%'
  ) then
    raise exception 'status check does not allow completed';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.musaix_analysis_jobs'::regclass
      and conname = 'musaix_analysis_jobs_progress_check'
  ) or not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.musaix_analysis_jobs'::regclass
      and conname = 'musaix_analysis_jobs_input_path_check'
  ) then
    raise exception 'progress or input_path check is missing';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.musaix_analysis_jobs'::regclass
      and conname = 'musaix_analysis_jobs_status_check'
      and contype = 'c'
  ) then
    raise exception 'status check constraint is missing';
  end if;

  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
     and a.attnum = any (c.conkey)
    where c.conrelid = 'public.musaix_analysis_jobs'::regclass
      and c.contype = 'f'
      and a.attname = 'user_id'
      and c.confrelid = 'auth.users'::regclass
  ) then
    raise exception 'user_id does not reference auth.users';
  end if;

  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
     and a.attnum = any (c.conkey)
    where c.conrelid = 'public.musaix_analysis_jobs'::regclass
      and c.contype = 'f'
      and a.attname = 'track_id'
      and c.confrelid = 'public.musaix_tracks'::regclass
  ) then
    raise exception 'track_id does not reference musaix_tracks';
  end if;
end $$;

grant select on public.musaix_tracks to authenticated;

insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
values (
  '22222222-2222-2222-2222-222222222222',
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'queued',
  0,
  '22222222-2222-2222-2222-222222222222/b.wav'
);

select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
set local role authenticated;
insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
values (
  '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'queued',
  0,
  '11111111-1111-1111-1111-111111111111/a.wav'
);
reset role;

do $$
declare
  visible integer;
  updated_rows integer;
  deleted_rows integer;
begin
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
  execute 'set local role authenticated';
  execute 'select count(*) from public.musaix_analysis_jobs' into visible;
  if visible <> 1 then
    raise exception 'owner A should see 1 job, saw %', visible;
  end if;

  begin
    execute $q$
      update public.musaix_analysis_jobs
      set status = 'processing'
      where user_id = '11111111-1111-1111-1111-111111111111'
    $q$;
    get diagnostics updated_rows = row_count;
    if updated_rows <> 0 then
      raise exception 'authenticated update touched % rows; there is no update grant or policy', updated_rows;
    end if;
  exception
    when insufficient_privilege then
      null;
  end;

  execute $q$
    delete from public.musaix_analysis_jobs
    where user_id = '22222222-2222-2222-2222-222222222222'
  $q$;
  get diagnostics deleted_rows = row_count;
  if deleted_rows <> 0 then
    raise exception 'owner A deleted % jobs owned by B', deleted_rows;
  end if;
  execute 'reset role';
end $$;

do $$
declare
  deleted_rows integer;
begin
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
  execute 'set local role authenticated';
  begin
    execute $q$
      insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
      values (
        '11111111-1111-1111-1111-111111111111',
        'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        'queued',
        0,
        '11111111-1111-1111-1111-111111111111/other.wav'
      )
    $q$;
    raise exception 'insert onto another user track was allowed';
  exception
    when insufficient_privilege then
      if sqlerrm not ilike '%row-level security%' then
        raise;
      end if;
  end;

  begin
    execute $q$
      insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
      values (
        '11111111-1111-1111-1111-111111111111',
        'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        'completed',
        0,
        '11111111-1111-1111-1111-111111111111/done.wav'
      )
    $q$;
    raise exception 'insert with status completed was allowed';
  exception
    when insufficient_privilege then
      if sqlerrm not ilike '%row-level security%' then
        raise;
      end if;
  end;

  begin
    execute $q$
      insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
      values (
        '11111111-1111-1111-1111-111111111111',
        'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        'queued',
        4,
        '11111111-1111-1111-1111-111111111111/progress.wav'
      )
    $q$;
    raise exception 'insert with progress other than 0 was allowed';
  exception
    when insufficient_privilege then
      if sqlerrm not ilike '%row-level security%' then
        raise;
      end if;
  end;

  execute $q$
    delete from public.musaix_analysis_jobs
    where user_id = '11111111-1111-1111-1111-111111111111'
      and status = 'queued'
  $q$;
  get diagnostics deleted_rows = row_count;
  if deleted_rows <> 1 then
    raise exception 'owner should delete 1 queued job, deleted %', deleted_rows;
  end if;
  execute 'reset role';
end $$;

set local role service_role;
insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
values (
  '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'completed',
  100,
  '11111111-1111-1111-1111-111111111111/worker.wav'
);
update public.musaix_analysis_jobs
set status = 'processing', progress = 10
where input_path = '22222222-2222-2222-2222-222222222222/b.wav';
reset role;

do $$
declare
  deleted_rows integer;
begin
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
  execute 'set local role authenticated';
  execute $q$
    delete from public.musaix_analysis_jobs
    where status = 'processing'
  $q$;
  get diagnostics deleted_rows = row_count;
  if deleted_rows <> 0 then
    raise exception 'delete of a processing job removed % rows', deleted_rows;
  end if;
  execute 'reset role';
end $$;

do $$
begin
  insert into public.musaix_analysis_jobs (user_id, track_id, status, progress, input_path)
  values (
    '11111111-1111-1111-1111-111111111111',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'complete',
    0,
    '11111111-1111-1111-1111-111111111111/bad.wav'
  );
  raise exception 'status complete was accepted';
exception
  when check_violation then
    null;
end $$;

do $$
declare
  blockers bigint;
begin
  if exists (
    select 1
    from public.musaix_analysis_jobs
    where user_id = '11111111-1111-1111-1111-111111111111'
      and track_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
  ) then
    raise exception 'service-role mismatch row was left in place';
  end if;

  select count(*)
    into blockers
  from (
    select 1
    from public.musaix_analysis_jobs
    where user_id is null
    union all
    select 1
    from public.musaix_tracks
    where user_id is null
    union all
    select 1
    from public.musaix_analysis_jobs as job
    left join public.musaix_tracks as track
      on track.id = job.track_id
    where job.track_id is null
       or track.id is null
    union all
    select 1
    from public.musaix_analysis_jobs as job
    join public.musaix_tracks as track
      on track.id = job.track_id
    where job.user_id is distinct from track.user_id
    union all
    select 1
    from public.musaix_analysis_jobs
    where status is not null
      and status not in ('queued', 'processing', 'completed', 'failed')
  ) as problems;
  if blockers <> 0 then
    raise exception 'ownership audit blockers = %', blockers;
  end if;
end $$;
SQL

run_psql -f - < "$AUDIT"
echo "supabase sql validation passed"
