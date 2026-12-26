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
    const { loadBrowserClient } = await import('../lazy-client');
    await expect(loadBrowserClient()).rejects.toThrow('Missing Supabase');
    await expect(loadBrowserClient()).resolves.toBe(client);
  });
});
