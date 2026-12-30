import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/lyric-map/suno/route';

const FIXTURE = readFileSync(path.join(process.cwd(), 'src/lib/lyric-map/suno/__tests__/song-page.html'), 'utf8');
const SONG = 'https://suno.com/song/11111111-1111-4111-8111-111111111111';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('POST /api/lyric-map/suno', () => {
  it('imports one public song and does not send cookies or an authorization header', async () => {
    const fetchMock = vi.fn<(input: string, init: RequestInit) => Promise<Response>>(async () => new Response(FIXTURE, { status: 200, headers: { 'content-type': 'text/html' } }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await POST(request({ url: `https://www.suno.com/song/11111111-1111-4111-8111-111111111111` }));
    expect(response.status).toBe(200);
    const body = await response.json() as { track: { title: string; lyrics: string; sourceUrl: string } };
    expect(body.track.title).toBe('Paper Boats');
    expect(body.track.lyrics).toContain('[Verse]');
    expect(body.track.sourceUrl).toBe(SONG);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe(SONG);
    expect(init.redirect).toBe('manual');
    expect(init.method).toBe('GET');
    const headers = init.headers as Record<string, string>;
    expect(headers.cookie).toBeUndefined();
    expect(headers.authorization).toBeUndefined();
    expect(headers.accept).toContain('text/html');
  });

  it('follows a share link only while it stays on a suno song page', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/s/')) {
        return new Response(null, { status: 307, headers: { location: '/song/11111111-1111-4111-8111-111111111111?sh=KOsjD3sC38V5UA23' } });
      }
      return new Response(FIXTURE, { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const response = await POST(request({ url: 'https://suno.com/s/KOsjD3sC38V5UA23' }));
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${SONG}?sh=KOsjD3sC38V5UA23`);
  });

  it('refuses a redirect that leaves suno.com', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/steal' } })));
    const response = await POST(request({ url: SONG }));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'The song page redirected away from suno.com.' });
  });

  it('returns one error for a private page, an instrumental, and a timeout', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html></html>', { status: 404 })));
    expect(await (await POST(request({ url: SONG }))).json()).toEqual({ error: 'private or not found' });

    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html></html>', { status: 200 })));
    expect(await (await POST(request({ url: SONG }))).json()).toEqual({ error: 'private or not found' });

    const instrumental = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: { clip: { id: '11111111-1111-4111-8111-111111111111', title: 'Quiet', entity_type: 'song_schema', is_public: true, metadata: { prompt: '   ' } } },
    })}</script>`;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(instrumental, { status: 200 })));
    expect(await (await POST(request({ url: SONG }))).json()).toEqual({ error: 'no lyrics (instrumental)' });

    const timeout = new Error('timed out');
    timeout.name = 'TimeoutError';
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(timeout)));
    const timed = await POST(request({ url: SONG }));
    expect(timed.status).toBe(422);
    expect(await timed.json()).toEqual({ error: 'The song page timed out.' });
  });

  it('accepts exactly one link', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const cases = [
      { url: 'https://evil.example/song' },
      { urls: [SONG] },
      { url: `${SONG}\n${SONG}` },
      { url: 'https://suno.com/playlist/abc' },
    ];
    for (const body of cases) {
      const response = await POST(request(body));
      expect(response.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    const huge = await POST(new Request('https://sterlai.com/api/lyric-map/suno', { method: 'POST', body: JSON.stringify({ url: SONG.padEnd(2001, 'x') }) }));
    expect(huge.status).toBe(400);
    expect((await GET()).status).toBe(405);
  });
});

function request(body: unknown) {
  return new Request('https://sterlai.com/api/lyric-map/suno', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
