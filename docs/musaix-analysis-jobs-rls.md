# musaix_analysis_jobs ownership

`public.musaix_tracks` is already hardened by `supabase/migrations/20260626000000_musaix_v2_audio_intelligence_foundation.sql`: `user_id` is `NOT NULL` and references `auth.users`, RLS is enabled, and select, insert, update, and delete are limited to `auth.uid() = user_id`. The jobs migration does not change that table.

`public.musaix_analysis_jobs` already exists on the live project. It was applied there as `20260728122629_musaix_analysis_jobs`, with `20260728122809_index_musaix_analysis_jobs_track` adding the track index. Neither version is in this repo. `supabase/migrations/20261206120000_musaix_analysis_jobs_ownership.sql` creates that live shape on a fresh database. Applied to the live shape, it does not replace policies, checks, or equivalent indexes.

Nothing in this change connects to the live project, pushes a migration, repairs migration history, or reads or writes environment secrets.

## Do not db push this folder as-is

Repo migration filenames use different version prefixes than the versions recorded on the live project. `supabase db push` compares those versions literally. Pushing `supabase/migrations` before history is reconciled will try to re-apply files the project already ran under other timestamps, and it does not know about live migrations that were never committed here.

Reconcile first:

```bash
supabase migration list
supabase db pull
```

`supabase db pull` copies the live history, including `20260728122629_musaix_analysis_jobs` and `20260728122809_index_musaix_analysis_jobs_track`, into the repo. After that, `20261206120000` is the unapplied file.

`supabase migration repair` is the alternative when a version is already applied, or was recorded and never applied. Confirm the list before changing any version:

```bash
supabase migration repair --status applied <version>
supabase migration repair --status reverted <version>
```

Known pairs, not a complete repair script:

- repo `202606210001_musaix_canvas_v0_1_schema.sql` versus applied `20260621004739` (`musaix_canvas_v0_1_schema`)
- repo `20260626000000_musaix_v2_audio_intelligence_foundation.sql` versus applied `20260626052039`
- applied `20260728122629_musaix_analysis_jobs` is not in the repo
- applied `20260728122809_index_musaix_analysis_jobs_track` is not in the repo

Do not mark `20261206120000` as applied until that file has actually run. The live project has other applied migrations that are not in the repo.

## Do not apply the historical schema

`supabase/audio-analysis-schema.sql` is a historical draft. Its statements are commented out. It targets `tracks`, `analysis_jobs`, and `analysis_results`, and its job status value is the old `complete` spelling. On the live project `public.tracks` is a different table (`id integer`, no `user_id`). Audio ownership lives on `musaix_tracks` and `musaix_analysis_jobs`.

## Live shape this migration codifies

Columns: `id uuid` primary key default `gen_random_uuid()`, `user_id uuid NOT NULL`, `track_id uuid NOT NULL`, `status text NOT NULL` default `queued`, `progress smallint NOT NULL` default `0`, `input_path text NOT NULL`, `result jsonb`, `error_message text`, `worker_region text`, `created_at` and `updated_at` `timestamptz NOT NULL` default `now()`, `started_at` and `completed_at` `timestamptz`.

Foreign keys: `user_id` references `auth.users` and `track_id` references `musaix_tracks`, both `ON DELETE CASCADE`. An existing foreign key that already points at the right table is kept.

Checks:

- `status in ('queued', 'processing', 'completed', 'failed')`
- `progress between 0 and 100`
- `input_path` starts with `user_id::text || '/'`

`MusaixAnalysisJobStatus` in `lib/audio-analysis-contract.ts` uses `completed`, the same spelling as the database.

Indexes already on live are not duplicated. The track index is created as `index_musaix_analysis_jobs_track` only when no single-column `track_id` index exists (the live migration that added it is `20260728122809_index_musaix_analysis_jobs_track`). `(user_id, created_at desc)` and the partial `(status, created_at)` index for `queued` and `processing` are created only when no equivalent index exists. The audit did not include those two index names. This file does not add `idx_musaix_analysis_jobs_user_id`, `idx_musaix_analysis_jobs_track_id`, or `idx_musaix_analysis_jobs_status`.

The audit did not show an `updated_at` trigger. This migration does not add one, so applying it does not change how live updates stamp `updated_at`. `public.set_musaix_updated_at()` from the foundation migration is still there for a later change.

## Policies

Live policies are for `authenticated` only. The migration leaves an existing `SELECT` policy in place. On a fresh database it creates `Users can read own analysis jobs` with `auth.uid() = user_id`. The live audit described that predicate and did not give the policy name.

It creates these only when the name is missing:

- `Users can queue analysis for own tracks` — insert requires `auth.uid() = user_id`, `status = 'queued'`, `progress = 0`, `result` and `error_message` null, and a `musaix_tracks` row owned by `auth.uid()`
- `Users can delete own queued analysis jobs` — delete requires `auth.uid() = user_id` and `status = 'queued'`

There is no user `UPDATE` policy. Service role bypasses RLS, which is how audio API workers update jobs. Do not add an update policy or a broad authenticated write policy.

## Audit, then apply

Run `supabase/audits/musaix_analysis_jobs_ownership_audit.sql` in the SQL editor. The script is a read-only transaction.

`blocker_rows` must be empty before applying:

- `jobs_null_user_id` — `musaix_analysis_jobs.user_id` is null
- `tracks_null_user_id` — `musaix_tracks.user_id` is null
- `null_or_orphan_track_id` — `track_id` is null or does not match a `musaix_tracks.id`
- `owner_mismatch` — the job `user_id` differs from the parent track's `user_id`. The migration aborts if any of these rows remain
- `status_outside_check` — `status` is not `queued`, `processing`, `completed`, or `failed`
- `progress_outside_check` — `progress` is null or outside 0..100
- `input_path_prefix` — `input_path` is null or does not start with `user_id || '/'`

Null `started_at` and `completed_at` are informational. The last result lists policies so you can see the live `SELECT` name before apply. The migration will not drop it.
