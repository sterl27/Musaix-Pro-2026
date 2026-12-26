// Small, dependency-free lyric comparison used by the catalog tools.

const STOP = new Set(
  (
    "a an and are as at be but by for from had has have he her his i i'm im in is it it's its me my no not of on or " +
    "our she so that the their them then there they this to up us was we were what when who will with you your yeah " +
    "oh uh ya yo la na da hey ooh ah like just got get go gon gonna wanna can can't dont don't do all out down now one"
  ).split(/\s+/),
);

export function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z']{2,}/g) ?? [])
    .map((w) => w.replace(/'+$/, ""))
    .filter((w) => !STOP.has(w));
}

/** The most distinctive words of a lyric (most repeated, non-stopword), for a full-text OR query. */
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

/** Lines that appear (normalized) in both lyrics, e.g. a reused hook. */
export function sharedLines(a: string, b: string, max = 5): string[] {
  const norm = (l: string) => l.toLowerCase().replace(/[^a-z' ]/g, " ").replace(/\s+/g, " ").trim();
  const lb = new Set(b.split(/\r?\n/).map(norm).filter((l) => l.split(" ").length >= 4));
  const out: string[] = [];
  for (const line of a.split(/\r?\n/)) {
    const n = norm(line);
    if (n.split(" ").length >= 4 && lb.has(n) && !out.includes(line.trim())) out.push(line.trim());
    if (out.length >= max) break;
  }
  return out;
}
