-- Google Drive connection per Musaix Pro user.
--
-- One row per user: the OAuth refresh token Google returns when the artist
-- connects Drive, encrypted by the app with GOOGLE_TOKEN_ENCRYPTION_KEY before
-- it is written, and the id of the "Musaix Pro" folder the app keeps files in.
-- The token is useless without that server-side key.
--
-- No existing table fits: musaix_tracks and the musaix-audio bucket hold
-- audio, not account links.
--
-- The sealed token is bound to its owner's id (AES-GCM additional data), so a
-- token copied into another row does not open.
--
-- Owner-only. Signed-in, non-guest users can read, add and delete their own
-- row, and update only its folder id. anon gets nothing.

create table if not exists public.musaix_google_drive_links (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  refresh_token_sealed text not null,
  scope text not null default 'https://www.googleapis.com/auth/drive.file',
  folder_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint musaix_google_drive_links_token_check
    check (refresh_token_sealed like 'v1.%' and char_length(refresh_token_sealed) <= 2048),
  constraint musaix_google_drive_links_folder_check
    check (folder_id is null or char_length(folder_id) between 1 and 200)
);

comment on table public.musaix_google_drive_links is
  'Google Drive OAuth link per user. Refresh token encrypted by the app. Owner-only RLS, no anon, no guest writes.';

alter table public.musaix_google_drive_links enable row level security;

revoke all on public.musaix_google_drive_links from anon;
revoke all on public.musaix_google_drive_links from authenticated;
grant select, insert, delete on public.musaix_google_drive_links to authenticated;
-- The sealed token is written once on insert. Updates only move the folder id.
grant update (folder_id, updated_at) on public.musaix_google_drive_links to authenticated;

drop policy if exists "Users read own drive link" on public.musaix_google_drive_links;
create policy "Users read own drive link"
  on public.musaix_google_drive_links for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users add own drive link" on public.musaix_google_drive_links;
create policy "Users add own drive link"
  on public.musaix_google_drive_links for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "Users update own drive link" on public.musaix_google_drive_links;
create policy "Users update own drive link"
  on public.musaix_google_drive_links for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "Users delete own drive link" on public.musaix_google_drive_links;
create policy "Users delete own drive link"
  on public.musaix_google_drive_links for delete to authenticated
  using ((select auth.uid()) = user_id);
