// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDriveSession, removeDriveLink } from '@/lib/google/drive-store';
import type { SignedInUser } from '@/lib/google/session';
import { encryptToken } from '@/lib/google/token-crypto';

const key = randomBytes(32).toString('base64');
const config = { clientId: 'client', clientSecret: 'secret', redirectUri: 'https://sterlai.com/api/google/drive/callback', encryptionKey: key };
const USER = 'user-1';

type Row = { refresh_token_sealed: string; folder_id: string | null };

type FakeQuery = {
  select: () => FakeQuery;
  eq: (column: string, value: unknown) => FakeQuery;
  is: (column: string, value: unknown) => FakeQuery;
  maybeSingle: () => Promise<unknown>;
  then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise<unknown>;
};

/** Just enough of the Supabase query builder for the chains drive-store uses. */
function fakeSupabase(start: Row | null, hooks: { afterFirstRead?: (db: { row: Row | null }) => void; updateError?: boolean } = {}) {
  const db = { row: start, reads: 0, updates: 0 };
  function query(op: 'select' | 'update' | 'delete' | 'insert', payload?: Record<string, unknown>) {
    const filters: Array<[string, unknown]> = [];
    const run = () => {
      const matches = db.row !== null && filters.every(([column, value]) => (db.row as Record<string, unknown>)[column] === value || (column === 'user_id' && value === USER));
      if (op === 'select') {
        db.reads += 1;
        const data = db.row ? { ...db.row } : null;
        if (db.reads === 1) hooks.afterFirstRead?.(db);
        return { data, error: null };
      }
      if (op === 'update') {
        db.updates += 1;
        if (hooks.updateError) return { error: { message: 'nope' } };
        if (matches && db.row) db.row = { ...db.row, ...(payload as Partial<Row>) };
        return { error: null };
      }
      if (op === 'delete') {
        if (matches) db.row = null;
        return { error: null };
      }
      return { error: null };
    };
    const filter = (column: string, value: unknown): FakeQuery => {
      filters.push([column, value]);
      return builder;
    };
    const builder: FakeQuery = {
      select: () => builder,
      eq: filter,
      is: filter,
      maybeSingle: async () => run(),
      then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject)
    };
    return builder;
  }
  const supabase = {
    from: () => ({
      select: () => query('select'),
      update: (payload: Record<string, unknown>) => query('update', payload),
      delete: () => query('delete'),
      insert: (payload: Record<string, unknown>) => query('insert', payload)
    })
  };
  return { db, user: { id: USER, supabase } as unknown as SignedInUser };
}

function json(value: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(value), { status: 200, ...init });
}

describe('Drive link store', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const sealed = () => encryptToken('refresh', key, USER);

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('records a new folder on first use', async () => {
    const { db, user } = fakeSupabase({ refresh_token_sealed: sealed(), folder_id: null });
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'a' }))
      .mockResolvedValueOnce(json({ files: [] }))
      .mockResolvedValueOnce(json({ id: 'new1' }));
    await expect(openDriveSession(user, config)).resolves.toEqual({ accessToken: 'a', folderId: 'new1' });
    expect(db.row?.folder_id).toBe('new1');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('uses the folder another request recorded and trashes only the one it just created', async () => {
    const { db, user } = fakeSupabase({ refresh_token_sealed: sealed(), folder_id: null }, {
      afterFirstRead: store => {
        if (store.row) store.row = { ...store.row, folder_id: 'winner' };
      }
    });
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'a' }))
      .mockResolvedValueOnce(json({ files: [] }))
      .mockResolvedValueOnce(json({ id: 'loser' }))
      .mockResolvedValueOnce(json({ id: 'loser' }));
    await expect(openDriveSession(user, config)).resolves.toEqual({ accessToken: 'a', folderId: 'winner' });
    expect(db.row?.folder_id).toBe('winner');
    const [url, init] = fetchMock.mock.calls[3];
    expect(url).toContain('/files/loser');
    expect(init.method).toBe('PATCH');
  });

  it('never trashes a folder it found rather than created', async () => {
    const { user } = fakeSupabase({ refresh_token_sealed: sealed(), folder_id: null }, {
      afterFirstRead: store => {
        if (store.row) store.row = { ...store.row, folder_id: 'winner' };
      }
    });
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'a' }))
      .mockResolvedValueOnce(json({ files: [{ id: 'existing' }] }));
    await expect(openDriveSession(user, config)).resolves.toEqual({ accessToken: 'a', folderId: 'winner' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('replaces a deleted folder only over the id it read', async () => {
    const { db, user } = fakeSupabase({ refresh_token_sealed: sealed(), folder_id: 'old' }, {
      afterFirstRead: store => {
        if (store.row) store.row = { ...store.row, folder_id: 'other' };
      }
    });
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'a' }))
      .mockResolvedValueOnce(json({}, { status: 404 }))
      .mockResolvedValueOnce(json({ files: [] }))
      .mockResolvedValueOnce(json({ id: 'fresh' }))
      .mockResolvedValueOnce(json({ id: 'fresh' }));
    await expect(openDriveSession(user, config)).resolves.toEqual({ accessToken: 'a', folderId: 'other' });
    expect(db.row?.folder_id).toBe('other');
  });

  it('stops when the connection was replaced while the request ran', async () => {
    const replaced = encryptToken('newer', key, USER);
    const { db, user } = fakeSupabase({ refresh_token_sealed: sealed(), folder_id: null }, {
      afterFirstRead: store => {
        store.row = { refresh_token_sealed: replaced, folder_id: null };
      }
    });
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'a' }))
      .mockResolvedValueOnce(json({ files: [] }))
      .mockResolvedValueOnce(json({ id: 'new1' }));
    await expect(openDriveSession(user, config)).rejects.toMatchObject({ status: 409 });
    expect(db.row).toEqual({ refresh_token_sealed: replaced, folder_id: null });
  });

  it('refuses to go on when the folder id cannot be recorded', async () => {
    const { user } = fakeSupabase({ refresh_token_sealed: sealed(), folder_id: null }, { updateError: true });
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'a' }))
      .mockResolvedValueOnce(json({ files: [] }))
      .mockResolvedValueOnce(json({ id: 'new1' }));
    await expect(openDriveSession(user, config)).rejects.toThrow('record the Musaix Pro folder');
  });

  it('asks to reconnect when the stored token cannot be opened', async () => {
    const { user } = fakeSupabase({ refresh_token_sealed: encryptToken('refresh', key, 'someone-else'), folder_id: 'f' });
    await expect(openDriveSession(user, config)).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the link when it cannot be revoked, and deletes it once Google confirms', async () => {
    const kept = fakeSupabase({ refresh_token_sealed: sealed(), folder_id: 'f' });
    await expect(removeDriveLink(kept.user, null)).rejects.toThrow('cannot be revoked');
    expect(kept.db.row).not.toBeNull();

    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(removeDriveLink(kept.user, config)).rejects.toMatchObject({ status: 503 });
    expect(kept.db.row).not.toBeNull();

    fetchMock.mockResolvedValueOnce(new Response('', { status: 200 }));
    await expect(removeDriveLink(kept.user, config)).resolves.toBeUndefined();
    expect(kept.db.row).toBeNull();
  });

  it('does not delete a link connected while this disconnect was revoking the old one', async () => {
    const replaced = encryptToken('newer', key, USER);
    const race = fakeSupabase({ refresh_token_sealed: sealed(), folder_id: 'f' }, {
      afterFirstRead: store => {
        store.row = { refresh_token_sealed: replaced, folder_id: null };
      }
    });
    fetchMock.mockResolvedValueOnce(new Response('', { status: 200 }));
    await expect(removeDriveLink(race.user, config)).resolves.toBeUndefined();
    expect(race.db.row?.refresh_token_sealed).toBe(replaced);
  });
});
