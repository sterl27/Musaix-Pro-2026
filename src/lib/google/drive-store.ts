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

/** Postgres unique violation: another request already saved this user's link. */
const UNIQUE_VIOLATION = '23505';

export class DriveLinkExistsError extends DriveError {
  constructor() {
    super('Google Drive is already connected.', 409);
    this.name = 'DriveLinkExistsError';
  }
}

/**
 * Saves a new link. It never overwrites one: replacing a connection would drop
 * the only token for the old Google grant, so the artist disconnects first.
 * Throws DriveLinkExistsError when another request saved a link first.
 */
export async function saveDriveLink(user: SignedInUser, config: DriveOAuthConfig, refreshToken: string, scope: string): Promise<void> {
  const { error } = await user.supabase.from(TABLE).insert({
    user_id: user.id,
    refresh_token_sealed: encryptToken(refreshToken, config.encryptionKey, user.id),
    scope
  });
  if (error?.code === UNIQUE_VIOLATION) throw new DriveLinkExistsError();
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
  const folderId = await settleFolder(user, accessToken, row);
  return { accessToken, folderId };
}

/**
 * Makes sure the recorded folder exists and returns the id that is recorded.
 * Requests can race here (first use, or after the folder was deleted), so the
 * folder id is only written over the value this request read, and every request
 * then uses whatever ended up recorded. Nothing is uploaded until an id is
 * recorded. A folder is trashed only if this request created it and lost.
 */
async function settleFolder(user: SignedInUser, accessToken: string, link: LinkRow): Promise<string> {
  const recorded = link.folder_id;
  const folder = await ensureDriveFolder(accessToken, driveFolderName(), recorded);
  if (folder.id === recorded) return folder.id;

  // Bound to the token this request opened, so a request that started before a
  // disconnect and reconnect never writes into, or reads from, the new link.
  let update = user.supabase
    .from(TABLE)
    .update({ folder_id: folder.id, updated_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('refresh_token_sealed', link.refresh_token_sealed);
  update = recorded === null ? update.is('folder_id', null) : update.eq('folder_id', recorded);
  const { error } = await update;
  if (error) throw new DriveError('Could not record the Musaix Pro folder.');

  const current = await readLink(user);
  if (!current || current.refresh_token_sealed !== link.refresh_token_sealed) {
    throw new DriveError('The Google Drive connection changed while this request ran. Try again.', 409);
  }
  const settled = current.folder_id;
  if (!settled) throw new DriveError('Could not record the Musaix Pro folder.');
  if (settled !== folder.id && folder.created) {
    try {
      await trashDriveFile(accessToken, folder.id);
    } catch {
      // An empty spare folder is harmless; the recorded one is used either way.
    }
  }
  return settled;
}

/**
 * Revokes Musaix Pro's access at Google, then deletes the row. Files in Drive
 * stay. If Google cannot be reached, the row is kept so the artist can retry.
 * A token that can no longer be opened is deleted, since it is unusable.
 */
export async function removeDriveLink(user: SignedInUser, config: DriveOAuthConfig | null = driveOAuthConfig()): Promise<void> {
  const row = await readLink(user);
  if (!row) return;
  // Without the settings the token cannot be revoked, so keep it for a later try.
  if (!config) throw new DriveError('Google Drive is not set up for this app, so the connection cannot be revoked yet.');
  let token: string | null = null;
  try {
    token = decryptToken(row.refresh_token_sealed, config.encryptionKey, user.id);
  } catch {
    token = null;
  }
  if (token) await revokeDriveToken(token);
  // Delete only the link this request revoked, never one connected since.
  const { error } = await user.supabase
    .from(TABLE)
    .delete()
    .eq('user_id', user.id)
    .eq('refresh_token_sealed', row.refresh_token_sealed);
  if (error) throw new DriveError('Could not remove the Google Drive connection.');
}
