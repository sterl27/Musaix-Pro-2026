import type { DriveOAuthConfig } from './env';

/**
 * Google Drive for Musaix Pro, through OAuth as the signed-in artist.
 *
 * Scope is drive.file: the app sees only the files and folders it created or
 * that you opened with it, never the rest of your Drive. A service account is
 * not used, because it has no storage of its own in a personal Drive.
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FILE_FIELDS = 'id,name,mimeType,size,modifiedTime,webViewLink';

export class DriveError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'DriveError';
  }
}

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
};

export function buildDriveAuthUrl(config: DriveOAuthConfig, state: string): string {
  const url = new URL(AUTH_URL);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', DRIVE_SCOPE);
  // offline + consent so Google returns a refresh token every time you connect.
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', state);
  return url.toString();
}

type TokenResponse = { access_token?: string; refresh_token?: string; scope?: string; expires_in?: number };

async function postToken(params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString()
  });
  if (!response.ok) throw new DriveError(`Google token exchange answered ${response.status}.`, response.status);
  return (await response.json()) as TokenResponse;
}

export async function exchangeDriveCode(config: DriveOAuthConfig, code: string): Promise<{ accessToken: string; refreshToken: string; scope: string }> {
  const data = await postToken({
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: 'authorization_code'
  });
  if (!data.access_token || !data.refresh_token) {
    throw new DriveError('Google did not return a refresh token. Remove Musaix Pro from your Google account access and connect again.');
  }
  return { accessToken: data.access_token, refreshToken: data.refresh_token, scope: data.scope ?? DRIVE_SCOPE };
}

export async function refreshDriveAccessToken(config: DriveOAuthConfig, refreshToken: string): Promise<string> {
  let data: TokenResponse;
  try {
    data = await postToken({
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'refresh_token'
    });
  } catch (error) {
    // Google answers 400 invalid_grant once access is revoked or expired: the artist has to connect again.
    if (error instanceof DriveError && error.status === 400) throw new DriveError('Google Drive access has lapsed.', 401);
    throw error;
  }
  if (!data.access_token) throw new DriveError('Google did not return an access token.');
  return data.access_token;
}

export async function revokeDriveToken(token: string): Promise<void> {
  await fetch(REVOKE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }).toString()
  });
}

async function driveFetch(accessToken: string, url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const response = await fetch(url, { ...init, headers });
  if (!response.ok) throw new DriveError(`Google Drive answered ${response.status}.`, response.status);
  return response;
}

function quoteDriveString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/**
 * Returns the Musaix Pro folder's id. Reuses knownId while it exists and is not
 * trashed, then any folder of that name the app made earlier, then creates one.
 */
export async function ensureDriveFolder(accessToken: string, name: string, knownId?: string | null): Promise<string> {
  if (knownId) {
    try {
      const response = await driveFetch(accessToken, `${DRIVE_API}/files/${encodeURIComponent(knownId)}?fields=id,trashed`);
      const folder = (await response.json()) as { id?: string; trashed?: boolean };
      if (folder.id && !folder.trashed) return folder.id;
    } catch (error) {
      if (!(error instanceof DriveError) || error.status !== 404) throw error;
    }
  }

  const query = `name = ${quoteDriveString(name)} and mimeType = '${FOLDER_MIME}' and trashed = false`;
  const search = await driveFetch(accessToken, `${DRIVE_API}/files?${new URLSearchParams({ q: query, fields: 'files(id)', pageSize: '1' })}`);
  const found = (await search.json()) as { files?: Array<{ id: string }> };
  if (found.files?.[0]?.id) return found.files[0].id;

  const created = await driveFetch(accessToken, `${DRIVE_API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME })
  });
  const folder = (await created.json()) as { id?: string };
  if (!folder.id) throw new DriveError('Google Drive did not return the new folder.');
  return folder.id;
}

export async function listDriveFiles(accessToken: string, folderId: string): Promise<DriveFile[]> {
  const params = new URLSearchParams({
    q: `${quoteDriveString(folderId)} in parents and trashed = false`,
    fields: `files(${FILE_FIELDS})`,
    orderBy: 'modifiedTime desc',
    pageSize: '100'
  });
  const response = await driveFetch(accessToken, `${DRIVE_API}/files?${params}`);
  const data = (await response.json()) as { files?: DriveFile[] };
  return data.files ?? [];
}

/** Builds a multipart/related body: JSON metadata, then the file content. */
export function multipartBody(metadata: Record<string, unknown>, content: string, mimeType: string, boundary: string): string {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${mimeType}`,
    '',
    content,
    `--${boundary}--`,
    ''
  ].join('\r\n');
}

/** Saves a small text file (notes, lyrics, prompts, JSON reports) into the folder. */
export async function uploadDriveText(
  accessToken: string,
  folderId: string,
  file: { name: string; mimeType: string; content: string }
): Promise<DriveFile> {
  const boundary = `musaix-${crypto.randomUUID()}`;
  const body = multipartBody({ name: file.name, parents: [folderId], mimeType: file.mimeType }, file.content, file.mimeType, boundary);
  const response = await driveFetch(accessToken, `${DRIVE_UPLOAD}/files?uploadType=multipart&fields=${FILE_FIELDS}`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
  return (await response.json()) as DriveFile;
}

/**
 * Starts a resumable upload for a large file (audio, video, images) and returns
 * Google's session URL. The browser then PUTs the bytes there directly, so big
 * files never pass through a Vercel function. Origin must be the page's origin
 * for Google to allow the browser's request.
 */
export async function startDriveResumableUpload(
  accessToken: string,
  folderId: string,
  file: { name: string; mimeType: string; size: number },
  origin: string
): Promise<string> {
  const response = await driveFetch(accessToken, `${DRIVE_UPLOAD}/files?uploadType=resumable&fields=${FILE_FIELDS}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': file.mimeType,
      'X-Upload-Content-Length': String(file.size),
      Origin: origin
    },
    body: JSON.stringify({ name: file.name, parents: [folderId], mimeType: file.mimeType })
  });
  const location = response.headers.get('Location');
  if (!location) throw new DriveError('Google Drive did not return an upload address.');
  return location;
}
