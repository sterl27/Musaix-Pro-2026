import { driveFolderName, driveOAuthConfig, type DriveOAuthConfig } from './env';
import { DriveError, ensureDriveFolder, refreshDriveAccessToken, revokeDriveToken } from './drive';
import type { SignedInUser } from './session';
import { decryptToken, encryptToken } from './token-crypto';

/**
 * The link between a Musaix Pro user and their Google Drive, in
 * public.musaix_google_drive_links (owner-only RLS). The refresh token is kept
 * encrypted with GOOGLE_TOKEN_ENCRYPTION_KEY; the row alone cannot reach Drive.
 */

const TABLE = 'musaix_google_drive_links';

type LinkRow = { refresh_token_sealed: string; folder_id: string | null };

export async function saveDriveLink(user: SignedInUser, config: DriveOAuthConfig, refreshToken: string, scope: string): Promise<void> {
  const { error } = await user.supabase.from(TABLE).upsert(
    {
      user_id: user.id,
      refresh_token_sealed: encryptToken(refreshToken, config.encryptionKey),
      scope,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'user_id' }
  );
  if (error) throw new DriveError('Could not save the Google Drive connection.');
}

async function readLink(user: SignedInUser): Promise<LinkRow | null> {
  const { data, error } = await user.supabase
    .from(TABLE)
    .select('refresh_token_sealed, folder_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw new DriveError('Could not read the Google Drive connection.');
  return (data as LinkRow | null) ?? null;
}

export async function driveLinkStatus(user: SignedInUser): Promise<{ connected: boolean; folderId: string | null }> {
  const row = await readLink(user);
  return { connected: Boolean(row), folderId: row?.folder_id ?? null };
}

export type DriveSession = { accessToken: string; folderId: string };

/** A fresh access token and the Musaix Pro folder id, or null when Drive is not connected. */
export async function openDriveSession(user: SignedInUser, config: DriveOAuthConfig | null = driveOAuthConfig()): Promise<DriveSession | null> {
  if (!config) return null;
  const row = await readLink(user);
  if (!row) return null;
  const accessToken = await refreshDriveAccessToken(config, decryptToken(row.refresh_token_sealed, config.encryptionKey));
  const folderId = await ensureDriveFolder(accessToken, driveFolderName(), row.folder_id);
  if (folderId !== row.folder_id) {
    await user.supabase.from(TABLE).update({ folder_id: folderId, updated_at: new Date().toISOString() }).eq('user_id', user.id);
  }
  return { accessToken, folderId };
}

/** Revokes Musaix Pro's access at Google, then deletes the row. Files in Drive stay. */
export async function removeDriveLink(user: SignedInUser, config: DriveOAuthConfig | null = driveOAuthConfig()): Promise<void> {
  const row = await readLink(user);
  if (row && config) {
    try {
      await revokeDriveToken(decryptToken(row.refresh_token_sealed, config.encryptionKey));
    } catch {
      // Already revoked or the key changed; deleting the row still disconnects.
    }
  }
  const { error } = await user.supabase.from(TABLE).delete().eq('user_id', user.id);
  if (error) throw new DriveError('Could not remove the Google Drive connection.');
}
