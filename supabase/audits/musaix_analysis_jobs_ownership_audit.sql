-- Read-only pre-apply audit for musaix_analysis_jobs.
-- Run this in the Supabase SQL editor before applying
-- supabase/migrations/20261206120000_musaix_analysis_jobs_ownership.sql.
-- Do not insert, update, delete, or alter from this file.
--
-- The live project already has public.musaix_analysis_jobs. If the first
-- statement shows a null regclass, stop.
--
-- blocker_rows must be 0 before the migration is applied. The migration
-- does not invent owners, and it aborts when a job user_id differs from
-- the parent track owner. It also adds the status, progress, and input_path
-- checks when those checks are missing, so rows that violate them block apply.
--
-- Status values are queued, processing, completed, and failed.
-- informational_rows may be non-zero. Null started_at and completed_at are
-- allowed. The policy inventory is informational: this migration does not
-- drop live policies and does not add an UPDATE policy.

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
    and status not in ('queued', 'processing', 'completed', 'failed')
  union all
  select 'progress_outside_check'
  from public.musaix_analysis_jobs
  where progress is null
     or progress < 0
     or progress > 100
  union all
  select 'input_path_prefix'
  from public.musaix_analysis_jobs
  where input_path is null
     or user_id is null
     or not starts_with(input_path, user_id::text || '/')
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
  and status not in ('queued', 'processing', 'completed', 'failed')
order by id;

select 'progress_outside_check' as check_name, id, user_id, progress
from public.musaix_analysis_jobs
where progress is null
   or progress < 0
   or progress > 100
order by id;

select 'input_path_prefix' as check_name, id, user_id, input_path
from public.musaix_analysis_jobs
where input_path is null
   or user_id is null
   or not starts_with(input_path, user_id::text || '/')
order by id;

select check_name, count(*)::bigint as problem_rows
from (
  select 'null_started_at' as check_name
  from public.musaix_analysis_jobs
  where started_at is null
  union all
  select 'null_completed_at'
  from public.musaix_analysis_jobs
  where completed_at is null
) as informational
group by check_name
order by check_name;

select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('musaix_tracks', 'musaix_analysis_jobs')
order by tablename, policyname;

commit;
