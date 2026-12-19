import { describe, expect, it } from 'vitest';
import { keysCompatible, keywords, overlap, parseKey, rankLyricMatches, sharedLines, tempoDistance, tempoKeyNeighbors } from '../catalog';

describe('keys', () => {
  it('parses common spellings', () => {
    expect(parseKey('F minor')).toEqual({ pc: 5, minor: true });
    expect(parseKey('Bb major')).toEqual({ pc: 10, minor: false });
    expect(parseKey('F#m')?.minor).toBe(true);
    expect(parseKey('nonsense')).toBeNull();
  });
  it('treats relative major/minor as compatible', () => {
    expect(keysCompatible('F minor', 'G# major')).toBe(true);
    expect(keysCompatible('A minor', 'C major')).toBe(true);
    expect(keysCompatible('A minor', 'G major')).toBe(false);
  });
});

describe('tempo', () => {
  it('counts half and double time as close', () => {
    expect(tempoDistance(65, 131)).toBe(1);
    expect(tempoDistance(140, 140)).toBe(0);
  });
  it('ranks neighbors with a matching key first and skips the track itself', () => {
    const out = tempoKeyNeighbors({ id: 'a', tempo: 131, key: 'F minor' }, [
      { id: 'a', title: 'self', tempo_bpm: 131, estimated_key: 'F minor' },
      { id: 'b', title: 'close, other key', tempo_bpm: 130, estimated_key: 'D major' },
      { id: 'c', title: 'half time, relative key', tempo_bpm: 66, estimated_key: 'G# major' },
      { id: 'd', title: 'far', tempo_bpm: 100, estimated_key: 'F minor' },
    ]);
    expect(out.map((n) => n.id)).toEqual(['c', 'b']);
    expect(out[0].keyMatch).toBe(true);
  });
});

describe('lyrics', () => {
  const a = 'Cold case files on the table\nStreets too quiet when the city sleep\nI keep my circle tight';
  const b = 'Different words here\nStreets too quiet when the city sleep\nnothing else matters';
  it('finds shared lines and overlap', () => {
    expect(sharedLines(a, b)).toEqual(['Streets too quiet when the city sleep']);
    expect(overlap(a, b)).toBeGreaterThan(0.1);
    expect(keywords(a)).toContain('streets');
  });
  it('ranks matches and drops unrelated songs', () => {
    const ranked = rankLyricMatches(a, [
      { id: '1', title: 'Unrelated', lyrics: 'sunshine beach waves ocean breeze' },
      { id: '2', title: 'Streets', lyrics: b },
    ]);
    expect(ranked.map((m) => m.id)).toEqual(['2']);
  });
});
