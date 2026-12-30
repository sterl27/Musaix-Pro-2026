import { parseMetatags, stripBracketTags, type LyricMetatag } from './metatags';
import { rhymeKey } from './pronounce';
import { MAX_LYRIC_CHARS } from './storage';

export type LyricToken = { word: string; start: number; end: number };

export type LyricBar = {
  index: number;
  lineIndex: number;
  section: string | null;
  text: string;
  display: string;
  tokens: LyricToken[];
};

export type LyricNode = {
  id: string;
  word: string;
  count: number;
  familyKey: string;
  grouped: boolean;
};

export type LyricEdge = { source: string; target: string; weight: number };

export type LyricFamily = { key: string; words: string[]; tokens: number };

export type LyricMapStats = {
  bars: number;
  uniqueWords: number;
  topFamilies: LyricFamily[];
  /** Rhyming word tokens divided by bars. A token rhymes when another distinct word shares its family. */
  rhymeDensity: number;
  topWords: { word: string; count: number }[];
};

export type LyricMapModel = {
  bars: LyricBar[];
  nodes: LyricNode[];
  edges: LyricEdge[];
  families: LyricFamily[];
  stats: LyricMapStats;
  metatags: LyricMetatag[];
};

const STOPWORDS = new Set(
  ('a an and are as at be but by do for from get got had has have he her him his i if im in into is it its ' +
    'just me my no not of oh on or our out she so that the their them then there they this to up us was we ' +
    'were what when who will with yeah you your youre ya yo uh ooh ay hey em dont aint cant wont ive ill id ' +
    'thats its whats lets').split(' '),
);

export function tokenize(text: string): string[] {
  return tokenizeSpans(text).map((token) => token.word);
}

export function tokenizeSpans(text: string): LyricToken[] {
  const normalized = text.replace(/[‘’ʼ`]/g, "'");
  const tokens: LyricToken[] = [];
  for (const match of normalized.matchAll(/[a-z0-9']+/gi)) {
    const raw = match[0];
    const lead = raw.length - raw.replace(/^'+/, '').length;
    const word = raw.replace(/^'+|'+$/g, '').toLowerCase();
    if (!/[a-z0-9]/.test(word)) continue;
    const start = (match.index ?? 0) + lead;
    tokens.push({ word, start, end: start + word.length });
  }
  return tokens;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function sectionFrom(tags: LyricMetatag[], fallback: string | null): string | null {
  const sections = tags.filter((tag) => tag.type === 'section');
  return sections.length ? sections[sections.length - 1]!.text : fallback;
}

export function analyzeLyricMap(raw: string, options: { includeStopwords?: boolean } = {}): LyricMapModel {
  const includeStopwords = options.includeStopwords === true;
  const text = raw.slice(0, MAX_LYRIC_CHARS).replace(/\r\n?/g, '\n');
  const metatags = parseMetatags(text);
  const lines = text.split('\n');
  const bars: LyricBar[] = [];
  let section: string | null = null;

  lines.forEach((line, lineIndex) => {
    const lineTags = metatags.filter((tag) => tag.lineIndex === lineIndex && tag.type !== 'adlib');
    section = sectionFrom(lineTags, section);
    const display = stripBracketTags(line);
    if (!display) return;
    const tokens = tokenizeSpans(display);
    if (!tokens.length) return;
    bars.push({ index: bars.length + 1, lineIndex, section, text: line, display, tokens });
  });

  const counts = new Map<string, number>();
  const familyTokens = new Map<string, number>();
  const familyWords = new Map<string, Set<string>>();
  const pairWeights = new Map<string, number>();

  const keep = (word: string) => includeStopwords || !STOPWORDS.has(word);

  for (const bar of bars) {
    const words = bar.tokens.map((token) => token.word).filter(keep);
    for (const word of words) {
      counts.set(word, (counts.get(word) ?? 0) + 1);
      const key = rhymeKey(word) ?? `word:${word}`;
      familyTokens.set(key, (familyTokens.get(key) ?? 0) + 1);
      const names = familyWords.get(key) ?? new Set<string>();
      names.add(word);
      familyWords.set(key, names);
    }
    const unique = [...new Set(words)].sort();
    for (let i = 0; i < unique.length; i += 1) {
      for (let j = i + 1; j < unique.length; j += 1) {
        const source = unique[i]!;
        const target = unique[j]!;
        const id = `${source}\u0000${target}`;
        pairWeights.set(id, (pairWeights.get(id) ?? 0) + 1);
      }
    }
  }

  const families: LyricFamily[] = [...familyWords.entries()]
    .map(([key, words]) => ({
      key,
      words: [...words].sort(),
      tokens: familyTokens.get(key) ?? 0,
    }))
    .sort((a, b) => b.tokens - a.tokens || a.key.localeCompare(b.key));

  const groupedKeys = new Set(families.filter((family) => family.words.length > 1).map((family) => family.key));
  const keyByWord = new Map<string, string>();
  for (const family of families) {
    for (const word of family.words) keyByWord.set(word, family.key);
  }

  const nodes: LyricNode[] = [...counts.entries()]
    .map(([word, count]) => {
      const familyKey = keyByWord.get(word) ?? `word:${word}`;
      return { id: word, word, count, familyKey, grouped: groupedKeys.has(familyKey) };
    })
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));

  const edges: LyricEdge[] = [...pairWeights.entries()]
    .map(([id, weight]) => {
      const [source, target] = id.split('\u0000');
      return { source: source!, target: target!, weight };
    })
    .sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target));

  let rhymingTokens = 0;
  for (const bar of bars) {
    for (const token of bar.tokens) {
      if (!keep(token.word)) continue;
      const key = keyByWord.get(token.word);
      if (key && groupedKeys.has(key)) rhymingTokens += 1;
    }
  }

  const grouped = families.filter((family) => family.words.length > 1);
  const stats: LyricMapStats = {
    bars: bars.length,
    uniqueWords: nodes.length,
    topFamilies: grouped.slice(0, 4),
    rhymeDensity: bars.length ? round2(rhymingTokens / bars.length) : 0,
    topWords: nodes.slice(0, 5).map((node) => ({ word: node.word, count: node.count })),
  };

  return { bars, nodes, edges, families: grouped, stats, metatags };
}
