// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ signedInUser: vi.fn() }));
const store = vi.hoisted(() => ({
  DriveLinkExistsError: class DriveLinkExistsError extends Error {},
  saveDriveLink: vi.fn(),
  hasDriveLink: vi.fn(),
  openDriveSession: vi.fn(),
  driveLinkStatus: vi.fn(),
  removeDriveLink: vi.fn()
}));
vi.mock('@/lib/google/session', () => session);
vi.mock('@/lib/google/drive-store', () => store);

import { GET as connect } from '@/app/api/google/drive/connect/route';
import { GET as callback } from '@/app/api/google/drive/callback/route';
import { GET as listFiles, POST as saveFile } from '@/app/api/google/drive/files/route';
import { POST as startUpload } from '@/app/api/google/drive/uploads/route';
import { GET as status } from '@/app/api/google/drive/route';
import { sealStateCookie } from '@/lib/google/oauth-state';

const user = { id: 'user-1', supabase: {} };
const env = {
  GOOGLE_OAUTH_CLIENT_ID: 'client',
  GOOGLE_OAUTH_CLIENT_SECRET: 'secret',
  GOOGLE_TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  NEXT_PUBLIC_APP_URL: 'https://sterlai.com'
};

describe('Google Drive routes', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    session.signedInUser.mockResolvedValue(user);
    store.hasDriveLink.mockResolvedValue(false);
  });

  function cookieFor(state: string, userId = user.id) {
    return `musaix_google_oauth_state=${sealStateCookie(state, userId, env.GOOGLE_TOKEN_ENCRYPTION_KEY)}`;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('says Drive is not set up when the OAuth settings are missing', async () => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_ID', '');
    const response = await connect(new Request('https://sterlai.com/api/google/drive/connect'));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=unavailable');
  });

  it('sends a signed-out visitor to sign in', async () => {
    session.signedInUser.mockResolvedValue(null);
    const response = await connect(new Request('https://sterlai.com/api/google/drive/connect'));
    expect(response.headers.get('location')).toBe('https://sterlai.com/sign-in?next=/studio');
  });

  it('redirects to Google with a state that is also in a signed httpOnly cookie for this user', async () => {
    const response = await connect(new Request('https://sterlai.com/api/google/drive/connect'));
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.hostname).toBe('accounts.google.com');
    const state = location.searchParams.get('state') ?? '';
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`musaix_google_oauth_state=${encodeURIComponent(sealStateCookie(state, user.id, env.GOOGLE_TOKEN_ENCRYPTION_KEY))}`);
    expect(cookie.toLowerCase()).toContain('httponly');
  });

  it('starts the flow on the callback host when opened on another host', async () => {
    const response = await connect(new Request('https://musaix-preview.vercel.app/api/google/drive/connect'));
    expect(response.headers.get('location')).toBe('https://sterlai.com/api/google/drive/connect');
    expect(session.signedInUser).not.toHaveBeenCalled();
  });

  it('will not start a second connection over an existing one', async () => {
    store.hasDriveLink.mockResolvedValue(true);
    const response = await connect(new Request('https://sterlai.com/api/google/drive/connect'));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=already');
  });

  it('refuses a callback whose state does not match, before any token exchange', async () => {
    const response = await callback(new Request('https://sterlai.com/api/google/drive/callback?code=c&state=evil', {
      headers: { cookie: cookieFor('good') }
    }));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=error');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.saveDriveLink).not.toHaveBeenCalled();
  });

  it('refuses a callback when a different Musaix user is now signed in', async () => {
    const response = await callback(new Request('https://sterlai.com/api/google/drive/callback?code=c&state=good', {
      headers: { cookie: cookieFor('good', 'someone-else') }
    }));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=error');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses an unsigned state cookie', async () => {
    const response = await callback(new Request('https://sterlai.com/api/google/drive/callback?code=c&state=good', {
      headers: { cookie: `musaix_google_oauth_state=good.${user.id}.forged` }
    }));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=error');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not exchange the code when a link already exists', async () => {
    store.hasDriveLink.mockResolvedValue(true);
    const response = await callback(new Request('https://sterlai.com/api/google/drive/callback?code=c&state=good', {
      headers: { cookie: cookieFor('good') }
    }));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=error');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('saves the link after Google returns a code with the right state', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', scope: 'drive.file' })));
    const response = await callback(new Request('https://sterlai.com/api/google/drive/callback?code=c&state=good', {
      headers: { cookie: cookieFor('good') }
    }));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=connected');
    expect(store.saveDriveLink).toHaveBeenCalledWith(user, expect.objectContaining({ clientId: 'client' }), 'r', 'drive.file');
  });

  it('revokes the new grant when the link cannot be saved', async () => {
    store.saveDriveLink.mockRejectedValueOnce(new Error('insert failed'));
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', scope: 'drive.file' })))
      .mockResolvedValueOnce(new Response('', { status: 200 }));
    const response = await callback(new Request('https://sterlai.com/api/google/drive/callback?code=c&state=good', {
      headers: { cookie: cookieFor('good') }
    }));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=error');
    expect(fetchMock.mock.calls[1][0]).toBe('https://oauth2.googleapis.com/revoke');
    expect(new URLSearchParams(fetchMock.mock.calls[1][1].body).get('token')).toBe('r');
  });

  it('does not revoke when a concurrent callback saved the link first', async () => {
    store.saveDriveLink.mockRejectedValueOnce(new store.DriveLinkExistsError());
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', scope: 'drive.file' })));
    const response = await callback(new Request('https://sterlai.com/api/google/drive/callback?code=c&state=good', {
      headers: { cookie: cookieFor('good') }
    }));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=connected');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports a refusal at Google as denied', async () => {
    const response = await callback(new Request('https://sterlai.com/api/google/drive/callback?error=access_denied&state=good', {
      headers: { cookie: cookieFor('good') }
    }));
    expect(response.headers.get('location')).toBe('https://sterlai.com/studio?drive=denied');
  });

  it('requires sign-in for status, files and uploads', async () => {
    session.signedInUser.mockResolvedValue(null);
    expect((await status()).status).toBe(401);
    expect((await listFiles(new Request('https://sterlai.com/api/google/drive/files'))).status).toBe(401);
    expect((await saveFile(new Request('https://sterlai.com/api/google/drive/files', { method: 'POST', body: '{}' }))).status).toBe(401);
    expect((await startUpload(new Request('https://sterlai.com/api/google/drive/uploads', { method: 'POST', body: '{}' }))).status).toBe(401);
  });

  it('asks to connect Drive first, and checks input before touching Drive', async () => {
    store.openDriveSession.mockResolvedValue(null);
    expect((await listFiles(new Request('https://sterlai.com/api/google/drive/files'))).status).toBe(409);
    const bad = await saveFile(new Request('https://sterlai.com/api/google/drive/files', {
      method: 'POST',
      body: JSON.stringify({ name: 'a', mimeType: 'text/html', content: 'x' })
    }));
    expect(bad.status).toBe(400);
    expect(store.openDriveSession).toHaveBeenCalledTimes(1);
  });

  it('passes the page token through and returns the next one', async () => {
    store.openDriveSession.mockResolvedValue({ accessToken: 't', folderId: 'f' });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ files: [], nextPageToken: 'n3' })));
    const response = await listFiles(new Request('https://sterlai.com/api/google/drive/files?pageToken=n2'));
    expect(await response.json()).toEqual({ folderId: 'f', files: [], nextPageToken: 'n3' });
    expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('pageToken')).toBe('n2');
  });

  it('starts an upload for the page origin and returns the upload address', async () => {
    store.openDriveSession.mockResolvedValue({ accessToken: 't', folderId: 'f' });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200, headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=9' } }));
    const response = await startUpload(new Request('https://sterlai.com/api/google/drive/uploads', {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
      body: JSON.stringify({ name: 'take.wav', mimeType: 'audio/wav', size: 2048 })
    }));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ uploadUrl: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=9' });
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get('Origin')).toBe('https://sterlai.com');
  });
});
