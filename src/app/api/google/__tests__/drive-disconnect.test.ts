// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ signedInUser: vi.fn() }));
vi.mock('@/lib/google/session', () => session);

import { DELETE, GET } from '@/app/api/google/drive/route';

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://project.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'key');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('Drive status and disconnect routes', () => {
  it('requires sign-in to read the status', async () => {
    session.signedInUser.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
  });

  it('requires sign-in to disconnect', async () => {
    session.signedInUser.mockResolvedValue(null);
    expect((await DELETE()).status).toBe(401);
  });

  it('reports not connected when the user has no Drive link', async () => {
    const supabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) };
    session.signedInUser.mockResolvedValue({ id: 'user-1', supabase });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ connected: false });
  });

  it('disconnects when there is nothing to revoke', async () => {
    const supabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) };
    session.signedInUser.mockResolvedValue({ id: 'user-1', supabase });
    const response = await DELETE();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ connected: false });
  });
});
