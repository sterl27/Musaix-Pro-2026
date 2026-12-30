# Musaix Pro 2026

Musaix Pro is a production-focused AI audio analysis dashboard.

The product direction is now:

```txt
Next.js dashboard
+ Supabase auth/database/storage
+ Python FastAPI audio-analysis service
+ Librosa feature extraction
+ Gemini/OpenAI interpretation layer
+ Vercel deploy
+ Cloud Run audio worker
```

## Current Product Path

Musaix Canvas v0.1 remains locked to a small production path:

```txt
Reference -> Prompt -> Project -> Export
```

The audio-analysis layer extends that foundation into real track intelligence. That loop is the `/audio` path in this branch:

```txt
Upload audio -> Extract metrics -> Store JSON -> Generate AI summary -> Export report
```

No agent swarm yet. No Pinecone, Chroma, Spotify OAuth, Ableton bridge, automatic Google Drive sync, or multi-agent orchestration. The core analysis loop is the shipped path.

## Stack

- Next.js App Router
- React
- TypeScript
- Tailwind CSS
- Supabase Auth
- Supabase Postgres
- Supabase Storage
- Vercel AI Gateway
- Python FastAPI
- Librosa / NumPy / SciPy

## Routes

- `/` — launch page
- `/canvas` — Musaix Canvas
- `/audio` — upload, save, measure, summarize, and export a track report
- `/api/audio/analyze` — signed-in measurement of a stored track
- `/api/audio/reports` — latest saved report for a track
- `/api/audio/export` — JSON or Markdown download of that report
- `/research` — public artist lookup. Catalog only; craft synthesis is off
- `/visualizer` — public in-browser music visualizer (microphone or a local file)
- `/api/generate-prompt` — structured prompt generation route
- `/api/artist-research` — MusicBrainz / Wikipedia / Wikidata lookup. No model call

## Services

- `services/audio-api` — Python FastAPI service for real audio feature extraction

## Environment

```env
NEXT_PUBLIC_SUPABASE_URL=https://xexzplnyzblflucfvbwt.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
NEXT_PUBLIC_SUPABASE_CAPTCHA_SITE_KEY=
NEXT_PUBLIC_SUPABASE_CAPTCHA_PROVIDER=hcaptcha
SUPABASE_SERVICE_ROLE_KEY=
AI_GATEWAY_API_KEY=
MUSAIX_MODEL=openai/gpt-5.5
GOOGLE_GENERATIVE_AI_API_KEY=
GEMINI_MODEL=
MUSAIX_PROMPT_PROVIDER=
OPENAI_API_KEY=
GOOGLE_OAUTH_CLIENT_ID=
GOOGLE_OAUTH_CLIENT_SECRET=
GOOGLE_TOKEN_ENCRYPTION_KEY=
MUSAIX_AUDIO_API_URL=http://localhost:8080
MUSAIX_AUDIO_API_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Gemini and Google Drive run in your own Google Cloud project. Setup, scopes and routes are in `docs/google.md`.

`/research` reads public MusicBrainz, English Wikipedia, and Wikidata, then lets you keep notes and count a short passage you supply. It does not call Vercel AI Gateway, OpenAI, or Gemini, and it does not write an artist analysis. See `docs/artist-research.md`.

## Supabase

Schema changes belong in `supabase/migrations`. Apply those files in filename order.

`supabase/audio-analysis-schema.sql` is a historical draft. Do not apply it. It targets `tracks`, `analysis_jobs`, and `analysis_results`, and on the live project `public.tracks` is an unrelated integer-id table. Audio ownership is `musaix_tracks` and `musaix_analysis_jobs`. Do not `supabase db push` the migrations folder as-is: repo filenames use different version prefixes than the live history. Reconcile with `supabase db pull` or `supabase migration repair` and run the read-only audit first. See `docs/musaix-analysis-jobs-rls.md`.

Active Supabase project:

```txt
xexzplnyzblflucfvbwt
```

Canvas tables:

- `projects`
- `references`
- `prompts`
- `exports`

Audio ownership tables:

- `musaix_tracks`
- `musaix_analysis_jobs`

## Local Dev

Install web dependencies:

```bash
npm install
npm run dev
```

Run the audio API:

```bash
cd services/audio-api
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8080
```

Windows PowerShell:

```powershell
cd services/audio-api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8080
```

## Editor tooling

`.cursor/mcp.json` configures MCP servers for Cursor, and `.vscode/extensions.json` lists recommended extensions (ESLint, Tailwind CSS IntelliSense, Vitest, Playwright, Supabase, Python).

| Server | Transport | Why |
|---|---|---|
| `supabase` | remote, `https://mcp.supabase.com/mcp` | Inspect the live project `xexzplnyzblflucfvbwt` (schema, advisors, logs). Pinned to that project and `read_only=true`. |
| `vercel` | remote, `https://mcp.vercel.com` | Deployments, build and runtime logs, AI Gateway. |
| `playwright` | `npx @playwright/mcp@latest` | Drive a browser alongside the existing `e2e/` suite. |

Required env vars: none. The two remote servers sign in with OAuth in the browser, and Playwright needs no credentials. No secrets belong in `mcp.json`; if a server ever needs one, reference it as `${env:VAR_NAME}` and add it to this table.

Setup:

1. Open the repo in Cursor and enable the servers under Settings > MCP. Approve the Supabase and Vercel sign-in prompts.
2. Remove `&read_only=true` from the Supabase URL only if you deliberately want write access. Apply schema changes through `supabase/migrations`, not through the MCP server.
3. Accept the recommended extensions when prompted.

## Build Order

1. Keep `/canvas` stable.
2. Add Supabase Storage audio bucket.
3. Add upload + persistent player.
4. Call `services/audio-api /analyze`.
5. Store metrics for the signed-in user's `musaix_tracks` row.
6. Render waveform, spectral, chroma, and metric cards.
7. Generate Gemini/OpenAI summary from verified metrics.
8. Export JSON/PDF reports.

## Persistent audio workspace

Open `/audio` (also available from the home page and player dock). Drop one WAV/MP3, up to 100 MiB, for local playback. The single global player keeps its queue, time, volume and playback across client-side navigation to Studio and Canvas. Local files are not uploaded until **Save to library** is selected.

Configure the existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, then sign in at `/sign-in?next=/audio` to save tracks. This project’s Supabase Auth requires a captcha token, so email sign-in uses the captcha-aware `/sign-in` page. Set `NEXT_PUBLIC_SUPABASE_CAPTCHA_SITE_KEY` when bot protection is on. The repository uses the existing private `musaix-audio` bucket and `musaix_tracks`; it does not create a second catalog or use service-role credentials. Signed playback links last 15 minutes and are renewed on expiry after rechecking ownership. Signing out/account changes clear private playback and queued private tracks.

## Track analysis loop

After a track is saved, **Track analysis** on `/audio` runs the core loop:

1. The signed-in owner’s stored file is read from the private `musaix-audio` bucket.
2. `POST` `{MUSAIX_AUDIO_API_URL}/analyze` measures the file with Librosa. The Next.js app does not invent metrics.
3. The measurement is stored on `musaix_audio_reports`. The `musaix_tracks` row gets duration and `analyzed`. An existing studio tempo is left unchanged; a missing tempo is filled from the measurement.
4. If `AI_GATEWAY_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, or `OPENAI_API_KEY` is set, a model writes a summary from those metrics only. If no key is set, or the model fails, the metrics stay visible and the UI says the summary was not generated.
5. **Export JSON** or **Export Markdown** downloads the report. Filenames use `musaix-track-report-…` and do not include an artist name.

Run the Python audio service on port 8080 before analyzing. In development, a missing `MUSAIX_AUDIO_API_URL` defaults to `http://127.0.0.1:8080`. In production the URL must be set; analysis fails closed instead of calling localhost. Set the same `MUSAIX_AUDIO_API_KEY` on the Next.js app and the audio worker. The worker rejects `/analyze` unless that credential is configured and the request sends it, and it checks that credential before reading the upload. The worker measures at most 12 minutes of decoded audio, rejects a native decode that would exceed its memory limit, runs that measurement in a separate process, and stops it after 110 seconds. A non-positive tempo is shown as unavailable. LUFS and true peak are not measured in this loop.

Use Node.js 22+ and `npm ci`. Verify with `npm run test:run`, `npm run typecheck`, `npm run lint`, and `npm run build`. For the audio API, `python -m pytest -q` in `services/audio-api`. For real media/navigation tests: `npx playwright install chromium`, `npm run build`, then `npm run test:e2e`. Tests generate an in-memory WAV; no private music is committed.

The Next application lives in `src/`; legacy standalone demo files at the root are preserved but excluded from its typecheck. Waveform and spectral plots, stems, and agent interpretation remain later milestones. See `docs/audio-runtime-verification.md` for measured checks and limits.

## Visualizer

`/visualizer` is public, like `/audio` and `/research`. It listens with the Web Audio API and draws on a canvas in this browser. Nothing is uploaded.

- **Microphone:** `getUserMedia` with echo cancellation, noise suppression, and auto gain off. The mic is analysed and is not routed to the speakers.
- **File:** mp3, wav, ogg, m4a, or flac, from the picker or a drop. Playback goes to the speakers and the track name is shown.
- **Modes (keys 1–4):** Bars, Circular, Loop, and Waveform, with a short crossfade. **T** cycles the theme, **F** toggles fullscreen, **Space** plays or pauses, and the arrow keys change sensitivity.
- **Themes:** Neon, Sunset, Mono, Ocean, and Fire. Each theme sets the background, three gradient stops, and a glow color.

### Add a mode

1. Add an id, label, and key to `MODES` in `src/lib/visualizer/modes.ts`.
2. Add `src/components/visualizer/renderers/<id>.ts` exporting a `ModeRenderer`.
3. Register it in `src/components/visualizer/renderers/index.ts`.

The stage crossfades to whatever is registered. The `key` on each mode is its shortcut, and the stage already dispatches it.

### Add a theme

Add an entry to `THEMES` in `src/lib/visualizer/themes.ts` with `background`, `stops` (three colors, low to high), `glow`, and `peak`. Put its id on `THEME_IDS`. The **T** key cycles that list. No other files need to change.

## 2-Track Recorder (Studio)

`/studio#two-track` (Workspace nav → **Transport**) mounts `TwoTrackStudio` below the existing studio panels, which are unchanged. It runs fully in the browser on the Web Audio API.

- **Track 1 – Beat:** a 16-step drum sequencer (kick/snare/hat/…, swing, MUSAIX presets from `musaix-presets.json`), or an **MP3/WAV/M4A/OGG beat** with automatic BPM and downbeat detection, ×2/÷2, tap tempo, a draggable downbeat/loop-start on the waveform, and a loop-region or full-song choice.
- **Track 2 – Rec:** the mic (with monitor and latency compensation) records on the beat's downbeat after a one-bar count-in when stopped. It records the loop length or the whole song.
- **Mixer:** beat/rec/master volume and mutes, plus master and mic level meters.
- **Export:** mix to 16-bit WAV (with repeats), the raw take as WAV, the pattern as a Standard MIDI file, and the MUSAIX Ableton Bridge JSON (GM drum notes on channel 10).
- **Studio library:** uses the existing Supabase client, `musaix_tracks` and the private `musaix-audio` bucket. No new tables or buckets. Rows are told apart by `metadata.kind` (`two_track_take` / `two_track_beat`). Takes store the bars, pattern, swing, preset and linked beat id in `metadata`. Cloud save is behind a feature check: with no `NEXT_PUBLIC_SUPABASE_*` env it shows "not configured", and signed-out users are sent to `/audio` to sign in. Saved items can also be played in the global player.
- **Shortcuts:** Space plays/stops and R records. Both are ignored while typing or when a control has focus.

Code: `src/lib/two-track/` (engine, tempo analysis, drums, WAV/MIDI writers, presets, repository) and `src/components/two-track/`. Tests: `src/lib/two-track/__tests__`, `src/components/two-track/__tests__`, and `e2e/two-track-studio.spec.ts`. The e2e uses Chromium's fake mic and the synthetic `e2e/fixtures/beat100.mp3`, a 100 BPM loop with its downbeat at 0.5 s.
