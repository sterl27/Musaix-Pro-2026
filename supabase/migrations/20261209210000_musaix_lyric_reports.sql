-- Saved lyric analysis reports from the Audio page.
--
-- The analysis itself still runs in the browser. A saved report keeps the
-- lyrics, the tempo and a small summary of the numbers, so the list can show
-- them without re-running anything. Opening a report re-runs the analysis on
-- the saved lyrics.
--
-- public.lyric_audits was considered and not reused: it has no owner column,
-- no policies, and its columns belong to an AI grading pass, not this report.
--
-- Owner-only. Signed-in, non-guest users can read, add and delete their own
-- reports. Reports are not edited: save again to keep a new one. anon gets
-- nothing.

create table if not exists public.musaix_lyric_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  lyrics_text text not null,
  bpm numeric(5, 1),
  summary jsonb not null default '{}'::jsonb,
  analyzer_version smallint not null default 1,
  created_at timestamptz not null default now(),
  constraint musaix_lyric_reports_title_check
    check (char_length(btrim(title)) between 1 and 120),
  constraint musaix_lyric_reports_lyrics_check
    check (char_length(btrim(lyrics_text)) between 1 and 20000),
  constraint musaix_lyric_reports_bpm_check
    check (bpm is null or bpm between 40 and 240),
  constraint musaix_lyric_reports_summary_check
    check (jsonb_typeof(summary) = 'object' and pg_column_size(summary) <= 4096)
);

comment on table public.musaix_lyric_reports is
  'Saved Audio page lyric analysis reports. Owner-only RLS, no anon, no guest writes, no updates.';

create index if not exists musaix_lyric_reports_user_created_idx
  on public.musaix_lyric_reports (user_id, created_at desc);

alter table public.musaix_lyric_reports enable row level security;

revoke all on public.musaix_lyric_reports from anon;
revoke all on public.musaix_lyric_reports from authenticated;
grant select, insert, delete on public.musaix_lyric_reports to authenticated;

drop policy if exists "Users read own lyric reports" on public.musaix_lyric_reports;
create policy "Users read own lyric reports"
  on public.musaix_lyric_reports for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users save own lyric reports" on public.musaix_lyric_reports;
create policy "Users save own lyric reports"
  on public.musaix_lyric_reports for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "Users delete own lyric reports" on public.musaix_lyric_reports;
create policy "Users delete own lyric reports"
  on public.musaix_lyric_reports for delete to authenticated
  using ((select auth.uid()) = user_id);
