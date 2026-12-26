import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/health/route';

describe('GET /api/health', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reports ok with the short commit and is never cached', async () => {
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abcdef1234567890');
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ status: 'ok', commit: 'abcdef1' });
  });

  it('reports a null commit outside Vercel', async () => {
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', undefined);
    expect(await GET().json()).toEqual({ status: 'ok', commit: null });
  });
});
