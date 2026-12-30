import { q, select, type Row } from "./db";
import { keywords, overlap, sharedLines } from "./lyrics";

export type LyricMatch = {
  sunoSongId: string;
  title: string;
  playlist: string | null;
  url: string | null;
  overlap: number;
  sharedLines: string[];
};

/** Finds Suno songs whose lyrics overlap with `lyrics`, using Postgres full-text search then word overlap. */
export async function lyricMatches(lyrics: string, limit = 5): Promise<LyricMatch[]> {
  const kw = keywords(lyrics);
  if (kw.length < 2) return [];
  const query = kw.join(" or ");
  const rows = await select(
    "suno_songs",
    `select=id,title,playlist,url,lyrics&lyrics_tsv=wfts(english).${q(query)}&limit=300`,
  );
  return rows
    .map((r) => {
      const text = String(r.lyrics ?? "");
      return {
        sunoSongId: String(r.id),
        title: String(r.title ?? ""),
        playlist: (r.playlist as string | null) ?? null,
        url: (r.url as string | null) ?? null,
        overlap: Number(overlap(lyrics, text).toFixed(3)),
        sharedLines: sharedLines(lyrics, text),
      };
    })
    .filter((m) => m.overlap >= 0.08 || m.sharedLines.length > 0)
    .sort((a, b) => b.sharedLines.length - a.sharedLines.length || b.overlap - a.overlap)
    .slice(0, limit);
}

const PITCHES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS: Record<string, string> = { Db: "C#", Eb: "D#", Gb: "F#", Ab: "G#", Bb: "A#" };

/** Parses "F minor", "F#m", "Bb major" to { pc, minor }. */
export function parseKey(key: unknown): { pc: number; minor: boolean } | null {
  if (typeof key !== "string") return null;
  const m = key.trim().match(/^([A-Ga-g])([#b]?)\s*(maj(?:or)?|min(?:or)?|m)?/i);
  if (!m) return null;
  let name = m[1].toUpperCase() + (m[2] ?? "");
  name = FLATS[name] ?? name;
  const pc = PITCHES.indexOf(name);
  if (pc < 0) return null;
  const mode = (m[3] ?? "").toLowerCase();
  const minor = mode === "m" || mode.startsWith("min");
  return { pc, minor };
}

/** True when two keys are the same or relative major/minor (share all notes). */
export function keysCompatible(a: unknown, b: unknown): boolean {
  const ka = parseKey(a);
  const kb = parseKey(b);
  if (!ka || !kb) return false;
  if (ka.pc === kb.pc && ka.minor === kb.minor) return true;
  const rel = (k: { pc: number; minor: boolean }) => (k.minor ? (k.pc + 3) % 12 : (k.pc + 9) % 12);
  return ka.minor !== kb.minor && rel(ka) === kb.pc;
}

/** Tempo distance that treats half and double time as the same feel. */
export function tempoDistance(a: number, b: number): number {
  return Math.min(Math.abs(a - b), Math.abs(a * 2 - b), Math.abs(a / 2 - b));
}

export async function ownerTracks(owner: string): Promise<Row[]> {
  return select(
    "musaix_tracks",
    `select=id,title,status,source_type,tempo_bpm,estimated_key,duration_sec,created_at` +
      `&user_id=eq.${owner}&order=created_at.desc&limit=500`,
  );
}
