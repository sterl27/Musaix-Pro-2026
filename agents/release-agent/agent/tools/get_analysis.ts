import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Get the latest analysis of one of Sterling's tracks: job status and progress, and when finished, measured tempo, " +
    "key, loudness, sections, transcribed lyrics, and sound-alikes from his catalog. Call again to check progress.",
  inputSchema: z.object({
    track: z.string().min(1).describe("Track id (UUID) or part of its title."),
    includeLyrics: z.boolean().default(true),
  }),
  async execute({ track, includeLyrics }) {
    const { findTrack, ownerId, select } = await import("../lib/db");
    const owner = ownerId();
    const row = await findTrack(track);
    if (!row) return { found: false, reason: `No track of yours matches "${track}".` };

    const [job] = await select(
      "musaix_analysis_jobs",
      `select=id,status,progress,error_message,result,created_at,started_at,completed_at` +
        `&user_id=eq.${owner}&track_id=eq.${row.id}&order=created_at.desc&limit=1`,
    );
    const [analysis] = await select(
      "musaix_mir_analyses",
      `select=id,analyzer,analyzer_version,features,limitations,created_at` +
        `&track_id=eq.${row.id}&analyzer=eq.musaix-gpu-worker&order=created_at.desc&limit=1`,
    );

    let features: Record<string, unknown> | null = null;
    if (analysis?.features && typeof analysis.features === "object") {
      // The CLAP embedding is 512 numbers the model doesn't need to read.
      const { clap_embedding: _drop, ...rest } = analysis.features as Record<string, unknown>;
      features = rest;
      if (!includeLyrics && features.lyrics && typeof features.lyrics === "object") {
        const { text: _t, ...lyr } = features.lyrics as Record<string, unknown>;
        features.lyrics = lyr;
      }
    }

    return {
      found: true,
      track: {
        id: row.id,
        title: row.title,
        status: row.status,
        tempoBpm: row.tempo_bpm,
        key: row.estimated_key,
        durationSec: row.duration_sec,
        releaseNotesSaved: Boolean((row.metadata as Record<string, unknown> | null)?.release_notes),
      },
      job: job
        ? {
            id: job.id,
            status: job.status,
            progress: job.progress,
            error: job.error_message,
            queuedAt: job.created_at,
            startedAt: job.started_at,
            completedAt: job.completed_at,
          }
        : null,
      analysis: analysis
        ? {
            id: analysis.id,
            analyzerVersion: analysis.analyzer_version,
            measuredAt: analysis.created_at,
            limitations: analysis.limitations,
            features,
          }
        : null,
    };
  },
});
