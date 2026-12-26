import { driveFolderName, driveOAuthConfig, type DriveOAuthConfig } from './env';
import { DriveError, ensureDriveFolder, refreshDriveAccessToken, revokeDriveToken, trashDriveFile } from './drive';
import type { SignedInUser } from './session';
import { decryptToken, encryptToken } from './token-crypto';

/**
 * The link between a Musaix Pro user and their Google Drive, in
 * public.musaix_google_drive_links (owner-only RLS). The refresh token is kept
 * encrypted with GOOGLE_TOKEN_ENCRYPTION_KEY and bound to its owner's id; the
 * row alone cannot reach Drive.
 */

const TABLE = 'musaix_google_drive_links';

type LinkRow = { refresh_token_sealed: string; folder_id: string | null };

/** Thrown when the stored link exists but cannot be used: the artist connects again. */
function reconnectRequired(): DriveError {
  return new DriveError('Google Drive access has lapsed. Connect Drive again.', 401);
}

/**
 * Saves a new link. It never overwrites one: replacing a connection would drop
 * the only token for the old Google grant, so the artist disconnects first.
 */
export async function saveDriveLink(user: SignedInUser, config: DriveOAuthConfig, refreshToken: string, scope: string): Promise<void> {
  const { error } = await user.supabase.from(TABLE).insert({
    user_id: user.id,
    refresh_token_sealed: encryptToken(refreshToken, config.encryptionKey, user.id),
    scope
  });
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

export async function hasDriveLink(user: SignedInUser): Promise<boolean> {
  return Boolean(await readLink(user));
}

export async function driveLinkStatus(user: SignedInUser): Promise<{ connected: boolean; folderId: string | null }> {
  const row = await readLink(user);
  return { connected: Boolean(row), folderId: row?.folder_id ?? null };
}

function openToken(row: LinkRow, config: DriveOAuthConfig, userId: string): string {
  try {
    return decryptToken(row.refresh_token_sealed, config.encryptionKey, userId);
  } catch {
    // The key changed, or the row was not sealed for this user.
    throw reconnectRequired();
  }
}

export type DriveSession = { accessToken: string; folderId: string };

/** A fresh access token and the Musaix Pro folder id, or null when Drive is not connected. */
export async function openDriveSession(user: SignedInUser, config: DriveOAuthConfig | null = driveOAuthConfig()): Promise<DriveSession | null> {
  if (!config) return null;
  const row = await readLink(user);
  if (!row) return null;
  const accessToken = await refreshDriveAccessToken(config, openToken(row, config, user.id));
  if (row.folder_id) {
    const folderId = await ensureDriveFolder(accessToken, driveFolderName(), row.folder_id);
    if (folderId !== row.folder_id) {
      await user.supabase.from(TABLE).update({ folder_id: folderId, updated_at: new Date().toISOString() }).eq('user_id', user.id);
    }
    return { accessToken, folderId };
  }

  // First use. Two requests can get here together, so only the first one to
  // record a folder wins, and every request then uses the recorded id.
  const created = await ensureDriveFolder(accessToken, driveFolderName(), null);
  await user.supabase
    .from(TABLE)
    .update({ folder_id: created, updated_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .is('folder_id', null);
  const settled = await readLink(user);
  const folderId = settled?.folder_id ?? created;
  if (folderId !== created) {
    try {
      await trashDriveFile(accessToken, created);
    } catch {
      // An empty spare folder is harmless; the recorded one is used either way.
    }
  }
  return { accessToken, folderId };
}

/**
 * Revokes Musaix Pro's access at Google, then deletes the row. Files in Drive
 * stay. If Google cannot be reached, the row is kept so the artist can retry.
 * A token that can no longer be opened is deleted, since it is unusable.
 */
export async function removeDriveLink(user: SignedInUser, config: DriveOAuthConfig | null = driveOAuthConfig()): Promise<void> {
  const row = await readLink(user);
  if (!row) return;
  if (config) {
    let token: string | null = null;
    try {
      token = decryptToken(row.refresh_token_sealed, config.encryptionKey, user.id);
    } catch {
      token = null;
    }
    if (token) await revokeDriveToken(token);
  }
  const { error } = await user.supabase.from(TABLE).delete().eq('user_id', user.id);
  if (error) throw new DriveError('Could not remove the Google Drive connection.');
}
