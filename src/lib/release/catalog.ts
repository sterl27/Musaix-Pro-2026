/**
 * Catalog comparison helpers for the release agent page: musical keys, tempo feel and lyric overlap.
 * Pure functions, so the page and the release-notes route agree on what "close" means.
 */

const PITCHES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };

/** Parses "F minor", "F#m", "Bb major" into a pitch class and mode. */
export function parseKey(key: unknown): { pc: number; minor: boolean } | null {
  if (typeof key !== 'string') return null;
  const m = key.trim().match(/^([A-Ga-g])([#b]?)\s*(maj(?:or)?|min(?:or)?|m)?/i);
  if (!m) return null;
  let name = m[1].toUpperCase() + (m[2] ?? '');
  name = FLATS[name] ?? name;
  const pc = PITCHES.indexOf(name);
  if (pc < 0) return null;
  const mode = (m[3] ?? '').toLowerCase();
  return { pc, minor: mode === 'm' || mode.startsWith('min') };
}

/** True when two keys are the same or relative major/minor (they share every note). */
export function keysCompatible(a: unknown, b: unknown): boolean {
  const ka = parseKey(a);
  const kb = parseKey(b);
  if (!ka || !kb) return false;
  if (ka.pc === kb.pc && ka.minor === kb.minor) return true;
  const relative = (k: { pc: number; minor: boolean }) => (k.minor ? (k.pc + 3) % 12 : (k.pc + 9) % 12);
  return ka.minor !== kb.minor && relative(ka) === kb.pc;
}

/** BPM distance that treats half and double time as the same feel. */
export function tempoDistance(a: number, b: number): number {
  return Math.min(Math.abs(a - b), Math.abs(a * 2 - b), Math.abs(a / 2 - b));
}

export type CatalogTrack = { id: string; title: string; tempo_bpm: number | null; estimated_key: string | null };
export type Neighbor = { id: string; title: string; tempoBpm: number; key: string | null; bpmGap: number; keyMatch: boolean };

/** His other tracks with a close tempo (half/double counted), same-or-relative key first. */
export function tempoKeyNeighbors(
  track: { id: string; tempo: number | null; key: string | null },
  catalog: CatalogTrack[],
  bpmWindow = 4,
  limit = 6,
): Neighbor[] {
  if (track.tempo == null || !Number.isFinite(track.tempo)) return [];
  return catalog
    .filter((t) => t.id !== track.id && t.tempo_bpm != null && Number.isFinite(Number(t.tempo_bpm)))
    .map((t) => ({
      id: t.id,
      title: t.title,
      tempoBpm: Number(t.tempo_bpm),
      key: t.estimated_key,
      bpmGap: Number(tempoDistance(track.tempo as number, Number(t.tempo_bpm)).toFixed(1)),
      keyMatch: keysCompatible(track.key, t.estimated_key),
    }))
    .filter((t) => t.bpmGap <= bpmWindow)
    .sort((a, b) => Number(b.keyMatch) - Number(a.keyMatch) || a.bpmGap - b.bpmGap)
    .slice(0, limit);
}

const STOP = new Set(
  (
    "a an and are as at be but by for from had has have he her his i i'm im in is it it's its me my no not of on or " +
    'our she so that the their them then there they this to up us was we were what when who will with you your yeah ' +
    "oh uh ya yo la na da hey ooh ah like just got get go gon gonna wanna can can't dont don't do all out down now one"
  ).split(/\s+/),
);

export function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z']{2,}/g) ?? []).map((w) => w.replace(/'+$/, '')).filter((w) => !STOP.has(w));
}

/** The most repeated non-stopwords of a lyric, for a full-text OR search. */
export function keywords(text: string, max = 12): string[] {
  const counts = new Map<string, number>();
  for (const w of words(text)) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, max)
    .map(([w]) => w);
}

/** Jaccard overlap of the two lyrics' word sets, 0..1. */
export function overlap(a: string, b: string): number {
  const sa = new Set(words(a));
  const sb = new Set(words(b));
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / (sa.size + sb.size - inter);
}

/** Lines of four words or more that appear (normalized) in both lyrics, such as a reused hook. */
export function sharedLines(a: string, b: string, max = 5): string[] {
  const norm = (l: string) => l.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
  const lb = new Set(b.split(/\r?\n/).map(norm).filter((l) => l.split(' ').length >= 4));
  const out: string[] = [];
  for (const line of a.split(/\r?\n/)) {
    const n = norm(line);
    if (n.split(' ').length >= 4 && lb.has(n) && !out.includes(line.trim())) out.push(line.trim());
    if (out.length >= max) break;
  }
  return out;
}

export type LyricMatch = { id: string; title: string; overlap: number; sharedLines: string[] };

/** Ranks candidate songs by shared lines, then word overlap; drops weak matches. */
export function rankLyricMatches(lyrics: string, songs: { id: string; title: string | null; lyrics: string | null }[], limit = 5): LyricMatch[] {
  return songs
    .map((s) => ({
      id: s.id,
      title: s.title ?? '',
      overlap: Number(overlap(lyrics, s.lyrics ?? '').toFixed(3)),
      sharedLines: sharedLines(lyrics, s.lyrics ?? ''),
    }))
    .filter((m) => m.overlap >= 0.08 || m.sharedLines.length > 0)
    .sort((a, b) => b.sharedLines.length - a.sharedLines.length || b.overlap - a.overlap)
    .slice(0, limit);
}
