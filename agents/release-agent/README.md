# Musaix release agent

An [eve](https://eve.dev) agent that turns a new track into release notes and a release checklist.

1. You drop a track into the GPU worker's drop folder on your PC, or ask the agent to analyze a track
   already uploaded on the sterlai.com Audio page.
2. The heavy audio work runs on your own GPU through the Supabase job queue
   (see [`services/gpu-worker`](../../services/gpu-worker)): stems, tempo, key, loudness, lyrics, sound-alikes.
3. The agent compares the result with your past songs (tempo/key neighbors, sound-alikes, Suno songs with
   overlapping lyrics), drafts release notes and a checklist, and saves them on the track when you say so.

## Tools

| Tool | What it does |
| --- | --- |
| `list_tracks` | Your recent tracks with tempo, key and the latest job's status |
| `queue_analysis` | Queues a GPU analysis for a track whose audio is in the private bucket |
| `get_analysis` | Job progress, then the measured features and lyrics transcript |
| `compare_to_catalog` | Tempo/key neighbors, sound-alikes, lyric overlap with your Suno songs, catalog medians |
| `find_lyric_matches` | Checks pasted lyrics or a hook against your 272 Suno songs |
| `save_release_notes` | Saves the approved notes and checklist in the track's metadata |

The `release-notes` skill holds the format for the notes and the checklist.

## Cost

- Model: `deepseek/deepseek-v4-flash` through Vercel AI Gateway, roughly $0.13 per million input tokens
  and $0.26 per million output tokens; one set of release notes is a fraction of a cent.
  Change it in `agent/agent.ts`.
- No sandbox and no shell/web tools (`defaultTools: false`), so no Vercel Sandbox charges.
- Audio analysis runs on your PC: no cloud GPU.

## Access

Private. `agent/channels/eve.ts` accepts only Vercel OIDC tokens for this project (the eve TUI signed in
to your Vercel team, and the deployment itself) plus `eve dev` on your own machine. There is no anonymous
access, and every database query is pinned to `MUSAIX_OWNER_USER_ID`.

## Run locally

Node 24 or newer.

```bash
cd agents/release-agent
npm install
cp .env.example .env    # fill in the two secrets
npm run dev             # opens the eve TUI
```

Then ask, for example: "Write release notes for my latest track."

## Deploy (preview first)

Create a Vercel project with **Root Directory** `agents/release-agent`, add the three environment
variables, and deploy. `eve link` / `eve deploy` do the same from this folder; see
`node_modules/eve/docs/guides/deployment/vercel.mdx`.
