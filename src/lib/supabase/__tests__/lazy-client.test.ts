import { beforeEach, describe, expect, it, vi } from 'vitest';

const createClient = vi.fn();
vi.mock('../client', () => ({ createClient: () => createClient() }));

describe('loadBrowserClient', () => {
  beforeEach(() => {
    vi.resetModules();
    createClient.mockReset();
  });
  it('creates the client once and shares it', async () => {
    const client = { auth: {} };
    createClient.mockReturnValue(client);
    const { loadBrowserClient } = await import('../lazy-client');
    const [a, b] = await Promise.all([loadBrowserClient(), loadBrowserClient()]);
    expect(a).toBe(client);
    expect(b).toBe(client);
    expect(createClient).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failure, such as missing env', async () => {
    createClient.mockImplementationOnce(() => { throw new Error('Missing Supabase public environment variables.'); });
    const client = { auth: {} };
    createClient.mockReturnValueOnce(client);
    const { loadBrowserClient, ClientLoadError } = await import('../lazy-client');
    const failure = await loadBrowserClient().catch((error: unknown) => error);
    expect(failure).not.toBeInstanceOf(ClientLoadError);
    await expect(loadBrowserClient()).resolves.toBe(client);
  });
});

describe('whenBrowserClient', () => {
  beforeEach(() => {
    vi.resetModules();
    createClient.mockReset();
  });

  it('never attaches after cleanup', async () => {
    createClient.mockReturnValue({ auth: {} });
    const { whenBrowserClient, loadBrowserClient } = await import('../lazy-client');
    const attach = vi.fn();
    whenBrowserClient(attach)();
    await loadBrowserClient();
    await Promise.resolve();
    expect(attach).not.toHaveBeenCalled();
  });

  it('attaches once another caller loads the client after a download failure, and detaches on cleanup', async () => {
    const { whenBrowserClient, ClientLoadError, loadBrowserClient } = await import('../lazy-client');
    const client = { auth: {} };
    const detach = vi.fn();
    const attach = vi.fn(() => detach);
    const unavailable = vi.fn();
    // Simulate the first download failing by making the first client creation throw a load error.
    createClient.mockImplementationOnce(() => { throw new ClientLoadError(new Error('ChunkLoadError')); });
    createClient.mockReturnValue(client);
    const stop = whenBrowserClient(attach, unavailable);
    await vi.waitFor(() => expect(unavailable).toHaveBeenCalledTimes(1));
    expect(attach).not.toHaveBeenCalled();
    await loadBrowserClient();
    await vi.waitFor(() => expect(attach).toHaveBeenCalledWith(client));
    stop();
    expect(detach).toHaveBeenCalledTimes(1);
  });
});

describe('loadClientModule download failures', () => {
  beforeEach(() => {
    vi.resetModules();
    createClient.mockReset();
  });

  it('retries a failed download after 800 ms and 2400 ms, then reports ClientLoadError, and a later call tries again', async () => {
    vi.useFakeTimers();
    try {
      let failures = 3;
      vi.doMock('../client', () => {
        if (failures > 0) {
          failures -= 1;
          throw new Error('ChunkLoadError');
        }
        return { createClient: () => createClient() };
      });
      const { loadClientModule, ClientLoadError } = await import('../lazy-client');
      const first = loadClientModule().catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(799);
      expect(failures).toBe(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(failures).toBe(1);
      await vi.advanceTimersByTimeAsync(2400);
      expect(await first).toBeInstanceOf(ClientLoadError);
      // The failure is not cached: the next call downloads again and succeeds.
      vi.resetModules();
      await expect(loadClientModule()).resolves.toHaveProperty('createClient');
    } finally {
      vi.doUnmock('../client');
      vi.useRealTimers();
    }
  });
});

describe('retryWhenClientRecovers', () => {
  beforeEach(() => vi.resetModules());

  it('runs again when the browser comes back online, once, and not after cleanup', async () => {
    const { retryWhenClientRecovers } = await import('../lazy-client');
    const run = vi.fn();
    retryWhenClientRecovers(run);
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('online'));
    expect(run).toHaveBeenCalledTimes(1);
    const other = vi.fn();
    retryWhenClientRecovers(other)();
    window.dispatchEvent(new Event('online'));
    expect(other).not.toHaveBeenCalled();
  });

  it('runs again after a short wait when the browser already reports being online', async () => {
    vi.useFakeTimers();
    try {
      const { retryWhenClientRecovers } = await import('../lazy-client');
      const run = vi.fn();
      retryWhenClientRecovers(run);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(run).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
