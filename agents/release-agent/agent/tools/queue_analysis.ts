import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Queue a full GPU analysis of one of Sterling's tracks (stems, tempo, key, loudness, lyrics transcription, " +
    "sound-alike search). The work runs on the worker on his own PC, not in the cloud. " +
    "Only works for a track whose audio is in the private Musaix bucket. Does nothing if a job is already queued or running.",
  inputSchema: z.object({
    track: z.string().min(1).describe("Track id (UUID) or part of its title."),
  }),
  async execute({ track }) {
    const { findTrack, insert, ownerId, select } = await import("../lib/db");
    const owner = ownerId();
    const row = await findTrack(track);
    if (!row) return { queued: false, reason: `No track of yours matches "${track}".` };

    const audioPath = (row.audio_path as string | null) ?? null;
    if (!audioPath || !audioPath.startsWith(`${owner}/`)) {
      return {
        queued: false,
        track: { id: row.id, title: row.title },
        reason:
          "This track has no audio file in the private Musaix bucket. Drop the WAV or MP3 into the worker's drop folder " +
          "on the PC (it uploads and analyzes it), or upload it on the sterlai.com Audio page first.",
      };
    }

    const open = await select(
      "musaix_analysis_jobs",
      `select=id,status,progress,created_at&user_id=eq.${owner}&track_id=eq.${row.id}&status=in.(queued,processing)&limit=1`,
    );
    if (open[0]) return { queued: false, alreadyOpen: open[0], track: { id: row.id, title: row.title } };

    const [job] = await insert("musaix_analysis_jobs", {
      user_id: owner,
      track_id: row.id,
      status: "queued",
      progress: 0,
      input_path: audioPath,
    });
    return {
      queued: true,
      job: { id: job.id, status: job.status },
      track: { id: row.id, title: row.title },
      note: "The PC worker picks this up within a few seconds when it is running. A 3-4 minute song usually takes 1-2 minutes on the RTX 4070 Super.",
    };
  },
});
