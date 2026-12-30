# Musaix Audio API

Python FastAPI service for real audio-analysis work.

This service exists because browser-side simulated metrics are not enough for Musaix Pro. The frontend should upload and display; this backend should measure.

## Planned Stack

- FastAPI
- Uvicorn
- Librosa
- NumPy
- SciPy
- SoundFile
- PyDub
- Pydantic

## Local Dev

```bash
cd services/audio-api
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8080
```

On Windows PowerShell:

```powershell
cd services/audio-api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8080
```

## API

### `GET /health`

Returns service health.

### `POST /analyze`

Accepts an audio file and returns extracted metrics. `MUSAIX_AUDIO_API_KEY` must be set, and the request must send `Authorization: Bearer <key>`. Missing configuration returns 503. A missing or wrong credential returns 401 before the upload body is parsed. Requests larger than 250 MB are rejected from the declared length or while the body is read. Files longer than 12 minutes, and files whose native decode would exceed the memory limit, are rejected before feature extraction. Measurement runs in a separate process and is stopped after 110 seconds.

Response:

```json
{
  "filename": "track.wav",
  "sample_rate": 44100,
  "duration_seconds": 183.2,
  "metrics": {
    "rms_mean": 0.12,
    "rms_max": 0.4,
    "zero_crossing_rate_mean": 0.04,
    "spectral_centroid_mean": 2210.4,
    "spectral_rolloff_mean": 8240.1,
    "tempo_bpm": 94.0,
    "chroma_mean": [0.1, 0.2, 0.1, 0.1, 0.9, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1]
  }
}
```

## Deployment Target

Use Google Cloud Run, Fly.io, or Render. Do not force heavy audio processing into Vercel serverless functions.
