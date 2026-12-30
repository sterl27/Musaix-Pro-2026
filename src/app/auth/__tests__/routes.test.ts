// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth }) }));

import { GET as callback } from '@/app/auth/callback/route';
import { GET as confirm } from '@/app/auth/confirm/route';

const location = (response: Response) => response.headers.get('location');

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://project.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'key');
  auth.exchangeCodeForSession.mockReset().mockResolvedValue({ error: null });
  auth.verifyOtp.mockReset().mockResolvedValue({ error: null });
});

afterEach(() => vi.unstubAllEnvs());

describe('/auth/callback', () => {
  it('exchanges the code and lands on the safe next path', async () => {
    const response = await callback(new Request('https://sterlai.com/auth/callback?code=abc&next=/canvas'));
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('abc');
    expect(location(response)).toBe('https://sterlai.com/canvas');
  });

  it('refuses an off-site next and falls back to the brief', async () => {
    for (const next of ['https://evil.example/', '//evil.example', '/\\evil.example', '/\t/evil.example']) {
      const response = await callback(new Request('https://sterlai.com/auth/callback?code=abc&next=' + encodeURIComponent(next)));
      expect(location(response)).toBe('https://sterlai.com/brief');
    }
  });

  it('builds redirects from the forwarded host, limited to known hosts', async () => {
    const preview = await callback(new Request('https://internal/auth/callback?code=abc', { headers: { 'x-forwarded-host': 'musaix-git-branch.vercel.app', 'x-forwarded-proto': 'https' } }));
    expect(location(preview)).toBe('https://musaix-git-branch.vercel.app/brief');
    const spoofed = await callback(new Request('https://sterlai.com/auth/callback?code=abc', { headers: { 'x-forwarded-host': 'evil.example' } }));
    expect(location(spoofed)).toBe('https://sterlai.com/brief');
  });

  it('sends a cancelled provider sign-in back with the oauth error and keeps next', async () => {
    const response = await callback(new Request('https://sterlai.com/auth/callback?error=access_denied&next=/canvas'));
    expect(location(response)).toBe('https://sterlai.com/sign-in?error=oauth&next=%2Fcanvas');
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('sends a missing or rejected code back with the link error', async () => {
    expect(location(await callback(new Request('https://sterlai.com/auth/callback')))).toBe('https://sterlai.com/sign-in?error=link&next=%2Fbrief');
    auth.exchangeCodeForSession.mockResolvedValue({ error: { message: 'bad code' } });
    expect(location(await callback(new Request('https://sterlai.com/auth/callback?code=used')))).toBe('https://sterlai.com/sign-in?error=link&next=%2Fbrief');
  });
});

describe('/auth/confirm', () => {
  it('verifies the token hash and lands on next', async () => {
    const response = await confirm(new Request('https://sterlai.com/auth/confirm?token_hash=h&type=signup&next=/canvas'));
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: 'signup', token_hash: 'h' });
    expect(location(response)).toBe('https://sterlai.com/canvas');
  });

  it('sends recovery links to choose a new password by default', async () => {
    const response = await confirm(new Request('https://sterlai.com/auth/confirm?token_hash=h&type=recovery'));
    expect(location(response)).toBe('https://sterlai.com/reset-password');
  });

  it('rejects unknown types and failed verification', async () => {
    expect(location(await confirm(new Request('https://sterlai.com/auth/confirm?token_hash=h&type=other')))).toBe('https://sterlai.com/sign-in?error=confirm&next=%2Fbrief');
    auth.verifyOtp.mockResolvedValue({ error: { message: 'expired' } });
    expect(location(await confirm(new Request('https://sterlai.com/auth/confirm?token_hash=h&type=recovery')))).toBe('https://sterlai.com/sign-in?error=confirm&next=%2Freset-password');
  });

  it('does not redirect to an unknown host', async () => {
    const response = await confirm(new Request('https://sterlai.com/auth/confirm?token_hash=h&type=email', { headers: { host: 'evil.example' } }));
    expect(location(response)).toBe('https://sterlai.com/brief');
  });
});
