import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Compare an analyzed track with Sterling's past songs: tracks with a close tempo (half/double time counted) and " +
    "a matching or relative key, sound-alikes measured on his GPU, Suno songs whose lyrics overlap or reuse lines, " +
    "and where the track sits against his catalog's typical tempo and length. Run get_analysis first.",
  inputSchema: z.object({
    track: z.string().min(1).describe("Track id (UUID) or part of its title."),
    bpmWindow: z.number().min(1).max(20).default(4),
  }),
  async execute({ track, bpmWindow }) {
    const { findTrack, ownerId, select } = await import("../lib/db");
    const { keysCompatible, lyricMatches, ownerTracks, tempoDistance } = await import("../lib/catalog");
    const owner = ownerId();
    const row = await findTrack(track);
    if (!row) return { found: false, reason: `No track of yours matches "${track}".` };

    const [analysis] = await select(
      "musaix_mir_analyses",
      `select=features,created_at&track_id=eq.${row.id}&analyzer=eq.musaix-gpu-worker&order=created_at.desc&limit=1`,
    );
    const f = (analysis?.features ?? {}) as Record<string, any>;
    const tempo = Number(f.tempo_bpm ?? row.tempo_bpm ?? NaN);
    const key = f.key ?? row.estimated_key ?? null;

    const all = (await ownerTracks(owner)).filter((t) => t.id !== row.id);
    const withTempo = all.filter((t) => Number.isFinite(Number(t.tempo_bpm)));

    const neighbors = Number.isFinite(tempo)
      ? withTempo
          .map((t) => ({
            id: t.id,
            title: t.title,
            tempoBpm: Number(t.tempo_bpm),
            key: t.estimated_key,
            bpmGap: Number(tempoDistance(tempo, Number(t.tempo_bpm)).toFixed(1)),
            keyMatch: keysCompatible(key, t.estimated_key),
          }))
          .filter((t) => t.bpmGap <= bpmWindow)
          .sort((a, b) => Number(b.keyMatch) - Number(a.keyMatch) || a.bpmGap - b.bpmGap)
          .slice(0, 8)
      : [];

    const tempos = withTempo.map((t) => Number(t.tempo_bpm)).sort((a, b) => a - b);
    const durations = all.map((t) => Number(t.duration_sec)).filter(Number.isFinite).sort((a, b) => a - b);
    const median = (xs: number[]) => (xs.length ? xs[Math.floor(xs.length / 2)] : null);

    const lyricsText: string = typeof f.lyrics?.text === "string" ? f.lyrics.text : "";
    const lyrics = lyricsText ? await lyricMatches(lyricsText) : [];

    return {
      found: true,
      track: { id: row.id, title: row.title, tempoBpm: Number.isFinite(tempo) ? tempo : null, key },
      analyzed: Boolean(analysis),
      tempoKeyNeighbors: neighbors,
      soundAlikes: Array.isArray(f.similar) ? f.similar.slice(0, 8) : [],
      lyricMatches: lyrics,
      lyricsChecked: Boolean(lyricsText),
      catalog: {
        tracksCompared: all.length,
        medianTempoBpm: median(tempos),
        medianDurationSec: median(durations),
        thisDurationSec: f.duration_sec ?? row.duration_sec ?? null,
      },
    };
  },
});
