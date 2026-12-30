from __future__ import annotations

import asyncio
import hmac
import multiprocessing
import os
import tempfile
from pathlib import Path
from queue import Empty
from typing import Any

import librosa
import numpy as np
import soundfile
from fastapi import FastAPI, File, Header, HTTPException, UploadFile, status
from librosa.util.exceptions import ParameterError
from pydantic import BaseModel
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

app = FastAPI(title="Musaix Audio API", version="0.1.0")

UPLOAD_CHUNK_BYTES = 1024 * 1024
MAX_UPLOAD_BYTES = 250 * 1024 * 1024
MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 2 * 1024 * 1024
MAX_ANALYSIS_SECONDS = 12 * 60
MAX_DECODED_BYTES = 768 * 1024 * 1024
ANALYSIS_TIMEOUT_SECONDS = 110
UPLOAD_TOO_LARGE = "Audio upload exceeds the 250 MB limit"
DECODE_TOO_LARGE = "Audio decode exceeds the measurement memory limit"
ALLOWED_AUDIO_TYPES = {
    "audio/aac",
    "audio/flac",
    "audio/m4a",
    "audio/mp4",
    "audio/mpeg",
    "audio/ogg",
    "audio/opus",
    "audio/wav",
    "audio/webm",
    "audio/x-flac",
    "audio/x-m4a",
    "audio/x-wav",
}
GENERIC_UPLOAD_TYPES = {"", "application/octet-stream", "binary/octet-stream"}
SUFFIX_AUDIO_TYPES = {
    ".aac": "audio/aac",
    ".flac": "audio/flac",
    ".m4a": "audio/mp4",
    ".mp3": "audio/mpeg",
    ".mp4": "audio/mp4",
    ".oga": "audio/ogg",
    ".ogg": "audio/ogg",
    ".opus": "audio/opus",
    ".wav": "audio/wav",
    ".webm": "audio/webm",
}


def upload_media_type_allowed(content_type: str | None, filename: str | None) -> bool:
    media_type = (content_type or "").split(";", 1)[0].strip().lower()
    if media_type in ALLOWED_AUDIO_TYPES:
        return True
    if media_type in GENERIC_UPLOAD_TYPES:
        suffix = Path(filename or "").suffix.lower()
        return SUFFIX_AUDIO_TYPES.get(suffix) in ALLOWED_AUDIO_TYPES
    return False


class AnalysisResponse(BaseModel):
    filename: str
    sample_rate: int
    duration_seconds: float
    metrics: dict[str, Any]


class MeasureError(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def reject_unbounded_decode(path: str, max_seconds: float, max_decoded_bytes: int) -> None:
    try:
        info = soundfile.info(path)
    except (RuntimeError, soundfile.LibsndfileError, soundfile.SoundFileError):
        return
    if info.samplerate <= 0 or info.channels <= 0 or info.frames < 0:
        return
    duration = info.frames / float(info.samplerate)
    if duration > max_seconds:
        raise MeasureError(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Audio is longer than 12 minutes")
    window_frames = min(info.frames, int(info.samplerate * (max_seconds + 0.25)) + 1)
    if window_frames * info.channels * 4 > max_decoded_bytes:
        raise MeasureError(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, DECODE_TOO_LARGE)


def measure_uploaded_file(path: str, max_seconds: float, max_decoded_bytes: int = MAX_DECODED_BYTES) -> dict[str, Any]:
    reject_unbounded_decode(path, max_seconds, max_decoded_bytes)
    try:
        y, sr = librosa.load(
            path,
            sr=None,
            mono=True,
            duration=max_seconds + 0.25,
        )
    except (
        EOFError,
        OSError,
        RuntimeError,
        ValueError,
        ParameterError,
        soundfile.SoundFileError,
    ) as exc:
        raise MeasureError(status.HTTP_400_BAD_REQUEST, "Audio file could not be decoded") from exc

    if y.size == 0:
        raise MeasureError(status.HTTP_400_BAD_REQUEST, "Audio file contains no decodable samples")

    duration = float(librosa.get_duration(y=y, sr=sr))
    if duration > max_seconds:
        raise MeasureError(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Audio is longer than 12 minutes")
    rms = librosa.feature.rms(y=y)[0]
    zcr = librosa.feature.zero_crossing_rate(y)[0]
    centroid = librosa.feature.spectral_centroid(y=y, sr=sr)[0]
    rolloff = librosa.feature.spectral_rolloff(y=y, sr=sr)[0]
    chroma = librosa.feature.chroma_stft(y=y, sr=sr)
    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)

    return {
        "sample_rate": int(sr),
        "duration_seconds": duration,
        "metrics": {
            "rms_mean": float(np.mean(rms)),
            "rms_max": float(np.max(rms)),
            "zero_crossing_rate_mean": float(np.mean(zcr)),
            "spectral_centroid_mean": float(np.mean(centroid)),
            "spectral_rolloff_mean": float(np.mean(rolloff)),
            "tempo_bpm": float(np.asarray(tempo).item() if np.asarray(tempo).size == 1 else tempo),
            "chroma_mean": [float(v) for v in np.mean(chroma, axis=1)],
        },
    }


def _measure_worker(path: str, max_seconds: float, max_decoded_bytes: int, queue: Any) -> None:
    try:
        queue.put({"ok": True, "payload": measure_uploaded_file(path, max_seconds, max_decoded_bytes)})
    except MeasureError as exc:
        queue.put({"ok": False, "status": exc.status_code, "detail": exc.detail})
    except Exception:
        queue.put({"ok": False, "status": status.HTTP_500_INTERNAL_SERVER_ERROR, "detail": "Audio measurement failed"})


def run_bounded_measurement(path: Path, max_seconds: float, timeout_seconds: float) -> dict[str, Any]:
    context = multiprocessing.get_context("spawn")
    queue: Any = context.Queue()
    process = context.Process(target=_measure_worker, args=(str(path), max_seconds, MAX_DECODED_BYTES, queue))
    process.start()
    process.join(timeout_seconds)
    if process.is_alive():
        process.terminate()
        process.join(2)
        if process.is_alive():
            process.kill()
            process.join(2)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Audio measurement ran out of time",
        )
    try:
        result = queue.get(timeout=2)
    except Empty as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Audio measurement failed",
        ) from exc
    if not result.get("ok"):
        raise HTTPException(
            status_code=int(result.get("status") or status.HTTP_502_BAD_GATEWAY),
            detail=str(result.get("detail") or "Audio measurement failed"),
        )
    payload = result.get("payload")
    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Audio measurement failed",
        )
    return payload


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "musaix-audio-api"}


def worker_credential() -> str:
    return os.environ.get("MUSAIX_AUDIO_API_KEY", "").strip()


class AnalyzeGuardMiddleware:
    """Reject /analyze before FastAPI parses or spools the multipart body."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("method") != "POST" or scope.get("path") != "/analyze":
            await self.app(scope, receive, send)
            return

        headers = {
            key.decode("latin-1").lower(): value.decode("latin-1")
            for key, value in scope.get("headers", [])
        }
        if not worker_credential():
            await JSONResponse(
                {"detail": "Audio measurement credential is not configured"},
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )(scope, receive, send)
            return
        if not worker_authorized(headers.get("authorization")):
            await JSONResponse(
                {"detail": "Audio measurement requires a worker credential"},
                status_code=status.HTTP_401_UNAUTHORIZED,
            )(scope, receive, send)
            return

        raw_length = headers.get("content-length")
        if raw_length is not None:
            try:
                declared = int(raw_length)
            except ValueError:
                await JSONResponse(
                    {"detail": "Audio upload length is invalid"},
                    status_code=status.HTTP_400_BAD_REQUEST,
                )(scope, receive, send)
                return
            if declared > MAX_REQUEST_BYTES:
                await JSONResponse(
                    {"detail": UPLOAD_TOO_LARGE},
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                )(scope, receive, send)
                return

        received = 0
        response_started = False

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body") or b"")
                if received > MAX_REQUEST_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=UPLOAD_TOO_LARGE,
                    )
            return message

        async def send_wrapper(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, send_wrapper)
        except HTTPException as exc:
            if response_started:
                raise
            await JSONResponse({"detail": exc.detail}, status_code=exc.status_code)(scope, receive, send)


app.add_middleware(AnalyzeGuardMiddleware)


def worker_authorized(authorization: str | None) -> bool:
    expected = worker_credential()
    if not expected:
        return False
    if not authorization or not authorization.startswith("Bearer "):
        return False
    provided = authorization.removeprefix("Bearer ").strip()
    if len(provided) != len(expected):
        return False
    return hmac.compare_digest(provided, expected)


@app.post("/analyze", response_model=AnalysisResponse)
async def analyze_audio(
    file: UploadFile = File(...),
    authorization: str | None = Header(default=None),
) -> AnalysisResponse:
    if not worker_credential():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Audio measurement credential is not configured",
        )
    if not worker_authorized(authorization):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Audio measurement requires a worker credential",
        )
    if not upload_media_type_allowed(file.content_type, file.filename):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported audio media type",
        )

    suffix = Path(file.filename or "audio.wav").suffix or ".wav"
    tmp_path: Path | None = None

    try:
        uploaded_bytes = 0
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp_path = Path(tmp.name)
            while chunk := await file.read(UPLOAD_CHUNK_BYTES):
                uploaded_bytes += len(chunk)
                if uploaded_bytes > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=UPLOAD_TOO_LARGE,
                    )
                tmp.write(chunk)

        if uploaded_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Audio upload is empty",
            )

        measured = await asyncio.to_thread(
            run_bounded_measurement,
            tmp_path,
            MAX_ANALYSIS_SECONDS,
            ANALYSIS_TIMEOUT_SECONDS,
        )
        return AnalysisResponse(
            filename=file.filename or "uploaded-audio",
            sample_rate=int(measured["sample_rate"]),
            duration_seconds=float(measured["duration_seconds"]),
            metrics=measured["metrics"],
        )
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)
