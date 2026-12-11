"""CPU tests for the signal analysis, on synthetic audio with known answers."""

import numpy as np
import pytest

from musaix_worker import analysis as A

SR = 22050


def click_track(bpm: float, seconds: float = 30.0, sr: int = SR) -> np.ndarray:
    y = np.zeros(int(seconds * sr), dtype=np.float32)
    period = 60.0 / bpm
    t = 0.0
    burst = (np.random.default_rng(0).standard_normal(400) * np.hanning(400)).astype(np.float32)
    while t < seconds - 0.05:
        i = int(t * sr)
        y[i : i + 400] += burst
        t += period
    return y


@pytest.mark.parametrize("bpm", [90.0, 128.0, 140.0])
def test_tempo_matches_click_track(bpm):
    out = A.tempo_from_audio(click_track(bpm), SR)
    got = out["tempo_bpm"]
    # Accept the exact tempo or its half/double reading, which the result lists as alternatives.
    candidates = [got] + out["tempo_alternatives"]
    assert any(abs(c - bpm) / bpm < 0.02 for c in candidates), out
    assert 0 <= out["tempo_confidence"] <= 1


def chord(notes_hz, seconds=8.0, sr=SR):
    t = np.arange(int(seconds * sr)) / sr
    y = sum(np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t) for f in notes_hz)
    return (y / len(notes_hz) * 0.3).astype(np.float32)


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def progression(root_midi, minor, sr=SR):
    third = 3 if minor else 4
    tonic = [root_midi, root_midi + third, root_midi + 7]
    four = [root_midi + 5, root_midi + 5 + third, root_midi + 12]
    five = [root_midi + 7, root_midi + 11, root_midi + 14]
    parts = [chord([midi(n) for n in c], 2.0, sr) for c in (tonic, four, five, tonic, tonic)]
    return np.concatenate(parts)


@pytest.mark.parametrize(
    "root,minor,expected",
    [(60, False, "C major"), (65, True, "F minor"), (67, False, "G major"), (57, True, "A minor")],
)
def test_key_detection(root, minor, expected):
    out = A.key_from_audio(progression(root, minor), SR, already_harmonic=True)
    assert out["key"] == expected, out
    assert len(out["key_alternatives"]) == 3


def test_loudness_of_full_scale_sine():
    sr = 48000
    t = np.arange(sr * 10) / sr
    y = (0.5 * np.sin(2 * np.pi * 1000 * t)).astype(np.float32)
    stereo = np.stack([y, y])
    out = A.loudness(stereo, sr)
    # A 1 kHz sine at -6 dBFS on both channels reads about -6 LUFS (BS.1770 reference: -3.01 per channel + 3).
    assert out["loudness_lufs"] == pytest.approx(-6.0, abs=0.7)
    assert out["true_peak_dbtp"] == pytest.approx(-6.0, abs=0.3)
    assert out["clipped_samples"] == 0


def test_loudness_flags_clipping():
    sr = 48000
    y = np.clip(np.sin(2 * np.pi * 100 * np.arange(sr * 4) / sr) * 2, -1, 1).astype(np.float32)
    out = A.loudness(np.stack([y, y]), sr)
    assert out["clipped_samples"] > 0
    assert out["true_peak_dbtp"] >= -0.1


def test_sections_cover_song():
    quiet = chord([midi(60)], 30.0) * 0.1
    loud = click_track(120, 30.0) + chord([midi(67), midi(71)], 30.0)
    y = np.concatenate([quiet, loud])
    secs = A.sections(y, SR)
    assert secs[0]["start"] == 0.0
    assert secs[-1]["end"] == pytest.approx(len(y) / SR, abs=0.1)
    assert max(s["energy"] for s in secs) == 1.0
    # The loudest section is in the second half.
    loudest = max(secs, key=lambda s: s["energy"])
    assert loudest["start"] >= 25


def test_vocal_activity_ignores_bleed():
    mix = chord([midi(60), midi(64)], 10.0)
    bleed = mix * 0.02
    assert A.vocal_activity(bleed, mix, SR) < 0.05
    assert A.vocal_activity(mix * 0.8, mix, SR) > 0.9


def test_tempo_with_sustained_chords_underneath():
    sr = 44100
    t = np.arange(sr * 40) / sr
    y = 0.2 * np.sin(2 * np.pi * 174.6 * t) + 0.15 * np.sin(2 * np.pi * 207.7 * t)
    for b in np.arange(0, 40, 60 / 128):
        i = int(b * sr)
        y[i : i + 300] += np.hanning(300) * 0.6
    out = A.tempo_from_audio(y.astype(np.float32), sr)
    assert abs(out["tempo_bpm"] - 128) < 0.5 or any(abs(a - 128) < 2 for a in out["tempo_alternatives"]), out


def test_flat_audio_is_not_confident():
    sr = 22050
    t = np.arange(sr * 20) / sr
    y = (0.3 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)
    out = A.tempo_from_audio(y, sr)
    assert out["tempo_confidence"] < 0.4, out
