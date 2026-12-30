import { defineAgent } from "eve";

// Cheap, tool-capable model through Vercel AI Gateway (about $0.13 in / $0.26 out per million tokens).
// The heavy audio work never runs here: it runs on Sterling's own GPU through the job queue.
export default defineAgent({
  model: "deepseek/deepseek-v4-flash",
  // No shell, file or web tools: this agent only talks to the Musaix database through its own tools,
  // so it never needs a paid sandbox.
  defaultTools: false,
  // From the AI Gateway catalog (1M tokens); set here so builds need no catalog lookup.
  modelContextWindowTokens: 1_000_000,
});
