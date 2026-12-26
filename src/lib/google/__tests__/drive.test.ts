// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDriveAuthUrl,
  DRIVE_SCOPE,
  DriveError,
  ensureDriveFolder,
  exchangeDriveCode,
  listDriveFiles,
  multipartBody,
  refreshDriveAccessToken,
  revokeDriveToken,
  startDriveResumableUpload,
  uploadDriveText
} from '@/lib/google/drive';
import { parseTextFile, parseUpload } from '@/lib/google/drive-input';
import { driveOAuthConfig, driveRedirectUri } from '@/lib/google/env';
import { openStateCookie, readCookie, sealStateCookie, statesMatch } from '@/lib/google/oauth-state';
import { decryptToken, encryptToken } from '@/lib/google/token-crypto';

const key = randomBytes(32).toString('base64');
const config = { clientId: 'client', clientSecret: 'secret', redirectUri: 'https://sterlai.com/api/google/drive/callback', encryptionKey: key };

function json(value: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(value), { status: 200, ...init });
}

describe('Drive settings', () => {
  it('needs the client, secret, key and a redirect address', () => {
    expect(driveOAuthConfig({})).toBeNull();
    const env = { GOOGLE_OAUTH_CLIENT_ID: 'c', GOOGLE_OAUTH_CLIENT_SECRET: 's', GOOGLE_TOKEN_ENCRYPTION_KEY: key, NEXT_PUBLIC_APP_URL: 'https://sterlai.com' };
    expect(driveOAuthConfig(env)?.redirectUri).toBe('https://sterlai.com/api/google/drive/callback');
    expect(driveRedirectUri({ ...env, GOOGLE_OAUTH_REDIRECT_URI: 'http://localhost:3000/cb' })).toBe('http://localhost:3000/cb');
    expect(driveRedirectUri({ NEXT_PUBLIC_APP_URL: 'not a url' })).toBeNull();
    expect(driveOAuthConfig({ ...env, GOOGLE_TOKEN_ENCRYPTION_KEY: Buffer.from('too short').toString('base64') })).toBeNull();
  });
});

describe('Drive OAuth', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks only for drive.file, offline, with consent and state', () => {
    const url = new URL(buildDriveAuthUrl(config, 'abc'));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('scope')).toBe(DRIVE_SCOPE);
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('state')).toBe('abc');
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
    expect(url.searchParams.has('include_granted_scopes')).toBe(false);
  });

  it('exchanges a code and insists on a refresh token', async () => {
    fetchMock.mockResolvedValueOnce(json({ access_token: 'a', refresh_token: 'r', scope: DRIVE_SCOPE }));
    await expect(exchangeDriveCode(config, 'code')).resolves.toEqual({ accessToken: 'a', refreshToken: 'r', scope: DRIVE_SCOPE });
    const body = new URLSearchParams(fetchMock.mock.calls[0][1].body);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('code');

    fetchMock.mockResolvedValueOnce(json({ access_token: 'a' }));
    await expect(exchangeDriveCode(config, 'code')).rejects.toThrow('refresh token');
  });

  it('treats a refused refresh as lapsed access', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'invalid_grant' }, { status: 400 }));
    await expect(refreshDriveAccessToken(config, 'r')).rejects.toMatchObject({ status: 401 });
  });

  it('counts an unknown token as revoked and throws when Google cannot confirm', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 200 }));
    await expect(revokeDriveToken('r')).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(new Response('', { status: 400 }));
    await expect(revokeDriveToken('r')).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(revokeDriveToken('r')).rejects.toMatchObject({ status: 503 });
  });
});

describe('Drive files', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reuses the known folder, else finds or creates one', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 'f1', trashed: false }));
    await expect(ensureDriveFolder('t', 'Musaix Pro', 'f1')).resolves.toEqual({ id: 'f1', created: false });

    fetchMock
      .mockResolvedValueOnce(json({}, { status: 404 }))
      .mockResolvedValueOnce(json({ files: [] }))
      .mockResolvedValueOnce(json({ id: 'f2' }));
    await expect(ensureDriveFolder('t', "Sterl's Musaix", 'gone')).resolves.toEqual({ id: 'f2', created: true });
    const search = new URL(fetchMock.mock.calls[2][0]);
    expect(search.searchParams.get('q')).toContain("name = 'Sterl\\'s Musaix'");
    expect(fetchMock.mock.calls[3][1].method).toBe('POST');
    expect(new Headers(fetchMock.mock.calls[3][1].headers).get('Authorization')).toBe('Bearer t');
  });

  it('follows folder search pages before creating a folder', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ files: [], nextPageToken: 'p2' }))
      .mockResolvedValueOnce(json({ files: [{ id: 'f3' }] }));
    await expect(ensureDriveFolder('t', 'Musaix Pro')).resolves.toEqual({ id: 'f3', created: false });
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('pageToken')).toBe('p2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('lists a page of files and passes the next page token through', async () => {
    fetchMock.mockResolvedValueOnce(json({ files: [{ id: 'a', name: 'a', mimeType: 'text/plain' }], nextPageToken: 'n2' }));
    await expect(listDriveFiles('t', 'folder')).resolves.toEqual({ files: [{ id: 'a', name: 'a', mimeType: 'text/plain' }], nextPageToken: 'n2' });
    expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('fields')).toContain('nextPageToken');

    fetchMock.mockResolvedValueOnce(json({ files: [] }));
    await expect(listDriveFiles('t', 'folder', 'n2')).resolves.toEqual({ files: [], nextPageToken: null });
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('pageToken')).toBe('n2');
  });

  it('builds a multipart body and saves text into the folder', async () => {
    const body = multipartBody({ name: 'a.md' }, '# hi', 'text/markdown', 'B');
    expect(body).toBe('--B\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"a.md"}\r\n--B\r\nContent-Type: text/markdown\r\n\r\n# hi\r\n--B--\r\n');

    fetchMock.mockResolvedValueOnce(json({ id: 'x', name: 'a.md', mimeType: 'text/markdown' }));
    await expect(uploadDriveText('t', 'folder', { name: 'a.md', mimeType: 'text/markdown', content: '# hi' })).resolves.toMatchObject({ id: 'x' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('uploadType=multipart');
    expect(init.body).toContain('"parents":["folder"]');
  });

  it('starts a resumable upload for the page origin', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200, headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=1' } }));
    const url = await startDriveResumableUpload('t', 'folder', { name: 'take.wav', mimeType: 'audio/wav', size: 1000 }, 'https://sterlai.com');
    expect(url).toContain('upload_id=1');
    const headers = new Headers(fetchMock.mock.calls[0][1].headers);
    expect(headers.get('X-Upload-Content-Type')).toBe('audio/wav');
    expect(headers.get('X-Upload-Content-Length')).toBe('1000');
    expect(headers.get('Origin')).toBe('https://sterlai.com');

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    await expect(startDriveResumableUpload('t', 'folder', { name: 'a', mimeType: 'audio/wav', size: 1 }, 'https://sterlai.com')).rejects.toBeInstanceOf(DriveError);
  });
});

describe('Drive input checks', () => {
  it('accepts small text files and refuses the rest', () => {
    expect(parseTextFile({ name: ' notes.md ', mimeType: 'text/markdown', content: 'x' })).toEqual({ name: 'notes.md', mimeType: 'text/markdown', content: 'x' });
    expect(parseTextFile({ name: 'a', mimeType: 'text/html', content: 'x' })).toHaveProperty('error');
    expect(parseTextFile({ name: '', mimeType: 'text/plain', content: 'x' })).toHaveProperty('error');
    expect(parseTextFile({ name: 'a', mimeType: 'text/plain', content: 'x'.repeat(1_000_001) })).toHaveProperty('error');
  });

  it('accepts media uploads up to 2 GB', () => {
    expect(parseUpload({ name: 'take.wav', mimeType: 'audio/wav', size: 10 })).toEqual({ name: 'take.wav', mimeType: 'audio/wav', size: 10 });
    expect(parseUpload({ name: 'a.exe', mimeType: 'application/octet-stream', size: 10 })).toHaveProperty('error');
    expect(parseUpload({ name: 'a.wav', mimeType: 'audio/wav', size: 3 * 1024 ** 3 })).toHaveProperty('error');
    expect(parseUpload({ name: 'a.wav', mimeType: 'audio/wav', size: 1.5 })).toHaveProperty('error');
  });
});

describe('token sealing and OAuth state', () => {
  it('round-trips for its owner and refuses a wrong key, another owner or tampering', () => {
    const sealed = encryptToken('refresh-token', key, 'user-a');
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(sealed).not.toContain('refresh-token');
    expect(decryptToken(sealed, key, 'user-a')).toBe('refresh-token');
    expect(() => decryptToken(sealed, key, 'user-b')).toThrow();
    expect(() => decryptToken(sealed, randomBytes(32).toString('base64'), 'user-a')).toThrow();
    const parts = sealed.split('.');
    const tampered = [...parts];
    tampered[3] = Buffer.from('other').toString('base64url');
    expect(() => decryptToken(tampered.join('.'), key, 'user-a')).toThrow();
    const truncated = [...parts];
    truncated[2] = Buffer.from(parts[2], 'base64url').subarray(0, 4).toString('base64url');
    expect(() => decryptToken(truncated.join('.'), key, 'user-a')).toThrow('unknown format');
    expect(() => encryptToken('x', Buffer.from('short').toString('base64'), 'user-a')).toThrow('32 bytes');
  });

  it('signs the state cookie with the user who started connecting', () => {
    const sealed = sealStateCookie('nonce', 'user-a', key);
    expect(openStateCookie(sealed, key)).toEqual({ state: 'nonce', userId: 'user-a' });
    const [state, , signature] = sealed.split('.');
    expect(openStateCookie(`${state}.user-b.${signature}`, key)).toBeNull();
    expect(openStateCookie(sealed, randomBytes(32).toString('base64'))).toBeNull();
    expect(openStateCookie('nonce', key)).toBeNull();
    expect(openStateCookie(null, key)).toBeNull();
  });

  it('reads the state cookie and compares states', () => {
    expect(readCookie('a=1; musaix_google_oauth_state=xyz; b=2', 'musaix_google_oauth_state')).toBe('xyz');
    expect(readCookie(null, 'x')).toBeNull();
    expect(statesMatch('abc', 'abc')).toBe(true);
    expect(statesMatch('abc', 'abd')).toBe(false);
    expect(statesMatch(null, 'abc')).toBe(false);
    expect(statesMatch('abc', 'abcd')).toBe(false);
  });
});
