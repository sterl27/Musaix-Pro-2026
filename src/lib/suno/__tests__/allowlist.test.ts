import { describe, expect, it } from 'vitest';
import {
  assertSunoApiUrl,
  assertSunoMediaUrl,
  parseHandle,
  parseSunoTrackUrl,
  safeImageUrl
} from '../allowlist';

describe('Suno allowlist', () => {
  it('defaults to musaixpro and accepts only the two studio handles', () => {
    expect(parseHandle(null)).toBe('musaixpro');
    expect(parseHandle('@s73rl')).toBe('s73rl');
    expect(parseHandle('MUSAIXPRO')).toBe('musaixpro');
    expect(parseHandle('someone-else')).toEqual({ error: 'Only the @musaixpro and @s73rl libraries can be loaded.' });
    expect(parseHandle('https://evil.example')).toEqual({ error: 'Only the @musaixpro and @s73rl libraries can be loaded.' });
  });

  it('accepts public Suno song and share links and rejects SSRF hosts', () => {
    expect(parseSunoTrackUrl('https://suno.com/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6')).toEqual({
      kind: 'song',
      id: 'f5cd1011-f927-43e3-89b8-271d5d91d3e6'
    });
    expect(parseSunoTrackUrl('https://www.suno.com/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6/')).toEqual({
      kind: 'song',
      id: 'f5cd1011-f927-43e3-89b8-271d5d91d3e6'
    });
    expect(parseSunoTrackUrl('https://suno.com/s/Ab12_cd')).toEqual({ kind: 'share', code: 'Ab12_cd' });

    for (const attack of [
      'https://evil.example/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6',
      'http://suno.com/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6',
      'https://127.0.0.1/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6',
      'https://suno.com.evil.example/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6',
      'https://suno.com/song/not-a-uuid',
      'https://user:pass@suno.com/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6',
      'https://suno.com:8443/song/f5cd1011-f927-43e3-89b8-271d5d91d3e6'
    ]) {
      expect(parseSunoTrackUrl(attack)).toEqual({ error: 'Paste a public https://suno.com/song or https://suno.com/s link.' });
    }
  });

  it('pins server fetches to the Suno API and media hosts', () => {
    expect(assertSunoApiUrl('https://studio-api.prod.suno.com/api/clip/f5cd1011-f927-43e3-89b8-271d5d91d3e6').hostname).toBe('studio-api.prod.suno.com');
    expect(() => assertSunoApiUrl('https://evil.example/api/clip/x')).toThrow(/not allowed/);
    expect(assertSunoMediaUrl('https://d2lwuy8qc234o3.cloudfront.net/1/clip/f5cd1011-f927-43e3-89b8-271d5d91d3e6.m4a').hostname).toBe('d2lwuy8qc234o3.cloudfront.net');
    expect(() => assertSunoMediaUrl('https://d2lwuy8qc234o3.cloudfront.net/secret')).toThrow(/not allowed/);
    expect(safeImageUrl('https://cdn2.suno.ai/image.jpeg')).toContain('cdn2.suno.ai');
    expect(safeImageUrl('https://evil.example/image.jpeg')).toBe('');
  });
});
