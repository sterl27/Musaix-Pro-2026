# Musaix GPU worker

Runs Musaix analysis jobs on your own PC's NVIDIA GPU (built for the RTX 4070 Super).
The release agent on Vercel puts jobs in the Supabase table `musaix_analysis_jobs`; this worker
polls that table, runs the job locally, and writes the results back. Your PC only makes outgoing
HTTPS requests, so nothing on it is exposed to the internet, and there is no cloud GPU bill.

## What one job measures

| Step | How | Runs on |
| --- | --- | --- |
| Stems (vocals, drums, bass, other) | Demucs `htdemucs_ft` via python-audio-separator | GPU |
| Tempo + half/double-time alternatives | beat_this neural beat tracker on the drum stem (librosa beat grid as fallback) | GPU / CPU |
| Key + confidence | Chroma of the bass + other stems scored against Krumhansl, Temperley and EDMA key profiles | CPU |
| Loudness | Integrated LUFS (BS.1770), true peak (4x oversampled), loudness range, clipped samples | CPU |
| Sections | Timbre + harmony change points, each with its relative energy (no guessed verse/chorus names) | CPU |
| Lyrics | Whisper large-v3 on the vocal stem; skipped when the vocal stem is near silent | GPU |
| Sound-alikes | LAION CLAP music embeddings, cosine match against your earlier analyses and your local library index | GPU |

Results go to `musaix_mir_analyses` (full features, analyzer `musaix-gpu-worker`), the job's `result`
(a short summary), and the track's `tempo_bpm`, `estimated_key` and `duration_sec`.

A 3-4 minute song takes roughly 1-2 minutes on a 4070 Super once the models are downloaded
(the first run downloads about 5 GB of model weights once).

## Set up (Windows, once)

You need a current NVIDIA driver. Paste this one line into PowerShell:

```powershell
irm https://raw.githubusercontent.com/sterl27/Musaix-Pro-2026/release-agent/services/gpu-worker/install.ps1 | iex
```

It downloads the worker into `%USERPROFILE%\Musaix\gpu-worker`, installs Python 3.12 and ffmpeg with
winget if they are missing (winget shows its own agreement prompts the first time), installs PyTorch
(CUDA) and the packages, then runs the guided setup (`configure.ps1`), which asks for:

- your Supabase **service_role key**, typed hidden (dashboard > Project Settings > API Keys),
- your Supabase **user id** (dashboard > Authentication > Users > your account),
- the **drop folder** (default `C:\Musaix\Drop`).

It writes them to `.env` (never printed, ignored by git, readable only by your Windows account),
checks the GPU and the Supabase connection, adds a shortcut to your Startup folder so the worker
starts minimized each time you sign in to Windows (skip it with `setup-windows.ps1 -NoAutoStart`, or
delete `Musaix GPU worker` from `shell:startup`), and starts the worker. Running the line again updates
the code and keeps your settings. To change the settings later:
`powershell -ExecutionPolicy Bypass -File .\configure.ps1 -Reset`.

To install everything without the settings prompts (for example from a remote session), add
`-InstallOnly`; then run `start-worker.ps1`, which asks for the key once and starts the worker.

Already have the repo checked out? From this folder:
`powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1`

## Run

```powershell
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\Musaix\gpu-worker\start-worker.ps1"
```

Leave the window open. Ctrl+C stops it. Jobs queued while it is off wait in the queue; jobs that were
mid-run when the PC shut down go back in the queue the next time it starts. Add `-Check` to test the
GPU and connection without starting.

### Drop folder

Drop a WAV, MP3, FLAC, M4A or OGG (up to 100 MB) into `MUSAIX_DROP_FOLDER`. The worker uploads it to your
private `musaix-audio` bucket, creates a Musaix track named after the file, analyzes it, and moves the file
to `analyzed\`. The same file dropped twice is skipped.

### Other commands

```powershell
.\.venv\Scripts\python -m musaix_worker analyze-file "C:\path\song.wav"   # local only, prints JSON, uploads nothing
.\.venv\Scripts\python -m musaix_worker analyze-file song.wav --quick      # CPU measurements only
.\.venv\Scripts\python -m musaix_worker index-library "D:\Music\s73rl"     # add finished songs to sound-alikes
.\.venv\Scripts\python -m musaix_worker once                               # one poll, then exit
```

## Security

- The service role key stays in `.env` on this PC (ignored by git). The live jobs table has no user
  update policy on purpose: only a trusted worker may mark jobs processing, completed or failed.
- Every query is pinned to `MUSAIX_OWNER_USER_ID`, and downloads and uploads are refused outside your
  own `<user id>/` folder in the bucket.

## Tests

```bash
pip install -r requirements-test.txt
pytest
```

The tests use synthetic audio and a fake Supabase, so they need no GPU, models or network.
