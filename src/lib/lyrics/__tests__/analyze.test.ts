import { describe, expect, it } from 'vitest';
import { analyzeLyrics, countSyllables, rhymeKey, sectionHeader, tokenize, validBpm } from '../analyze';

const SONG = `[Verse 1]
Cold case on the streets at night
I keep my circle tight, I keep my vision bright
Money on my mind, never fall behind
Grind every day till I shine

[Hook]
No L, no L
No L, no L
I never take a loss, no L

Verse 2:
Blood of kings in my veins
Walking through the rain`;

describe('sectionHeader', () => {
  it('reads bracketed, parenthesized and plain headers', () => {
    expect(sectionHeader('[Verse 1]')).toBe('Verse 1');
    expect(sectionHeader('{Bridge}')).toBe('Bridge');
    expect(sectionHeader('(Hook x2)')).toBe('Hook x2');
    expect(sectionHeader('Chorus:')).toBe('Chorus');
    expect(sectionHeader('verse 2')).toBe('Verse 2');
    expect(sectionHeader('Verse 2 (s73rl):')).toBe('Verse 2 (s73rl)');
  });
  it('leaves lyric lines and ad-libs alone', () => {
    expect(sectionHeader('(yeah, yeah)')).toBeNull();
    expect(sectionHeader('Hook is so cold')).toBeNull();
    expect(sectionHeader('Break it down')).toBeNull();
    expect(sectionHeader('Drop')).toBeNull();
  });
});

describe('word helpers', () => {
  it('tokenizes with curly apostrophes and dropped g', () => {
    expect(tokenize('Goin’ to the TOP, y’all!')).toEqual(['goin', 'to', 'the', 'top', "y'all"]);
  });
  it('estimates syllables', () => {
    expect(countSyllables('time')).toBe(1);
    expect(countSyllables('money')).toBe(2);
    expect(countSyllables('going')).toBe(2);
    expect(countSyllables('beautiful')).toBe(3);
    expect(countSyllables('station')).toBe(2);
    expect(countSyllables('radio')).toBe(3);
    expect(countSyllables('little')).toBe(2);
    expect(countSyllables('44')).toBe(2);
  });
  it('matches rhymes by end sound', () => {
    expect(rhymeKey('night')).toBe(rhymeKey('bite'));
    expect(rhymeKey('time')).toBe(rhymeKey('rhyme'));
    expect(rhymeKey('time')).not.toBe(rhymeKey('him'));
    expect(rhymeKey('case')).toBe(rhymeKey('place'));
    expect(rhymeKey('veins')).toBe(rhymeKey('rain'));
    expect(rhymeKey('flow')).toBe(rhymeKey('go'));
    expect(rhymeKey('going')).toBe(rhymeKey("showin'"));
    expect(rhymeKey('better')).toBe(rhymeKey('letter'));
    expect(rhymeKey('better')).not.toBe(rhymeKey('father'));
    expect(rhymeKey('now')).not.toBe(rhymeKey('show'));
    expect(rhymeKey('city')).toBe(rhymeKey('me'));
  });
  it('accepts only a usable tempo', () => {
    expect(validBpm(92)).toBe(92);
    expect(validBpm(10)).toBeNull();
    expect(validBpm(Number.NaN)).toBeNull();
    expect(validBpm(null)).toBeNull();
  });
});

describe('analyzeLyrics', () => {
  it('returns empty results for empty text', () => {
    const result = analyzeLyrics('   \n\n');
    expect(result.lines).toHaveLength(0);
    expect(result.sections).toHaveLength(0);
    expect(result.stats.words).toBe(0);
    expect(result.flow).toBeNull();
  });

  it('splits sections and builds a rhyme scheme for each', () => {
    const result = analyzeLyrics(SONG);
    expect(result.sections.map((section) => section.label)).toEqual(['Verse 1', 'Hook', 'Verse 2']);
    expect(result.sections.map((section) => section.scheme)).toEqual(['AAXX', 'AAA', 'AA']);
    expect(result.stats.lines).toBe(9);
    expect(result.stats.sections).toBe(3);
    expect(result.stats.rhymeDensity).toBeCloseTo(7 / 9, 2);
  });

  it('labels unheaded blocks as parts', () => {
    const result = analyzeLyrics('one line here\nanother line there\n\nthird line now');
    expect(result.sections.map((section) => section.label)).toEqual(['Part 1', 'Part 2']);
  });

  it('finds internal rhymes, repeated lines and top words', () => {
    const result = analyzeLyrics(SONG);
    expect(result.lines[1].internalRhymes).toBe(1);
    expect(result.repeatedLines).toEqual([{ text: 'No L, no L', count: 2 }]);
    expect(result.topWords.map((word) => word.word)).toContain('keep');
    expect(result.topWords.map((word) => word.word)).not.toContain('the');
  });

  it('adds flow density only when a tempo is given', () => {
    expect(analyzeLyrics(SONG).flow).toBeNull();
    expect(analyzeLyrics(SONG).lines[0].syllablesPerBeat).toBeNull();
    const flow = analyzeLyrics(SONG, { bpm: 92 }).flow!;
    expect(flow.bpm).toBe(92);
    expect(flow.beatsPerLine).toBe(4);
    expect(flow.avgSyllablesPerBeat).toBeGreaterThan(1);
    expect(flow.avgSyllablesPerSecond).toBeCloseTo((flow.avgSyllablesPerBeat * 92) / 60, 1);
    expect(flow.densestLine?.text).toBe('I keep my circle tight, I keep my vision bright');
    expect(['laid back', 'steady', 'busy', 'double time']).toContain(flow.feel);
  });

  it('handles Windows line endings and caps very long input', () => {
    const result = analyzeLyrics('first line\r\nsecond line\r\n');
    expect(result.lines.map((line) => line.text)).toEqual(['first line', 'second line']);
    const long = analyzeLyrics('word '.repeat(10000));
    expect(long.stats.words).toBe(4000);
  });
});
