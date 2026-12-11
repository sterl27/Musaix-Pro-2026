import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "List Sterling's most recent Musaix tracks with tempo, key, status, and the state of their latest GPU analysis job. " +
    "Use it to find the track he means ('my latest track', 'the one I just dropped').",
  inputSchema: z.object({
    limit: z.number().int().min(1).max(50).default(10),
    titleContains: z.string().optional().describe("Only tracks whose title contains this text."),
  }),
  async execute({ limit, titleContains }) {
    const { ownerId, q, select } = await import("../lib/db");
    const owner = ownerId();
    const filter = titleContains ? `&title=ilike.${q(`*${titleContains.replace(/[*,()]/g, " ")}*`)}` : "";
    const tracks = await select(
      "musaix_tracks",
      `select=id,title,status,source_type,duration_sec,tempo_bpm,estimated_key,audio_path,created_at` +
        `&user_id=eq.${owner}${filter}&order=created_at.desc&limit=${limit}`,
    );
    const ids = tracks.map((t) => t.id as string);
    const jobs = ids.length
      ? await select(
          "musaix_analysis_jobs",
          `select=id,track_id,status,progress,error_message,created_at,completed_at` +
            `&user_id=eq.${owner}&track_id=in.(${ids.join(",")})&order=created_at.desc`,
        )
      : [];
    return tracks.map((t) => {
      const job = jobs.find((j) => j.track_id === t.id);
      return {
        ...t,
        hasAudioInStorage: Boolean(t.audio_path),
        latestJob: job
          ? { id: job.id, status: job.status, progress: job.progress, error: job.error_message, completedAt: job.completed_at }
          : null,
      };
    });
  },
});
