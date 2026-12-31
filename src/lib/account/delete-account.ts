import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { removeDriveLink } from '@/lib/google/drive-store';
import type { SignedInUser } from '@/lib/google/session';
import { MUSAIX_BUCKETS } from '@/types/musaix-supabase';

export class AccountDeletionError extends Error {
  constructor(message: string, readonly status = 500) {
    super(message);
    this.name = 'AccountDeletionError';
  }
}

/** Tables keyed to the user by user_id. Children come before the rows they reference. */
export const USER_TABLES = [
  'musaix_report_exports',
  'musaix_hook_candidates',
  'musaix_report_sections',
  'musaix_audio_reports',
  'musaix_analysis_jobs',
  'musaix_memory_items',
  'musaix_tracks',
  'musaix_lyric_reports',
  'exports',
  'prompts',
  'references',
  'projects',
  'musaix_google_drive_links'
] as const;

const BUCKETS = Object.values(MUSAIX_BUCKETS);

/** Service-role client for deleting the auth user. Null when SUPABASE_SERVICE_ROLE_KEY is not set. */
export function adminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Every object under <user id>/ in a bucket, walking subfolders. */
async function listOwnedObjects(admin: SupabaseClient, bucket: string, prefix: string): Promise<string[]> {
  const found: string[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: pageSize, offset });
    if (error) throw new AccountDeletionError('Could not list your stored files. Nothing else was deleted. Try again.');
    const items = data ?? [];
    for (const item of items) {
      const path = prefix + '/' + item.name;
      // Supabase lists folders as entries without an id.
      if (item.id === null || item.id === undefined) found.push(...(await listOwnedObjects(admin, bucket, path)));
      else found.push(path);
    }
    if (items.length < pageSize) return found;
  }
}

async function deleteOwnedObjects(admin: SupabaseClient, userId: string): Promise<void> {
  for (const bucket of BUCKETS) {
    const paths = await listOwnedObjects(admin, bucket, userId);
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) throw new AccountDeletionError('Could not delete your stored files. Your account was kept. Try again.');
    }
  }
}

async function deleteIntake(admin: SupabaseClient, userId: string): Promise<void> {
  // Module One rows are keyed by artist_id. Paste events hang off the intake rows.
  const { data, error } = await admin.from('musaix_intake_module_one').select('id').eq('artist_id', userId);
  if (error) throw new AccountDeletionError('Could not read your Module One briefs. Your account was kept. Try again.');
  const ids = (data ?? []).map(row => (row as { id: string }).id);
  if (ids.length) {
    const { error: pasteError } = await admin.from('musaix_intake_paste_events').delete().in('intake_id', ids);
    if (pasteError) throw new AccountDeletionError('Could not delete your Module One history. Your account was kept. Try again.');
  }
  const { error: intakeError } = await admin.from('musaix_intake_module_one').delete().eq('artist_id', userId);
  if (intakeError) throw new AccountDeletionError('Could not delete your Module One briefs. Your account was kept. Try again.');
}

/**
 * Deletes everything the app stores for this user, then the auth user.
 * Order: revoke and forget Drive, delete stored files, delete rows, delete the auth user.
 * Any failure stops before the auth user is deleted, so the user can sign in and retry.
 */
export async function deleteAccount(user: SignedInUser, admin: SupabaseClient): Promise<void> {
  try {
    await removeDriveLink(user);
  } catch {
    throw new AccountDeletionError('Could not disconnect Google Drive, so your account was kept. Try again in a moment.', 502);
  }
  await deleteOwnedObjects(admin, user.id);
  await deleteIntake(admin, user.id);

  for (const table of USER_TABLES) {
    const { error } = await admin.from(table).delete().eq('user_id', user.id);
    if (error) throw new AccountDeletionError('Could not delete your saved work. Your account was kept. Try again.');
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) throw new AccountDeletionError('Could not delete your account. Try again in a moment.');
}
