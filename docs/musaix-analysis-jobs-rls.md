# musaix_analysis_jobs ownership

`public.musaix_tracks` is already hardened by `supabase/migrations/20260626000000_musaix_v2_audio_intelligence_foundation.sql`: `user_id` is `NOT NULL` and references `auth.users`, RLS is enabled, and select, insert, update, and delete are limited to `auth.uid() = user_id`. The new migration does not change that table.

`public.musaix_analysis_jobs` exists on the live project and was applied there as `20260728122629_musaix_analysis_jobs`. That version is not in this repo. `supabase/migrations/20261206120000_musaix_analysis_jobs_ownership.sql` creates the table on a fresh database and hardens it when the live table is already present.

Nothing in this change connects to the live project, pushes a migration, repairs migration history, or reads or writes environment secrets.

## Do not apply the historical schema

`supabase/audio-analysis-schema.sql` is a historical draft. Its statements are commented out. It targets `tracks`, `analysis_jobs`, and `analysis_results`. On the live project `public.tracks` is a different table (`id integer`, no `user_id`). Applying that file would collide with it. Audio ownership lives on `musaix_tracks` and `musaix_analysis_jobs`.

## Reconcile migration history first

Repo filenames do not match the live applied history, and the live project has migrations that are not in the repo. `supabase db push` will refuse or mis-apply until that history is reconciled. Do that before pushing `20261206120000`.

Preferred:

```bash
supabase migration list
supabase db pull
```

`supabase db pull` brings the live history, including `20260728122629_musaix_analysis_jobs`, into the repo so the new file is the only unapplied migration.

`supabase migration repair` is the alternative when a version is already applied (or was recorded and never applied) and should not be run again. Confirm the versions with `supabase migration list` first. Repair syntax:

```bash
supabase migration repair --status applied <version>
supabase migration repair --status reverted <version>
```

Known pairs called out for this project:

- repo `202606210001_musaix_canvas_v0_1_schema.sql` versus applied `20260621004739` (`musaix_canvas_v0_1_schema`)
- repo `20260626000000_musaix_v2_audio_intelligence_foundation.sql` versus applied `20260626052039`
- applied `20260728122629_musaix_analysis_jobs` is not in the repo

Do not mark `20261206120000` as applied until that file has actually run. These pairs are not a complete repair script. The live project has other applied migrations that are not in the repo.

## Audit, then apply

Run `supabase/audits/musaix_analysis_jobs_ownership_audit.sql` in the SQL editor. The script is a read-only transaction. It does not write.

`blocker_rows` must be empty (a count of 0 for every check) before applying:

- `jobs_null_user_id` — `musaix_analysis_jobs.user_id` is null. The migration does not invent an owner.
- `tracks_null_user_id` — `musaix_tracks.user_id` is null. The foundation migration already declares this `NOT NULL`; a hit means the live table has drifted.
- `null_or_orphan_track_id` — `track_id` is null or does not match a `musaix_tracks.id`. The new foreign key rejects these.
- `owner_mismatch` — the job `user_id` differs from the parent track's `user_id`. RLS stops new mismatches. The migration also aborts if any of these rows are still present.
- `status_outside_check` — `status` is not `queued`, `processing`, `complete`, or `failed`.

`informational_rows` can be non-zero. Null `status` is set to `queued`. Null `created_at` and `updated_at` are set to `now()`.

The last result is the policy inventory. Review it before applying. Permissive policies are OR-combined, so the migration drops every policy on `musaix_analysis_jobs` and creates only:

- `musaix_analysis_jobs_select_own` — `auth.uid() = user_id`
- `musaix_analysis_jobs_delete_own` — `auth.uid() = user_id`
- `musaix_analysis_jobs_update_own` — using `auth.uid() = user_id`, with check that `auth.uid() = user_id` and the parent `musaix_tracks` row is owned by that user
- `musaix_analysis_jobs_insert_own` — the same with check as update

There is no `FOR ALL` policy and no policy that grants writes to every authenticated user. Insert and the update `WITH CHECK` both require the parent track. Select, update, and delete still require `auth.uid() = user_id` on the job.

Service role bypasses RLS. Audio API workers that use the service role key are outside these policies and must write `user_id` as the track owner themselves.

Detail queries under each check name return the row ids to fix. After those blocker queries are empty, apply the migration through the reconciled Supabase workflow. Do not run `supabase db push` against this repo until the history step above is done.

## Shape assumed for the live table

Issue #11 names the table and the applied version. It does not list columns. This repo has no `CREATE TABLE` for `musaix_analysis_jobs`. The migration assumes:

- an existing primary key, which is not replaced
- `user_id uuid` and `track_id uuid` when those columns exist
- `status text` limited to `queued`, `processing`, `complete`, or `failed` (the values on `MusaixAnalysisJob` in `lib/audio-analysis-contract.ts`, not the `musaix_tracks` status set)
- `created_at` and `updated_at` as `timestamptz`

A fresh database gets `id uuid primary key default gen_random_uuid()` plus those columns. Extra live columns, such as an `error` text or a result payload, are not dropped and are not added, because the issue does not describe them. An existing foreign key that already points at `auth.users` or `public.musaix_tracks` is kept, including its delete action. A foreign key that points somewhere else aborts the migration.
