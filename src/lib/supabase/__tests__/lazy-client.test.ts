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
