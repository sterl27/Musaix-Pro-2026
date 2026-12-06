-- Read-only pre-apply audit for musaix_analysis_jobs ownership.
-- Run this in the Supabase SQL editor before applying
-- supabase/migrations/20261206120000_musaix_analysis_jobs_ownership.sql.
-- Do not insert, update, delete, or alter from this file.
--
-- The live project is expected to already have public.musaix_analysis_jobs
-- and public.musaix_tracks. If the first statement shows a null regclass,
-- stop: there is nothing to audit yet.
--
-- blocker_rows must be 0 before the migration is applied.
-- informational_rows may be non-zero. Null status and null timestamps are
-- stamped by the migration. The policy inventory is a listing, not a count
-- of bad rows: review any policy that is not an owner policy. The migration
-- drops every policy on musaix_analysis_jobs and recreates the four owner
-- policies, because permissive policies are OR-combined.

begin;
set transaction read only;

select
  to_regclass('public.musaix_analysis_jobs') as musaix_analysis_jobs,
  to_regclass('public.musaix_tracks') as musaix_tracks;

select check_name, count(*)::bigint as problem_rows
from (
  select 'jobs_null_user_id' as check_name
  from public.musaix_analysis_jobs
  where user_id is null
  union all
  select 'tracks_null_user_id'
  from public.musaix_tracks
  where user_id is null
  union all
  select 'null_or_orphan_track_id'
  from public.musaix_analysis_jobs as job
  left join public.musaix_tracks as track
    on track.id = job.track_id
  where job.track_id is null
     or track.id is null
  union all
  select 'owner_mismatch'
  from public.musaix_analysis_jobs as job
  join public.musaix_tracks as track
    on track.id = job.track_id
  where job.user_id is distinct from track.user_id
  union all
  select 'status_outside_check'
  from public.musaix_analysis_jobs
  where status is not null
    and status not in ('queued', 'processing', 'complete', 'failed')
) as blockers
group by check_name
order by check_name;

select 'jobs_null_user_id' as check_name, id, user_id, track_id, status
from public.musaix_analysis_jobs
where user_id is null
order by id;

select 'tracks_null_user_id' as check_name, id, user_id, title, status
from public.musaix_tracks
where user_id is null
order by id;

select 'null_or_orphan_track_id' as check_name, job.id, job.user_id, job.track_id, job.status
from public.musaix_analysis_jobs as job
left join public.musaix_tracks as track
  on track.id = job.track_id
where job.track_id is null
   or track.id is null
order by job.id;

select
  'owner_mismatch' as check_name,
  job.id,
  job.user_id as job_user_id,
  job.track_id,
  track.user_id as track_user_id,
  job.status
from public.musaix_analysis_jobs as job
join public.musaix_tracks as track
  on track.id = job.track_id
where job.user_id is distinct from track.user_id
order by job.id;

select 'status_outside_check' as check_name, id, user_id, track_id, status
from public.musaix_analysis_jobs
where status is not null
  and status not in ('queued', 'processing', 'complete', 'failed')
order by id;

select check_name, count(*)::bigint as problem_rows
from (
  select 'null_status' as check_name
  from public.musaix_analysis_jobs
  where status is null
  union all
  select 'null_created_at'
  from public.musaix_analysis_jobs
  where created_at is null
  union all
  select 'null_updated_at'
  from public.musaix_analysis_jobs
  where updated_at is null
) as informational
group by check_name
order by check_name;

select 'null_status' as check_name, id, user_id, track_id
from public.musaix_analysis_jobs
where status is null
order by id;

select 'null_created_at' as check_name, id, user_id, track_id
from public.musaix_analysis_jobs
where created_at is null
order by id;

select 'null_updated_at' as check_name, id, user_id, track_id
from public.musaix_analysis_jobs
where updated_at is null
order by id;

select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('musaix_tracks', 'musaix_analysis_jobs')
order by tablename, policyname;

commit;
