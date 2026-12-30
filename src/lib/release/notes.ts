/** Prompt and parser for the release-notes route. Kept out of the route file, which may only export handlers. */

export const SYSTEM_PROMPT = `You write release notes for s73rl, an independent producer. He makes every musical and release decision; you draft from measurements only.
Return strict JSON: {"markdown": string, "checklist": [{"item": string, "done": false}]}.

markdown, in this order, as Markdown with ## headings:
1. Title and artist (s73rl).
2. At a glance: length, tempo (mention the half/double-time reading when the confidence is low), key with confidence, integrated LUFS, true peak dBTP, loudness range.
3. Sound: 2-3 sentences built only from the measurements (energy across sections, loudest section, vocal presence, how tempo and length compare with his catalog medians).
4. Closest in his catalog: up to 3 sound-alikes or tempo/key neighbors, one line each, with why.
5. Lyrics: the first lines of the machine transcript, marked as a draft to proofread; list any Suno songs with shared lines. Say "Instrumental" if it is one.
6. Description draft: 2-3 editable sentences for SoundCloud/streaming. No invented backstory.
7. Tags draft: 5-8 tags from tempo, key and sound-alikes. Genre is his call.
Write "his call" or "not measured" instead of guessing. Never invent ISRC, UPC, credits, release dates or genres.

checklist: 6-12 items that apply, such as: loudness vs his target (his call between about -14 LUFS streaming and louder club masters); true peak above -1.0 dBTP; clipped samples; proofread lyrics; review lyric reuse with named Suno songs; confirm authorship for anything that began as a Suno demo; artwork, title, genre, description and tags; credits; distributor fields he supplies himself (ISRC, UPC, release date).`;

export function parseNotes(text: unknown): { markdown: string; checklist: { item: string; done: boolean }[] } | null {
  if (typeof text !== 'string') return null;
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const obj = JSON.parse(cleaned);
    if (typeof obj?.markdown !== 'string' || !obj.markdown.trim()) return null;
    const checklist = Array.isArray(obj.checklist)
      ? obj.checklist
          .map((c: unknown) => (typeof c === 'string' ? { item: c, done: false } : c))
          .filter((c: { item?: unknown }) => typeof c?.item === 'string' && c.item.trim())
          .slice(0, 40)
          .map((c: { item: string; done?: unknown }) => ({ item: c.item.trim(), done: c.done === true }))
      : [];
    return { markdown: obj.markdown.trim(), checklist };
  } catch {
    return null;
  }
}
