// Lyric analysis that runs entirely in the browser. Every number here is a
// heuristic estimate (English spelling rules, not a pronunciation dictionary),
// so the UI labels them as estimates.

export type LyricLine = {
  id: string;
  /** Position among lyric lines across the whole song, from 0. */
  index: number;
  text: string;
  sectionId: string;
  words: string[];
  syllables: number;
  endWord: string | null;
  rhymeKey: string | null;
  /** Scheme letter within its section, or 'X' when the line's end rhymes with no other line there. */
  rhyme: string;
  /** Words before the end word that rhyme with it. */
  internalRhymes: number;
  /** Set only when a tempo is given: syllables per beat, assuming one line per 4-beat bar. */
  syllablesPerBeat: number | null;
};

export type LyricSection = { id: string; label: string; lines: LyricLine[]; scheme: string };

export type FlowSummary = {
  bpm: number;
  beatsPerLine: number;
  avgSyllablesPerBeat: number;
  avgSyllablesPerSecond: number;
  feel: 'laid back' | 'steady' | 'busy' | 'double time';
  densestLine: { index: number; text: string; syllablesPerBeat: number } | null;
};

export type LyricAnalysis = {
  sections: LyricSection[];
  lines: LyricLine[];
  stats: {
    lines: number;
    words: number;
    uniqueWords: number;
    /** Unique words divided by total words, 0 to 1. */
    vocabularyRichness: number;
    avgWordsPerLine: number;
    avgSyllablesPerLine: number;
    /** Share of lines whose end word rhymes with another line in the same section, 0 to 1. */
    rhymeDensity: number;
    internalRhymes: number;
    sections: number;
  };
  /** Lines that repeat, most repeated first: likely hooks. */
  repeatedLines: { text: string; count: number }[];
  topWords: { word: string; count: number }[];
  flow: FlowSummary | null;
};

export const MAX_LYRICS_CHARS = 20000;
export const BEATS_PER_LINE = 4;

const STOPWORDS = new Set(
  ('a an and are as at be but by do for from get got had has have he her him his i if im in into is it its ' +
    'just me my no not of oh on or our out she so that the their them then there they this to up us was we ' +
    'were what when who will with yeah you your youre ya yo uh ooh ay hey em dont aint cant wont ive ill id ' +
    'thats its whats lets').split(' '),
);

const SECTION_WORDS =
  'intro|verse|pre-?chorus|post-?chorus|chorus|hook|pre-?hook|bridge|outro|refrain|interlude|break|breakdown|drop|skit|instrumental|ad-?libs?';
// Words that also start ordinary lyric lines ("Break it down", "Drop it") only count as headers in brackets.
const PLAIN_SECTION_WORDS = 'intro|verse|pre-?chorus|post-?chorus|chorus|hook|pre-?hook|bridge|outro|refrain|interlude';
// [Verse 1] or {Hook}: anything in square brackets or braces on its own line.
const SQUARE = /^\s*[[{]\s*([^\]}]{1,60}?)\s*[\]}]\s*:?\s*$/;
// (Chorus): parentheses only with a section word, since (yeah, yeah) is an ad-lib.
const PAREN = new RegExp(`^\\s*\\(\\s*((?:${SECTION_WORDS})\\b[^)]{0,40}?)\\s*\\)\\s*:?\\s*$`, 'i');
// Unbracketed: "Verse 2", "Chorus x2", or a short label that starts with a section word and ends in a colon.
const NAMED = new RegExp(`^\\s*((?:${PLAIN_SECTION_WORDS})(?:\\s*\\d+)?(?:\\s*[x\u00d7]\\s*\\d+)?)\\s*:?\\s*$`, 'i');
const NAMED_WITH_COLON = new RegExp(`^\\s*((?:${SECTION_WORDS})\\b[^:]{0,30}):\\s*$`, 'i');

/** Returns the section name when a line is a header like [Verse 1], (Hook), or "Chorus:". */
export function sectionHeader(line: string): string | null {
  const bracketed = line.match(SQUARE) ?? line.match(PAREN);
  if (bracketed) return tidyLabel(bracketed[1]);
  const named = line.match(NAMED) ?? line.match(NAMED_WITH_COLON);
  if (named) return tidyLabel(named[1]);
  return null;
}

function tidyLabel(label: string) {
  const clean = label.replace(/\s+/g, ' ').trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function tokenize(text: string): string[] {
  const words = text.toLowerCase().replace(/[‘’ʼ`]/g, "'").match(/[a-z0-9']+/g) ?? [];
  return words.map((word) => word.replace(/^'+|'+$/g, '')).filter((word) => /[a-z0-9]/.test(word));
}

/** Estimated syllables in one word. */
export function countSyllables(token: string): number {
  if (/^\d+$/.test(token)) return Math.max(1, token.length);
  let word = token.toLowerCase().replace(/[^a-z]/g, '');
  if (!word) return 0;
  if (word.length <= 3) return 1;
  word = stripSilentEnding(word).word;
  const groups = word.replace(/^y/, '').match(/[aeiouy]+/g);
  let count = groups ? groups.length : 1;
  // Vowel pairs that are usually two syllables: li-on, ra-di-o, cre-ate, po-et.
  count += (word.match(/[^aeioutscxg](ia|io|eo|ea(?=te|l$)|oe(?=t))/g) ?? []).length;
  // A vowel before -ing is its own syllable: go-ing, play-ing, be-ing.
  if (/[aeiouy]ing$/.test(word)) count += 1;
  return Math.max(1, count);
}

function stripSilentEnding(word: string): { word: string; silentE: boolean } {
  if (word.length > 3 && /[^aeiouy]le$/.test(word)) return { word, silentE: false };
  if (word.length > 3 && /[^aeiouysxzcg]es$/.test(word)) return { word: word.slice(0, -2), silentE: true };
  if (word.length > 3 && /[^aeiouytd]ed$/.test(word)) return { word: word.slice(0, -2), silentE: false };
  if (word.length > 2 && /[^aeiouy]e$/.test(word) && /[aeiouy]/.test(word.slice(0, -2))) return { word: word.slice(0, -1), silentE: true };
  return { word, silentE: false };
}

const VOWEL_SOUNDS: [RegExp, string][] = [
  [/igh/g, 'I'],
  [/ee|ea|ie$|ey$/g, 'E'],
  [/ai|ay|ei|ey/g, 'A'],
  [/oa|oe$|ow$/g, 'O'],
  [/ew$|ue$|oo/g, 'U'],
];
const COW_SOUND = new Set(['now', 'how', 'wow', 'cow', 'vow', 'allow', 'bow', 'pow', 'brow', 'chow']);
const OO_SOUND = new Set(['to', 'do', 'who', 'two', 'into', 'through', 'you']);
const UNSTRESSED_ENDING = /(ers?|as?|les?|tions?|sions?)$/;

/**
 * A spelling-based key for the end sound of a word. Words with equal keys are
 * treated as rhymes. Approximate: it favors the perfect and near rhymes that
 * spelling shows, and it misses rhymes that only pronunciation reveals.
 */
export function rhymeKey(token: string): string | null {
  let word = token.toLowerCase().replace(/[^a-z]/g, '');
  if (!word) return null;
  // Plurals and verb -s rhyme with the bare word: veins and rain, flows and show.
  if (word.length > 3 && /[^aeiousx]s$/.test(word)) word = word.slice(0, -1);
  if (COW_SOUND.has(word)) return 'Ow';
  if (OO_SOUND.has(word)) return 'U';
  if (/in(g)?$/.test(word) && word.length > 3) {
    // Going and showin' rhyme on the sound before -in(g).
    const root = word.replace(/in(g)?$/, '');
    if (/[aeiouy]/.test(root) && countSyllables(word) > 1) return `${rhymeKey(root) ?? root}in`;
    word = word.replace(/ing$/, 'in');
  }
  const { word: stem, silentE } = stripSilentEnding(word);
  // A lone final o is long: go, so, no.
  let base = stem.replace(/tion|sion/g, 'shun').replace(/^([^aeiou]*)o$/, '$1O');
  for (const [pattern, sound] of VOWEL_SOUNDS) base = base.replace(pattern, sound);
  // A lone final e or y in a short word is a long E (me, be, city).
  base = base.replace(/([^aeiouAEIOU])y$/, '$1E').replace(/^([^aeiou]+)e$/, '$1E');
  if (base.length > 1) base = base.charAt(0) + base.slice(1).replace(/y/g, 'i');
  const vowelGroups = [...base.matchAll(/[aeiouAEIOUy]+/g)];
  if (!vowelGroups.length) return word;
  let start = vowelGroups[vowelGroups.length - 1].index ?? 0;
  if (vowelGroups.length > 1 && UNSTRESSED_ENDING.test(stem)) start = vowelGroups[vowelGroups.length - 2].index ?? start;
  let key = base.slice(start);
  // Magic e makes the vowel long: time and rhyme rhyme, time and him do not.
  if (silentE && /^[aeiouy][^aeiouy]*$/.test(key)) key = key.charAt(0).toUpperCase() + key.slice(1);
  // A c before a silent e sounds like s: case and place.
  if (silentE) key = key.replace(/c$/, 's');
  return key
    .replace(/ck/g, 'k')
    .replace(/ph/g, 'f')
    .replace(/mb$/, 'm')
    .replace(/([b-df-hj-np-tv-z])\1/g, '$1')
    .replace(/z$/, 's');
}

function round(value: number, places = 2) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function schemeLetter(n: number) {
  // Skip X, which marks an unrhymed line.
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWYZ';
  return n < letters.length ? letters[n] : `${letters[n % letters.length]}${Math.floor(n / letters.length)}`;
}

function feelFor(syllablesPerBeat: number): FlowSummary['feel'] {
  if (syllablesPerBeat < 1.5) return 'laid back';
  if (syllablesPerBeat < 2.5) return 'steady';
  if (syllablesPerBeat < 3.5) return 'busy';
  return 'double time';
}

export function validBpm(bpm: number | null | undefined): number | null {
  return typeof bpm === 'number' && Number.isFinite(bpm) && bpm >= 40 && bpm <= 240 ? bpm : null;
}

export function analyzeLyrics(raw: string, options: { bpm?: number | null } = {}): LyricAnalysis {
  const bpm = validBpm(options.bpm);
  const text = raw.slice(0, MAX_LYRICS_CHARS).replace(/\r\n?/g, '\n');
  const sections: LyricSection[] = [];
  const lines: LyricLine[] = [];
  let current: LyricSection | null = null;
  let pendingLabel: string | null = null;
  let unnamed = 0;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      // A blank line ends a section, unless a header is still waiting for its lines.
      current = null;
      continue;
    }
    const header = sectionHeader(line);
    if (header) {
      pendingLabel = header;
      current = null;
      continue;
    }
    const words = tokenize(line);
    if (!words.length) continue;
    if (!current) {
      current = { id: `section-${sections.length + 1}`, label: pendingLabel ?? `Part ${++unnamed}`, lines: [], scheme: '' };
      sections.push(current);
      pendingLabel = null;
    }
    const section: LyricSection = current;
    const endWord = words[words.length - 1];
    const syllables = words.reduce((sum, word) => sum + countSyllables(word), 0);
    const entry: LyricLine = {
      id: `line-${lines.length + 1}`,
      index: lines.length,
      text: line,
      sectionId: section.id,
      words,
      syllables,
      endWord,
      rhymeKey: rhymeKey(endWord),
      rhyme: 'X',
      internalRhymes: 0,
      syllablesPerBeat: bpm ? round(syllables / BEATS_PER_LINE) : null,
    };
    entry.internalRhymes = entry.rhymeKey
      ? words.slice(0, -1).filter((word) => !STOPWORDS.has(word) && word !== endWord && rhymeKey(word) === entry.rhymeKey).length
      : 0;
    section.lines.push(entry);
    lines.push(entry);
  }

  let rhymed = 0;
  for (const section of sections) {
    const counts = new Map<string, number>();
    for (const line of section.lines) if (line.rhymeKey) counts.set(line.rhymeKey, (counts.get(line.rhymeKey) ?? 0) + 1);
    const letters = new Map<string, string>();
    for (const line of section.lines) {
      if (!line.rhymeKey || (counts.get(line.rhymeKey) ?? 0) < 2) continue;
      if (!letters.has(line.rhymeKey)) letters.set(line.rhymeKey, schemeLetter(letters.size));
      line.rhyme = letters.get(line.rhymeKey)!;
      rhymed++;
    }
    section.scheme = section.lines.map((line) => line.rhyme).join('');
  }

  const allWords = lines.flatMap((line) => line.words);
  const unique = new Set(allWords);
  const lineTotals = lines.length || 1;

  const repeats = new Map<string, { text: string; count: number }>();
  for (const line of lines) {
    const key = line.words.join(' ');
    const seen = repeats.get(key);
    if (seen) seen.count++;
    else repeats.set(key, { text: line.text, count: 1 });
  }
  const repeatedLines = [...repeats.values()]
    .filter((entry) => entry.count > 1)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const wordCounts = new Map<string, number>();
  for (const word of allWords) {
    if (STOPWORDS.has(word.replace(/'/g, '')) || word.length < 3 || /^\d+$/.test(word)) continue;
    wordCounts.set(word, (wordCounts.get(word) ?? 0) + 1);
  }
  const topWords = [...wordCounts.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([word, count]) => ({ word, count }));

  const totalSyllables = lines.reduce((sum, line) => sum + line.syllables, 0);
  let flow: FlowSummary | null = null;
  if (bpm && lines.length) {
    const avgSyllablesPerBeat = totalSyllables / lines.length / BEATS_PER_LINE;
    const densest = lines.reduce((best, line) => (line.syllables > best.syllables ? line : best), lines[0]);
    flow = {
      bpm,
      beatsPerLine: BEATS_PER_LINE,
      avgSyllablesPerBeat: round(avgSyllablesPerBeat),
      avgSyllablesPerSecond: round((avgSyllablesPerBeat * bpm) / 60),
      feel: feelFor(avgSyllablesPerBeat),
      densestLine: { index: densest.index, text: densest.text, syllablesPerBeat: round(densest.syllables / BEATS_PER_LINE) },
    };
  }

  return {
    sections,
    lines,
    stats: {
      lines: lines.length,
      words: allWords.length,
      uniqueWords: unique.size,
      vocabularyRichness: allWords.length ? round(unique.size / allWords.length) : 0,
      avgWordsPerLine: round(allWords.length / lineTotals, 1),
      avgSyllablesPerLine: round(totalSyllables / lineTotals, 1),
      rhymeDensity: lines.length ? round(rhymed / lines.length) : 0,
      internalRhymes: lines.reduce((sum, line) => sum + line.internalRhymes, 0),
      sections: sections.length,
    },
    repeatedLines,
    topWords,
    flow,
  };
}
