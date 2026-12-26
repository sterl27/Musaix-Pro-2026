export type OAuthProviderId = 'github' | 'x' | 'google';

export const OAUTH_PROVIDERS: ReadonlyArray<{ id: OAuthProviderId; label: string }> = [
  { id: 'github', label: 'GitHub' },
  { id: 'x', label: 'X' },
  { id: 'google', label: 'Google' }
];

export function oauthProvider(value: unknown): { id: OAuthProviderId; label: string } | null {
  return OAUTH_PROVIDERS.find((provider) => provider.id === value) ?? null;
}

/**
 * Reads Supabase's public auth settings. True or false when Supabase says so,
 * null when the answer is unknown (network trouble, no answer within 4 seconds, an older
 * settings shape), so the caller can still try the sign-in rather than block it.
 */
export async function providerEnabled(url: string, key: string, id: OAuthProviderId): Promise<boolean | null> {
  try {
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (!response.ok) return null;
    const settings = (await response.json()) as { external?: Record<string, unknown> };
    const value = settings.external?.[id];
    return typeof value === 'boolean' ? value : null;
  } catch {
    return null;
  }
}
