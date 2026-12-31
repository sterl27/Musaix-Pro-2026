// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ signedInUser: vi.fn() }));
const store = vi.hoisted(() => ({ removeDriveLink: vi.fn() }));
const adminFactory = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock('@/lib/google/session', () => session);
vi.mock('@/lib/google/drive-store', () => store);
vi.mock('@supabase/supabase-js', () => ({ createClient: adminFactory.createClient }));

import { POST } from '@/app/api/account/delete/route';

const signOut = vi.fn();
const user = { id: 'user-1', supabase: { auth: { signOut } } };

type Call = { table?: string; bucket?: string; op: string; column?: string; value?: unknown };
let calls: Call[];
let removed: Record<string, string[][]>;
let deleteUser: ReturnType<typeof vi.fn>;

function fakeAdmin() {
  calls = [];
  removed = {};
  deleteUser = vi.fn().mockResolvedValue({ error: null });
  return {
    auth: { admin: { deleteUser } },
    from(table: string) {
      return {
        select: () => ({
          eq: async (column: string, value: unknown) => {
            calls.push({ table, op: 'select', column, value });
            return { data: [{ id: 'intake-1' }], error: null };
          }
        }),
        delete: () => ({
          eq: async (column: string, value: unknown) => {
            calls.push({ table, op: 'delete', column, value });
            return { error: null };
          },
          in: async (column: string, value: unknown) => {
            calls.push({ table, op: 'delete-in', column, value });
            return { error: null };
          }
        })
      };
    },
    storage: {
      from(bucket: string) {
        return {
          list: async (prefix: string) => ({ data: prefix === 'user-1' ? [{ name: 'a.wav', id: 'obj-1' }] : [], error: null }),
          remove: async (paths: string[]) => {
            (removed[bucket] ??= []).push(paths);
            return { error: null };
          }
        };
      }
    }
  };
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(new Request('https://sterlai.com/api/account/delete', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://project.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role');
  session.signedInUser.mockResolvedValue(user);
  store.removeDriveLink.mockResolvedValue(undefined);
  signOut.mockReset().mockResolvedValue({ error: null });
  adminFactory.createClient.mockReset().mockImplementation(() => fakeAdmin());
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('POST /api/account/delete', () => {
  it('requires a signed-in user', async () => {
    session.signedInUser.mockResolvedValue(null);
    const response = await post({ confirm: 'DELETE' });
    expect(response.status).toBe(401);
    expect(store.removeDriveLink).not.toHaveBeenCalled();
    expect(adminFactory.createClient).not.toHaveBeenCalled();
  });

  it('requires typing DELETE', async () => {
    const response = await post({ confirm: 'delete' });
    expect(response.status).toBe(400);
    expect(store.removeDriveLink).not.toHaveBeenCalled();
  });

  it('refuses a request from another site', async () => {
    const response = await post({ confirm: 'DELETE' }, { origin: 'https://evil.example' });
    expect(response.status).toBe(403);
    expect(session.signedInUser).not.toHaveBeenCalled();
  });

  it('fails cleanly when the service-role key is missing', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    const response = await post({ confirm: 'DELETE' });
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/not set up/);
    expect(store.removeDriveLink).not.toHaveBeenCalled();
    expect(adminFactory.createClient).not.toHaveBeenCalled();
  });

  it('revokes Drive, deletes files and rows, deletes the auth user, and signs out', async () => {
    const response = await post({ confirm: 'DELETE' }, { origin: 'https://sterlai.com' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, redirect: '/?account=deleted' });
    expect(store.removeDriveLink).toHaveBeenCalledWith(user);
    expect(removed['musaix-audio']).toEqual([['user-1/a.wav']]);
    const deleted = calls.filter(c => c.op === 'delete');
    for (const table of ['musaix_tracks', 'musaix_audio_reports', 'musaix_lyric_reports', 'projects', 'references', 'prompts', 'exports', 'musaix_google_drive_links']) {
      expect(deleted).toContainEqual({ table, op: 'delete', column: 'user_id', value: 'user-1' });
    }
    expect(deleted).toContainEqual({ table: 'musaix_intake_module_one', op: 'delete', column: 'artist_id', value: 'user-1' });
    expect(calls).toContainEqual({ table: 'musaix_intake_paste_events', op: 'delete-in', column: 'intake_id', value: ['intake-1'] });
    expect(deleteUser).toHaveBeenCalledWith('user-1');
    expect(signOut).toHaveBeenCalled();
  });

  it('keeps the account when Drive cannot be revoked', async () => {
    store.removeDriveLink.mockRejectedValue(new Error('google down'));
    const response = await post({ confirm: 'DELETE' });
    expect(response.status).toBe(502);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });
});
