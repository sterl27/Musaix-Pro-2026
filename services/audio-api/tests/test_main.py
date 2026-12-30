import io
import sys
import wave
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from main import app  # noqa: E402

client = TestClient(app)
WORKER_KEY = "worker-secret"
AUTH = {"Authorization": f"Bearer {WORKER_KEY}"}


@pytest.fixture(autouse=True)
def worker_credential(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MUSAIX_AUDIO_API_KEY", WORKER_KEY)


def _sine_wav(seconds: float = 1.0, sr: int = 22050) -> bytes:
    t = np.linspace(0, seconds, int(sr * seconds), endpoint=False)
    samples = (0.4 * np.sin(2 * np.pi * 440 * t) * 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sr)
        wav.writeframes(samples.tobytes())
    return buf.getvalue()


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200


def test_analyze_valid_wav() -> None:
    response = client.post(
        "/analyze",
        files={"file": ("tone.wav", _sine_wav(), "audio/wav")},
        headers=AUTH,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["filename"] == "tone.wav"
    assert body["duration_seconds"] > 0.9


def test_analyze_rejects_non_audio_media_type() -> None:
    response = client.post(
        "/analyze",
        files={"file": ("notes.txt", b"hello", "text/plain")},
        headers=AUTH,
    )
    assert response.status_code == 415


def test_analyze_accepts_stored_wav_with_generic_media_type() -> None:
    response = client.post(
        "/analyze",
        files={"file": ("tone.wav", _sine_wav(), "application/octet-stream")},
        headers=AUTH,
    )
    assert response.status_code == 200
    assert response.json()["duration_seconds"] > 0.9


def test_analyze_rejects_undecodable_audio() -> None:
    response = client.post(
        "/analyze",
        files={"file": ("fake.wav", b"not really audio" * 64, "audio/wav")},
        headers=AUTH,
    )
    assert response.status_code == 400


def test_analyze_rejects_empty_upload() -> None:
    response = client.post(
        "/analyze",
        files={"file": ("empty.wav", b"", "audio/wav")},
        headers=AUTH,
    )
    assert response.status_code == 400


def test_analyze_rejects_missing_worker_credential() -> None:
    response = client.post("/analyze", files={"file": ("tone.wav", _sine_wav(), "audio/wav")})
    assert response.status_code == 401


def test_analyze_rejects_unconfigured_worker_credential(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MUSAIX_AUDIO_API_KEY", raising=False)
    response = client.post(
        "/analyze",
        files={"file": ("tone.wav", _sine_wav(), "audio/wav")},
        headers=AUTH,
    )
    assert response.status_code == 503


def test_analyze_stops_measurement_when_the_worker_deadline_expires(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("main.ANALYSIS_TIMEOUT_SECONDS", 0.01)
    response = client.post(
        "/analyze",
        files={"file": ("tone.wav", _sine_wav(), "audio/wav")},
        headers=AUTH,
    )
    assert response.status_code == 504


def test_analyze_rejects_a_decode_that_exceeds_the_memory_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("main.MAX_DECODED_BYTES", 16)
    response = client.post(
        "/analyze",
        files={"file": ("tone.wav", _sine_wav(), "audio/wav")},
        headers=AUTH,
    )
    assert response.status_code == 413
    assert "memory limit" in response.json()["detail"]


def test_analyze_rejects_an_oversized_content_length_before_reading_the_body(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("main.MAX_REQUEST_BYTES", 32)
    response = client.post(
        "/analyze",
        files={"file": ("tone.wav", _sine_wav(), "audio/wav")},
        headers=AUTH,
    )
    assert response.status_code == 413


def test_analyze_rejects_audio_longer_than_the_duration_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("main.MAX_ANALYSIS_SECONDS", 0.4)
    response = client.post(
        "/analyze",
        files={"file": ("tone.wav", _sine_wav(seconds=1.0), "audio/wav")},
        headers=AUTH,
    )
    assert response.status_code == 413
