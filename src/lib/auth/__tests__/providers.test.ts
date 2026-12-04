import { afterEach, describe, expect, it, vi } from 'vitest';
import { linkErrorMessage } from '@/lib/auth/errors';
import { OAUTH_PROVIDERS, oauthProvider, providerEnabled } from '@/lib/auth/providers';

describe('social sign-in providers', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers GitHub, X and Google in that order and refuses anything else', () => {
    expect(OAUTH_PROVIDERS.map((p) => p.id)).toEqual(['github', 'x', 'google']);
    expect(oauthProvider('x')?.label).toBe('X');
    expect(oauthProvider('twitter')).toBeNull();
    expect(oauthProvider(null)).toBeNull();
    expect(oauthProvider('constructor')).toBeNull();
  });

  it('reads whether a provider is switched on, and treats unknown as unknown', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () => new Response(JSON.stringify({ external: { github: true, google: false } }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await providerEnabled('https://ref.supabase.co', 'key', 'github')).toBe(true);
    expect(await providerEnabled('https://ref.supabase.co', 'key', 'google')).toBe(false);
    expect(await providerEnabled('https://ref.supabase.co', 'key', 'x')).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith('https://ref.supabase.co/auth/v1/settings', expect.objectContaining({ headers: { apikey: 'key' } }));

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await providerEnabled('https://ref.supabase.co', 'key', 'github')).toBeNull();
  });

  it('explains a cancelled or refused provider sign-in', () => {
    expect(linkErrorMessage('oauth')).toMatch(/did not finish/);
  });
});
