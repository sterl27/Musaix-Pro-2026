/**
 * Rhyme key: phonemes from the vowel nucleus of the last stressed syllable
 * through the end of the word (that nucleus, its coda, and any following
 * unstressed syllables).
 *
 * Stress is guessed from spelling. The last vowel nucleus is treated as
 * stressed unless it is only a weak suffix (-ing, -er, -est, -ly, -le, -es,
 * -ed, or a trailing -y) and an earlier nucleus remains. A short irregular
 * list covers words whose spelling hides the sound (love, through, said).
 *
 * This is a heuristic, not a dictionary. It misses some pronunciations, keeps
 * unstressed endings (so "city" matches "pity" and not "me"), and does not
 * treat a shared vowel with a different coda as a rhyme ("moon" / "room").
 */

const IRREGULAR: Record<string, string> = {
  above: 'AH.V',
  been: 'IH.N',
  blood: 'AH.D',
  blue: 'UW',
  build: 'IH.L.D',
  built: 'IH.L.T',
  buy: 'AY',
  come: 'AH.M',
  cough: 'AO.F',
  do: 'UW',
  done: 'AH.N',
  door: 'AO.R',
  dove: 'AH.V',
  enough: 'AH.F',
  eye: 'AY',
  flood: 'AH.D',
  floor: 'AO.R',
  four: 'AO.R',
  friend: 'EH.N.D',
  from: 'AH.M',
  glove: 'AH.V',
  gone: 'AO.N',
  guide: 'AY.D',
  guy: 'AY',
  heart: 'AA.R.T',
  hear: 'IH.R',
  here: 'IH.R',
  laugh: 'AE.F',
  lose: 'UW.Z',
  love: 'AH.V',
  move: 'UW.V',
  none: 'AH.N',
  of: 'AH.V',
  off: 'AO.F',
  once: 'AH.N.S',
  one: 'AH.N',
  our: 'AW.R',
  people: 'IY.P.AH.L',
  pour: 'AO.R',
  prove: 'UW.V',
  rough: 'AH.F',
  said: 'EH.D',
  says: 'EH.Z',
  shoe: 'UW',
  some: 'AH.M',
  sure: 'ER',
  their: 'EH.R',
  there: 'EH.R',
  thought: 'AO.T',
  though: 'OW',
  through: 'UW',
  to: 'UW',
  tough: 'AH.F',
  tour: 'UH.R',
  two: 'UW',
  want: 'AA.N.T',
  was: 'AH.Z',
  watch: 'AA.CH',
  wear: 'EH.R',
  were: 'ER',
  what: 'AH.T',
  where: 'EH.R',
  who: 'UW',
  whose: 'UW.Z',
  word: 'ER.D',
  work: 'ER.K',
  world: 'ER.L.D',
  you: 'UW',
  your: 'AO.R',
};

const COW = new Set([
  'allow', 'brow', 'brown', 'chow', 'clown', 'cow', 'crowd', 'crown', 'down', 'drown',
  'flower', 'frown', 'gown', 'growl', 'how', 'howl', 'now', 'owl', 'plow', 'pow',
  'powder', 'power', 'shower', 'town', 'tower', 'vow', 'wow',
]);

const OO_UH = new Set(['book', 'cook', 'foot', 'good', 'hood', 'look', 'stood', 'took', 'wood', 'wool']);

const EA_SHORT = new Set([
  'already', 'breakfast', 'bread', 'breast', 'breath', 'dead', 'deaf', 'death', 'dread',
  'feather', 'head', 'health', 'heaven', 'heavy', 'instead', 'lead', 'leather', 'meant',
  'measure', 'pleasure', 'read', 'ready', 'realm', 'spread', 'steady', 'stealth', 'sweat',
  'thread', 'threat', 'wealth', 'weapon', 'weather',
]);

const EY_WORD = new Set(['eight', 'gray', 'grey', 'hey', 'neighbor', 'obey', 'prey', 'rein', 'sleigh', 'they', 'vein', 'weigh']);

const LETTER: Record<string, string> = {
  b: 'B', c: 'K', d: 'D', f: 'F', g: 'G', h: 'HH', j: 'JH', k: 'K', l: 'L', m: 'M',
  n: 'N', p: 'P', q: 'K', r: 'R', s: 'S', t: 'T', v: 'V', w: 'W', x: 'K', y: 'Y', z: 'Z',
};

function normalize(raw: string): string {
  return raw.toLowerCase().replace(/[‘’ʼ`]/g, "'").replace(/'/g, '').replace(/[^a-z]/g, '');
}

function stripInflection(word: string): string {
  if (word.length > 3 && /[^aeiousxz]s$/.test(word)) return word.slice(0, -1);
  return word;
}

function isVowel(word: string, index: number): boolean {
  const ch = word[index];
  if (!ch) return false;
  if ('aeiou'.includes(ch)) return true;
  if (ch === 'y' && index > 0) return true;
  if (ch === 'w' && index > 0 && 'aeou'.includes(word[index - 1] ?? '')) return true;
  return false;
}

function isSilentE(word: string, index: number): boolean {
  if (word[index] !== 'e') return false;
  if (index === word.length - 1 && word.length > 2 && !isVowel(word, index - 1) && !word.endsWith('le')) return true;
  if (word.endsWith('ed') && index === word.length - 2) {
    const before = word[index - 1] ?? '';
    if (before !== 't' && before !== 'd' && /[aeiouy]/.test(word.slice(0, index - 1))) return true;
  }
  if (word.endsWith('es') && index === word.length - 2) {
    const stem = word.slice(0, -2);
    if (!/(?:s|x|z|ch|sh)$/.test(stem) && /[aeiouy]/.test(stem)) return true;
  }
  return false;
}

type Nucleus = { start: number; end: number };

function nuclei(word: string): Nucleus[] {
  const out: Nucleus[] = [];
  let i = 0;
  while (i < word.length) {
    if (word.startsWith('igh', i)) {
      out.push({ start: i, end: i + 1 });
      i += 3;
      continue;
    }
    if (isSilentE(word, i)) {
      i += 1;
      continue;
    }
    // "tion" / "sion" is its own syllable. Leave it for the consonant reader
    // so "station" does not pick up a stray "io" nucleus.
    if (i > 0 && (word.startsWith('tion', i - 1) || word.startsWith('sion', i - 1))) {
      i += 2;
      continue;
    }
    if (isVowel(word, i)) {
      const start = i;
      i += 1;
      while (i < word.length && isVowel(word, i) && !isSilentE(word, i)) {
        if (word[i] === 'i' && word.startsWith('ing', i)) break;
        i += 1;
      }
      out.push({ start, end: i });
      continue;
    }
    i += 1;
  }
  return out;
}

function isWeak(word: string, nucleus: Nucleus): boolean {
  const tail = word.slice(nucleus.start);
  if (tail === 'ing' || /^er(s)?$/.test(tail) || tail === 'est' || tail === 'ly') return true;
  if (tail === 'le' && nucleus.start > 0 && !isVowel(word, nucleus.start - 1)) return true;
  if (tail === 'y' && nucleus.end - nucleus.start === 1) return true;
  if (tail === 'es' && nucleus.end - nucleus.start === 1) return true;
  if (tail === 'ed') return true;
  return false;
}

function stressedStart(word: string): number {
  const list = nuclei(word);
  if (!list.length) return -1;
  let index = list.length - 1;
  if (list.length > 1 && isWeak(word, list[index]!)) index -= 1;
  return list[index]!.start;
}

function isLongSingle(word: string, next: number): boolean {
  const rest = word.slice(next);
  if (!rest) return true;
  if (isVowel(word, next)) return true;
  if (/^[^aeiouy]+e$/.test(rest)) return true;
  if (/^[^aeiouy](?:ing|ed)$/.test(rest)) return true;
  return false;
}

function vowelPhones(word: string, start: number): { phones: string[]; next: number } {
  if (word.startsWith('igh', start)) return { phones: ['AY'], next: start + 3 };
  if (word.startsWith('eigh', start)) return { phones: ['EY'], next: start + 4 };
  let end = start + 1;
  while (end < word.length && isVowel(word, end) && !isSilentE(word, end)) {
    if (word[end] === 'i' && word.startsWith('ing', end)) break;
    end += 1;
  }
  const letters = word.slice(start, end);
  const rest = word.slice(end);
  const before = start > 0 ? word[start - 1] : '';

  if (letters === 'a' && rest.startsWith('r')) return { phones: before === 'w' ? ['AO', 'R'] : ['AA', 'R'], next: end + 1 };
  if ((letters === 'e' || letters === 'i' || letters === 'u') && rest.startsWith('r')) return { phones: ['ER'], next: end + 1 };
  if (letters === 'o' && rest.startsWith('r')) return { phones: ['AO', 'R'], next: end + 1 };
  if (letters === 'ea' && rest.startsWith('r')) return { phones: EA_SHORT.has(word) ? ['ER'] : ['IH', 'R'], next: end + 1 };
  if (letters === 'ai' && rest.startsWith('r')) return { phones: ['EH', 'R'], next: end + 1 };

  let phone = 'AH';
  if (letters === 'ee' || letters === 'eo') phone = 'IY';
  else if (letters === 'ie') phone = rest === '' || rest === 's' ? 'AY' : 'IY';
  else if (letters === 'ea') phone = EA_SHORT.has(word) ? 'EH' : 'IY';
  else if (letters === 'ey') phone = EY_WORD.has(word) ? 'EY' : 'IY';
  else if (letters === 'ai' || letters === 'ay' || letters === 'ei') phone = 'EY';
  else if (letters === 'oa' || letters === 'oe') phone = 'OW';
  else if (letters === 'oi' || letters === 'oy') phone = 'OY';
  else if (letters === 'oo') phone = OO_UH.has(word) ? 'UH' : 'UW';
  else if (letters === 'ou') phone = 'AW';
  else if (letters === 'ow') phone = COW.has(word) ? 'AW' : 'OW';
  else if (letters === 'au' || letters === 'aw') phone = 'AO';
  else if (letters === 'ew' || letters === 'ue' || letters === 'ui') phone = 'UW';
  else if (letters === 'y') phone = nuclei(word).length === 1 ? 'AY' : 'IY';
  else if (letters.length === 1) {
    const long = isLongSingle(word, end);
    const pairs: Record<string, [string, string]> = {
      a: ['EY', 'AE'], e: ['IY', 'EH'], i: ['AY', 'IH'], o: ['OW', 'AA'], u: ['UW', 'AH'],
    };
    const pair = pairs[letters] ?? ['AH', 'AH'];
    phone = long ? pair[0] : pair[1];
    if (letters === 'o' && rest.startsWith('ng')) phone = 'AO';
    if (letters === 'i' && rest.startsWith('gn')) phone = 'AY';
  }
  return { phones: [phone], next: end };
}

function mapOne(word: string, index: number): string[] {
  const ch = word[index] ?? '';
  const next = word[index + 1] ?? '';
  if (ch === 'c') return [next === 'e' || next === 'i' || next === 'y' ? 'S' : 'K'];
  if (ch === 'g') return [next === 'e' || next === 'i' || next === 'y' ? 'JH' : 'G'];
  if (ch === 'x') return ['K', 'S'];
  if (ch === 'q') return ['K'];
  return [LETTER[ch] ?? ''];
}

function readConsonants(word: string, index: number): { phones: string[]; next: number; done: boolean } {
  const phones: string[] = [];
  let i = index;
  while (i < word.length && !isVowel(word, i)) {
    const rest = word.slice(i);
    if (rest.startsWith('tion') || rest.startsWith('sion')) return { phones: [...phones, 'SH', 'AH', 'N'], next: word.length, done: true };
    if (rest.startsWith('tch')) { phones.push('CH'); i += 3; continue; }
    if (rest.startsWith('ch')) { phones.push('CH'); i += 2; continue; }
    if (rest.startsWith('sh')) { phones.push('SH'); i += 2; continue; }
    if (rest.startsWith('th')) { phones.push('TH'); i += 2; continue; }
    if (rest.startsWith('ph')) { phones.push('F'); i += 2; continue; }
    if (rest.startsWith('gh')) { i += 2; continue; }
    if (rest.startsWith('ck')) { phones.push('K'); i += 2; continue; }
    if (rest.startsWith('ng')) { phones.push('NG'); i += 2; continue; }
    if (rest.startsWith('nk')) { phones.push('NG', 'K'); i += 2; continue; }
    if (rest.startsWith('dge')) { phones.push('JH'); i += 3; continue; }
    if (rest.startsWith('gn')) { phones.push('N'); i += 2; continue; }
    if (rest === 'mb') { phones.push('M'); i += 2; continue; }
    const ch = word[i] ?? '';
    if (i + 1 < word.length && word[i + 1] === ch && 'bcdfgklmnprstz'.includes(ch)) {
      phones.push(...mapOne(word, i).filter(Boolean));
      i += 2;
      continue;
    }
    phones.push(...mapOne(word, i).filter(Boolean));
    i += 1;
  }
  if (i < word.length && isSilentE(word, i)) i += 1;
  return { phones, next: i, done: false };
}

function encodeTail(word: string, start: number): string[] {
  const phones: string[] = [];
  let i = start;
  let wantVowel = true;
  let guard = 0;
  while (i < word.length && guard < 32) {
    guard += 1;
    const before = i;
    if (wantVowel) {
      if (!isVowel(word, i) && !word.startsWith('igh', i) && !word.startsWith('eigh', i)) break;
      const part = vowelPhones(word, i);
      phones.push(...part.phones);
      i = part.next;
      wantVowel = false;
    } else {
      if (word.startsWith('ing', i)) {
        phones.push('IH', 'NG');
        i += 3;
        wantVowel = true;
        continue;
      }
      const part = readConsonants(word, i);
      phones.push(...part.phones);
      i = part.next;
      if (part.done) break;
      wantVowel = true;
    }
    if (i <= before) break;
  }
  return phones;
}

/** Phonetic rhyme key, or null when the token has no vowel. */
export function rhymeKey(token: string): string | null {
  let word = normalize(token);
  if (!word) return null;
  if (IRREGULAR[word]) return IRREGULAR[word];
  word = stripInflection(word);
  if (!word) return null;
  if (IRREGULAR[word]) return IRREGULAR[word];
  const start = stressedStart(word);
  if (start < 0) return null;
  const phones = encodeTail(word, start);
  return phones.length ? phones.join('.') : null;
}
