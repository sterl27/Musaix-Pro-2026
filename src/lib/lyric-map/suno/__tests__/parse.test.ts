import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSunoPage } from '../parse';
import { isAllowedSunoPage, isSunoCdnUrl, parseSunoLink } from '../urls';

const FIXTURE = readFileSync(path.join(process.cwd(), 'src/lib/lyric-map/suno/__tests__/song-page.html'), 'utf8');
const SONG_ID = '11111111-1111-4111-8111-111111111111';
const PARENT_ID = '33333333-3333-4333-8333-333333333333';

describe('suno page parser', () => {
  it('reads the public clip, lyrics, and metatags from a saved flight fixture', () => {
    const parsed = parseSunoPage(FIXTURE);
    expect(parsed.kind).toBe('track');
    if (parsed.kind !== 'track') return;
    const { track } = parsed;
    expect(track.id).toBe(SONG_ID);
    expect(track.title).toBe('Paper Boats');
    expect(track.lyrics).toContain('[Verse]');
    expect(track.lyrics).toContain('(yeah)');
    expect(track.styles).toBe('quiet folk, paper lanterns');
    expect(track.negativeTags).toBeNull();
    expect(track.imageUrl).toBe(`https://cdn2.suno.ai/image_22222222-2222-4222-8222-222222222222.jpeg`);
    expect(track.imageLargeUrl).toBe(`https://cdn2.suno.ai/image_large_22222222-2222-4222-8222-222222222222.jpeg`);
    expect(track.videoUrl).toBe(`https://cdn1.suno.ai/${SONG_ID}.mp4`);
    expect(track.audioUrl).toBe('https://studio-api.prod.suno.com/api/forbidden');
    expect(track.modelVersion).toBe('v4');
    expect(track.modelName).toBe('chirp-v4');
    expect(track.durationSec).toBe(96.5);
    expect(track.createdAt).toBe('2024-06-01T00:00:00.000Z');
    expect(track.playCount).toBe(42);
    expect(track.likeCount).toBe(7);
    expect(track.commentCount).toBe(3);
    expect(track.artistName).toBe('Harbor Lane');
    expect(track.artistHandle).toBe('harbor');
    expect(track.personaName).toBe('Lantern Voice');
    expect(track.personaId).toBe('persona-9');
    expect(track.parentIds).toEqual([PARENT_ID]);
    expect(track.relationType).toBe('gen');
    expect(track.isRemix).toBe(false);
    expect(track.canRemix).toBe(true);
    expect(track.concatHistory.map((item) => item.id)).toEqual([PARENT_ID, '00000000-0000-0000-0000-000000000000']);
    expect(track.metatags.map((tag) => `${tag.type}:${tag.text}:${tag.lineIndex}`)).toEqual([
      'section:Verse:0',
      'section:Chorus:3',
      'performance:Whispered:4',
      'performance:bpm 140:5',
      'adlib:yeah:6',
    ]);
    expect(track.raw).toMatchObject({
      entity_type: 'song_schema',
      metadata: { booth_note: 'kept in raw' },
      media_urls: { audio: 'https://d2lwuy8qc234o3.cloudfront.net/1/clip/paper.m4a' },
    });
  });

  it('reads an inline prompt from __NEXT_DATA__ and drops a cover that is not on a Suno CDN', () => {
    const clip = {
      id: SONG_ID,
      title: 'Inline',
      entity_type: 'song_schema',
      is_public: true,
      image_url: 'https://d2lwuy8qc234o3.cloudfront.net/cover.jpg',
      image_large_url: 'https://cdn2.suno.ai/image_large_ok.jpeg',
      metadata: { prompt: '[Verse]\nhello there', tags: 'folk', duration: 10 },
    };
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { clip } } })}</script>`;
    const parsed = parseSunoPage(html);
    expect(parsed.kind).toBe('track');
    if (parsed.kind !== 'track') return;
    expect(parsed.track.lyrics).toBe('[Verse]\nhello there');
    expect(parsed.track.imageUrl).toBeNull();
    expect(parsed.track.imageLargeUrl).toBe('https://cdn2.suno.ai/image_large_ok.jpeg');
    expect(parsed.track.raw).toMatchObject({ image_url: 'https://d2lwuy8qc234o3.cloudfront.net/cover.jpg' });
  });

  it('reports a private clip, a missing clip, and an instrumental', () => {
    expect(parseSunoPage('<html><title>Suno</title></html>').kind).toBe('private');
    expect(parseSunoPage(page({ is_public: false, metadata: { prompt: 'secret words' } })).kind).toBe('private');
    expect(parseSunoPage(page({ metadata: { prompt: '   ' } })).kind).toBe('instrumental');
    expect(parseSunoPage('').kind).toBe('unreadable');
  });
});

describe('suno links', () => {
  it('accepts a song id and a share code, and refuses everything else', () => {
    expect(parseSunoLink(`https://www.suno.com/song/${SONG_ID}?sh=abc`)?.url.href).toBe(`https://suno.com/song/${SONG_ID}`);
    expect(parseSunoLink('suno.com/s/KOsjD3sC38V5UA23')?.url.href).toBe('https://suno.com/s/KOsjD3sC38V5UA23');
    expect(parseSunoLink('http://suno.com/song/' + SONG_ID)).toBeNull();
    expect(parseSunoLink('https://suno.com/playlist/abc')).toBeNull();
    expect(parseSunoLink('https://evil.example/song/' + SONG_ID)).toBeNull();
    expect(parseSunoLink('https://user:pass@suno.com/song/' + SONG_ID)).toBeNull();
    expect(parseSunoLink('https://suno.com:8443/song/' + SONG_ID)).toBeNull();
    expect(parseSunoLink(`https://suno.com/song/${SONG_ID}\nhttps://suno.com/s/abcd`)).toBeNull();
    const redirected = new URL(`https://suno.com/song/${SONG_ID}?sh=KOsjD3sC38V5UA23`);
    expect(isAllowedSunoPage(redirected)).toBe(true);
    expect(isAllowedSunoPage(new URL('https://evil.example/song/' + SONG_ID))).toBe(false);
    expect(isAllowedSunoPage(new URL(`https://suno.com/song/${SONG_ID}?token=1`))).toBe(false);
    expect(isSunoCdnUrl('https://cdn1.suno.ai/cover.webp')).toBe(true);
    expect(isSunoCdnUrl('https://studio-api.prod.suno.com/api/forbidden')).toBe(false);
    expect(isSunoCdnUrl('https://d2lwuy8qc234o3.cloudfront.net/a.jpg')).toBe(false);
  });
});

function page(clip: Record<string, unknown>) {
  const data = { id: SONG_ID, title: 'Hidden', entity_type: 'song_schema', is_public: true, ...clip };
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { clip: data } })}</script>`;
}
