import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Search Sterling's 272 Suno songs for lyrics that overlap with the given text or reuse the same lines. " +
    "Use it for pasted lyrics, or to check a hook before release.",
  inputSchema: z.object({
    lyrics: z.string().min(20).describe("The lyrics or hook to check."),
    limit: z.number().int().min(1).max(10).default(5),
  }),
  async execute({ lyrics, limit }) {
    const { lyricMatches } = await import("../lib/catalog");
    return { matches: await lyricMatches(lyrics, limit) };
  },
});
