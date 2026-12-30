import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Save the finished release notes and release checklist on the track in Musaix (track metadata). " +
    "Only after Sterling has seen the draft and asked to save it. Saving again replaces the earlier version.",
  inputSchema: z.object({
    track: z.string().min(1).describe("Track id (UUID) or part of its title."),
    notesMarkdown: z.string().min(20),
    checklist: z
      .array(z.object({ item: z.string().min(1), done: z.boolean().default(false) }))
      .min(1)
      .max(40),
  }),
  async execute({ track, notesMarkdown, checklist }) {
    const { findTrack, ownerId, update } = await import("../lib/db");
    const owner = ownerId();
    const row = await findTrack(track);
    if (!row) return { saved: false, reason: `No track of yours matches "${track}".` };
    const metadata = { ...((row.metadata as Record<string, unknown> | null) ?? {}) };
    metadata.release_notes = {
      markdown: notesMarkdown,
      checklist,
      saved_at: new Date().toISOString(),
      written_by: "musaix-release-agent",
    };
    const [saved] = await update("musaix_tracks", `id=eq.${row.id}&user_id=eq.${owner}`, { metadata });
    return { saved: Boolean(saved), track: { id: row.id, title: row.title } };
  },
});
