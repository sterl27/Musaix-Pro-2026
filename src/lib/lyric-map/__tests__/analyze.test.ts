import { describe, expect, it } from 'vitest';
import { analyzeLyricMap, tokenize } from '../analyze';
import { familyColor } from '../color';
import { tracksToCsv, tracksToJson, styleTagCounts } from '../export-tracks';
import { layoutGraph } from '../layout';
import { parseMetatags } from '../metatags';
import { rhymeKey } from '../pronounce';
import { SAMPLE_LYRICS } from '../sample';
import { memoryStorage, readStoredLyrics, writeStoredLyrics } from '../storage';
import type { SunoTrackMeta } from '../suno/types';

describe('rhyme families', () => {
  it('groups perfect rhymes and keeps a different coda apart', () => {
    expect(rhymeKey('night')).toBe(rhymeKey('light'));
    expect(rhymeKey('light')).toBe(rhymeKey('bright'));
    expect(rhymeKey('map')).toBe(rhymeKey('tap'));
    expect(rhymeKey('back')).toBe(rhymeKey('pack'));
    expect(rhymeKey('pack')).toBe(rhymeKey('stack'));
    expect(rhymeKey('tune')).toBe(rhymeKey('moon'));
    expect(rhymeKey('moon')).toBe(rhymeKey('spoon'));
    expect(rhymeKey('time')).toBe(rhymeKey('rhyme'));
    expect(rhymeKey('flow')).toBe(rhymeKey('go'));
    expect(rhymeKey('go')).toBe(rhymeKey('show'));
    expect(rhymeKey('going')).toBe(rhymeKey('showing'));
    expect(rhymeKey('moon')).not.toBe(rhymeKey('room'));
    expect(rhymeKey('time')).not.toBe(rhymeKey('him'));
    expect(rhymeKey('better')).not.toBe(rhymeKey('bet'));
    expect(rhymeKey('going')).not.toBe(rhymeKey('go'));
    expect(rhymeKey('now')).not.toBe(rhymeKey('flow'));
    expect(rhymeKey('city')).toBe(rhymeKey('pity'));
    expect(rhymeKey('city')).not.toBe(rhymeKey('me'));
    expect(rhymeKey('night')).toBe('AY.T');
    expect(rhymeKey('map')).toBe('AE.P');
    expect(rhymeKey('back')).toBe('AE.K');
    expect(rhymeKey('tune')).toBe('UW.N');
    expect(rhymeKey('room')).toBe('UW.M');
    expect(rhymeKey('time')).toBe('AY.M');
    expect(rhymeKey('him')).toBe('IH.M');
    expect(rhymeKey('better')).toBe('EH.T.ER');
    expect(rhymeKey('bet')).toBe('EH.T');
    expect(rhymeKey('going')).toBe('OW.IH.NG');
    expect(rhymeKey('flow')).toBe('OW');
    expect(rhymeKey('now')).toBe('AW');
  });
});

describe('lyric map analysis', () => {
  it('tokenizes words and drops empty apostrophes', () => {
    expect(tokenize("It's a well-known 'map'.")).toEqual(["it's", 'a', 'well', 'known', 'map']);
  });

  it('strips section and performance tags, keeps ad-libs, and labels bars', () => {
    const model = analyzeLyricMap('[Verse]\nhello there\n[Whispered]\n[Chorus]\nhello square (yeah)\n');
    expect(model.bars.map((bar) => [bar.section, bar.display])).toEqual([
      ['Verse', 'hello there'],
      ['Chorus', 'hello square (yeah)'],
    ]);
    expect(model.metatags.map((tag) => [tag.type, tag.text, tag.lineIndex])).toEqual([
      ['section', 'Verse', 0],
      ['performance', 'Whispered', 2],
      ['section', 'Chorus', 3],
      ['adlib', 'yeah', 4],
    ]);
    expect(model.nodes.some((node) => node.word === 'whispered')).toBe(false);
    expect(model.nodes.some((node) => node.word === 'yeah')).toBe(false);
    expect(analyzeLyricMap('hello (yeah)', { includeStopwords: true }).nodes.some((node) => node.word === 'yeah')).toBe(true);
  });

  it('hides stopwords until the toggle is on, and links words that share a bar', () => {
    const hidden = analyzeLyricMap('the cat sat\nthe cat');
    expect(hidden.nodes.map((node) => node.word).sort()).toEqual(['cat', 'sat']);
    expect(hidden.edges).toEqual([{ source: 'cat', target: 'sat', weight: 1 }]);
    const shown = analyzeLyricMap('the cat sat', { includeStopwords: true });
    expect(shown.nodes.map((node) => node.word).sort()).toEqual(['cat', 'sat', 'the']);
    expect(shown.edges).toContainEqual({ source: 'cat', target: 'the', weight: 1 });
  });

  it('counts a rhyme only when two different words share a family', () => {
    const model = analyzeLyricMap('moon moon\nmood');
    expect(model.families).toEqual([]);
    expect(model.stats.rhymeDensity).toBe(0);
    const rhymed = analyzeLyricMap(SAMPLE_LYRICS);
    expect(rhymed.stats.bars).toBe(8);
    expect(rhymed.families.map((family) => family.words)).toEqual([
      ['moon', 'spoon', 'tune'],
      ['pack', 'stack'],
      ['ran', 'van'],
      ['map', 'tap'],
    ]);
    expect(rhymed.stats.rhymeDensity).toBe(1.25);
    expect(rhymed.stats.topWords.map((item) => item.word)).toEqual(['borrowed', 'moon', 'under', 'city', 'copper']);
    expect(rhymed.bars[1]?.section).toBe('Verse');
    expect(rhymed.bars[3]?.section).toBe('Hook');
  });

  it('lays the same words out in the same places', () => {
    const model = analyzeLyricMap(SAMPLE_LYRICS);
    const once = layoutGraph(model.nodes, model.edges);
    const twice = layoutGraph(model.nodes, model.edges);
    expect(once).toEqual(twice);
    expect(once.every((node) => node.r > 0.08 && node.r < 1.4)).toBe(true);
    expect(once.length).toBe(model.nodes.length);
    expect(familyColor('AE.P', true)).toMatch(/^#[0-9a-f]{6}$/);
    expect(familyColor('AE.P', false)).toBe('#6e6878');
  });
});

describe('metatags', () => {
  it('sorts section, performance, and ad-lib tags', () => {
    const tags = parseMetatags('[Final Chorus]\n[Guitar Solo]\n[Fade Out]\n[Male Vocal]\n[bpm 140]\n(Hook) sing it (yeah)');
    expect(tags.map((tag) => `${tag.type}:${tag.text}`)).toEqual([
      'section:Final Chorus',
      'performance:Guitar Solo',
      'performance:Fade Out',
      'performance:Male Vocal',
      'performance:bpm 140',
      'section:Hook',
      'adlib:yeah',
    ]);
  });
});

describe('lyric storage', () => {
  it('round-trips the pasted draft and ignores a broken value', () => {
    const store = memoryStorage();
    writeStoredLyrics(store, 'map and tap');
    expect(readStoredLyrics(store)).toBe('map and tap');
    store.setItem('musaix.lyric-map.lyrics', '{');
    expect(readStoredLyrics(store)).toBe('');
  });
});

describe('suno export', () => {
  it('counts a style once per song and guards spreadsheet formulas', () => {
    const tracks = [
      track({ styles: 'Groovy Funk, funky, Groovy', lyrics: '=1+1', title: 'A' }),
      track({ styles: 'groovy funk, night', title: 'B' }),
    ];
    expect(styleTagCounts(tracks)).toEqual([
      { tag: 'Groovy Funk', count: 2 },
      { tag: 'funky', count: 1 },
      { tag: 'Groovy', count: 1 },
      { tag: 'night', count: 1 },
    ]);
    const csv = tracksToCsv(tracks);
    expect(csv).toContain("'=1+1");
    const json = JSON.parse(tracksToJson(tracks)) as SunoTrackMeta[];
    expect(json[0]?.raw).toEqual({ booth_note: 'kept' });
    expect(json).toHaveLength(2);
  });
});

function track(overrides: Partial<SunoTrackMeta>): SunoTrackMeta {
  return {
    id: overrides.id ?? 'id',
    title: overrides.title ?? 'Title',
    lyrics: overrides.lyrics ?? 'words',
    styles: overrides.styles ?? null,
    negativeTags: null,
    imageUrl: null,
    imageLargeUrl: null,
    audioUrl: null,
    videoUrl: null,
    modelVersion: null,
    modelName: null,
    durationSec: null,
    createdAt: null,
    updatedAt: null,
    playCount: null,
    likeCount: null,
    commentCount: null,
    artistName: null,
    artistHandle: null,
    personaId: null,
    personaName: null,
    parentIds: [],
    relationType: null,
    isRemix: null,
    canRemix: null,
    concatHistory: [],
    metatags: [],
    sourceUrl: 'https://suno.com/song/11111111-1111-4111-8111-111111111111',
    raw: { booth_note: 'kept' },
    ...overrides,
  };
}
