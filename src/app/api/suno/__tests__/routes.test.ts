import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getLibrary } from '@/app/api/suno/library/route';
import { GET as getTrack, POST as postTrack } from '@/app/api/suno/track/route';
import { GET as getStream } from '@/app/api/suno/stream/route';
import { resetLibraryCache } from '@/lib/suno/client';

const clip = {
  id: 'f5cd1011-f927-43e3-89b8-271d5d91d3e6',
  title: 'Night Drive',
  handle: 's73rl',
  image_url: 'https://cdn2.suno.ai/image.jpeg',
  image_large_url: 'https://cdn2.suno.ai/image-large.jpeg',
  play_count: 9,
  upvote_count: 2,
  created_at: '2025-11-17T15:22:19.533Z',
  display_tags: 'grime',
  is_public: true,
  status: 'complete',
  metadata: { duration: 120 },
  media_urls: [{
    url: 'https://d2lwuy8qc234o3.cloudfront.net/1/clip/f5cd1011-f927-43e3-89b8-271d5d91d3e6.m4a',
    content_type: 'm4a-opus',
    delivery: 'progressive',
    encoding: '1.0.0'
  }]
};

describe('Suno API routes', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    resetLibraryCache();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects handles outside the allowlist before fetching Suno', async () => {
    const response = await getLibrary(new Request('https://sterlai.com/api/suno/library?handle=evil'));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ tracks: [], error: 'Only the @musaixpro and @s73rl libraries can be loaded.' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns a normalized library for an allowlisted handle', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      display_name: 'S73RL',
      avatar_image_url: 'https://cdn1.suno.ai/avatar.webp',
      num_total_clips: 1,
      current_page: 1,
      clips: [clip]
    }));
    const response = await getLibrary(new Request('https://sterlai.com/api/suno/library?handle=s73rl'));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.account.handle).toBe('s73rl');
    expect(payload.tracks[0]).toMatchObject({ id: clip.id, title: 'Night Drive', audioUrl: `/api/suno/stream?id=${clip.id}` });
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/profiles/s73rl');
    expect(response.headers.get('Cache-Control')).toBe('public, s-maxage=120, stale-while-revalidate=600');
  });

  it('returns a clean empty state when a profile has no public clips', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      display_name: 'musaixpro',
      num_total_clips: 0,
      current_page: 1,
      clips: []
    }));
    const response = await getLibrary(new Request('https://sterlai.com/api/suno/library?handle=musaixpro'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ tracks: [], error: 'No public clips on @musaixpro yet.' });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('rejects pasted URLs that are not public Suno song links', async () => {
    const response = await getTrack(new Request('https://sterlai.com/api/suno/track?url=https://evil.example/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6'));
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();

    const posted = await postTrack(new Request('https://sterlai.com/api/suno/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://127.0.0.1/latest/meta-data' })
    }));
    expect(posted.status).toBe(400);
  });

  it('loads a pasted public song URL', async () => {
    fetchMock.mockResolvedValue(jsonResponse(clip));
    const response = await postTrack(new Request('https://sterlai.com/api/suno/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://suno.com/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6' })
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ track: { id: clip.id, title: 'Night Drive' }, error: null });
  });

  it('rejects an invalid stream id without fetching', async () => {
    const response = await getStream(new Request('https://sterlai.com/api/suno/stream?id=../etc/passwd'));
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });
}
