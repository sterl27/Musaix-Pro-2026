"""Signal analysis that runs on the CPU: tempo, key, loudness and sections.

These run on separated stems when they exist (drums for tempo, bass+other for key),
which is the main accuracy win over analyzing the full mix.
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np

PITCHES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

# Key profiles (index 0 = tonic). Averaging several published profiles is more robust
# across genres than any single one.
PROFILES = {
    "krumhansl": (
        [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
        [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
    ),
    "temperley": (
        [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0],
        [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0],
    ),
    "edma": (  # Faraldo et al., tuned on electronic dance music
        [0.1662, 0.0278, 0.0932, 0.0310, 0.1137, 0.0920, 0.0325, 0.1462, 0.0340, 0.0811, 0.0303, 0.0773],
        [0.1680, 0.0368, 0.0904, 0.1173, 0.0321, 0.0880, 0.0325, 0.1493, 0.0868, 0.0441, 0.0545, 0.0405],
    ),
}


def load_mono(path: Path | str, sr: int = 22050) -> tuple[np.ndarray, int]:
    import librosa

    y, sr = librosa.load(str(path), sr=sr, mono=True)
    return y.astype(np.float32), sr


def load_stereo(path: Path | str) -> tuple[np.ndarray, int]:
    """Returns (channels, samples) at the file's own rate, for loudness."""
    import soundfile as sf

    try:
        data, sr = sf.read(str(path), always_2d=True, dtype="float32")
        return data.T, sr
    except Exception:
        import librosa  # mp3/m4a via audioread/ffmpeg

        y, sr = librosa.load(str(path), sr=None, mono=False)
        if y.ndim == 1:
            y = y[None, :]
        return y.astype(np.float32), sr


# ---------------------------------------------------------------- tempo


def tempo_from_audio(y: np.ndarray, sr: int) -> dict:
    """Tempo with half/double-time alternatives and a confidence score (0..1)."""
    import librosa

    if y.size < sr * 2:
        return {"tempo_bpm": None, "tempo_confidence": 0.0, "tempo_alternatives": [], "tempo_method": "librosa"}
    hop = 512
    onset = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    # Per-window tempo estimates, then a vote.
    local = librosa.feature.tempo(onset_envelope=onset, sr=sr, hop_length=hop, aggregate=None, start_bpm=110)
    local = local[np.isfinite(local) & (local > 0)]
    global_bpm = float(
        librosa.feature.tempo(onset_envelope=onset, sr=sr, hop_length=hop, start_bpm=110)[0]
    )
    if local.size == 0:
        return {"tempo_bpm": round(global_bpm, 2), "tempo_confidence": 0.3, "tempo_alternatives": [], "tempo_method": "librosa"}

    # Refine with the beat grid: median inter-beat interval is more precise than the tempogram bin.
    _, beats = librosa.beat.beat_track(onset_envelope=onset, sr=sr, hop_length=hop, bpm=global_bpm, units="time")
    if len(beats) > 8:
        # A line fit through the beat times averages out the hop-size rounding of single intervals.
        ibi = np.diff(beats)
        med = float(np.median(ibi))
        steady = np.abs(ibi - med) < 0.1 * med
        if steady.mean() > 0.6:
            idx = np.concatenate([[0], np.cumsum(np.round(ibi / med))])
            period = float(np.polyfit(idx, beats, 1)[0])
            refined = 60.0 / period if period > 0 else global_bpm
            if abs(refined - global_bpm) / global_bpm < 0.06:
                global_bpm = refined

    agree = float(np.mean(np.abs(local - global_bpm) / global_bpm < 0.04))
    # How strongly the onsets actually repeat at that period (0..1). A flat onset curve
    # would otherwise "agree" with the prior tempo and look confident.
    env = onset - onset.mean()
    ac = librosa.autocorrelate(env)
    ac = ac / (ac[0] + 1e-9)
    lag = int(round(60.0 * sr / hop / global_bpm))
    salience = float(np.max(ac[max(1, lag - 1) : lag + 2])) if lag + 2 < len(ac) else 0.0
    agree *= float(np.clip(salience * 2.0, 0.0, 1.0))
    # And whether there are real onsets at all (onset strength is in dB-difference units;
    # music sits well above 1, a held tone or silence stays near 0).
    rhythm = float(np.percentile(onset, 99) - np.median(onset))
    agree *= float(np.clip(rhythm / 2.0, 0.0, 1.0))
    alts = sorted({round(global_bpm / 2, 2), round(global_bpm * 2, 2)})
    alts = [a for a in alts if 50 <= a <= 220]
    return {
        "tempo_bpm": round(global_bpm, 2),
        "tempo_confidence": round(agree, 3),
        "tempo_alternatives": alts,
        "tempo_method": "librosa-beat-grid",
    }


def tempo_beat_this(path: Path, device: str) -> dict | None:
    """Optional: the beat_this neural beat tracker (CPJKU), more accurate on hip-hop and trap."""
    try:
        from beat_this.inference import File2Beats  # type: ignore
    except Exception:
        return None
    try:
        f2b = File2Beats(checkpoint_path="final0", device=device, dbn=False)
        beats, downbeats = f2b(str(path))
        beats = np.asarray(beats, dtype=float)
        if beats.size < 8:
            return None
        ibi = np.diff(beats)
        ibi = ibi[(ibi > 0.2) & (ibi < 2.0)]
        bpm = 60.0 / float(np.median(ibi))
        spread = float(np.mean(np.abs(ibi - np.median(ibi)) / np.median(ibi) < 0.05))
        return {
            "tempo_bpm": round(bpm, 2),
            "tempo_confidence": round(spread, 3),
            "tempo_alternatives": [a for a in (round(bpm / 2, 2), round(bpm * 2, 2)) if 50 <= a <= 220],
            "tempo_method": "beat_this",
            "beats_count": int(beats.size),
            "downbeats_count": int(len(downbeats)),
        }
    except Exception:
        return None


# ---------------------------------------------------------------- key


def _profile_matrix(major: list[float], minor: list[float]) -> np.ndarray:
    rows = []
    for mode in (major, minor):
        base = np.asarray(mode, dtype=float)
        for shift in range(12):
            rows.append(np.roll(base, shift))
    m = np.stack(rows)
    m = (m - m.mean(axis=1, keepdims=True)) / m.std(axis=1, keepdims=True)
    return m  # 24 x 12: rows 0-11 major C..B, 12-23 minor C..B


def key_from_chroma(chroma_mean: np.ndarray) -> dict:
    c = np.asarray(chroma_mean, dtype=float)
    if c.std() == 0:
        return {"key": None, "key_confidence": 0.0, "key_alternatives": []}
    c = (c - c.mean()) / c.std()
    scores = np.zeros(24)
    for major, minor in PROFILES.values():
        scores += _profile_matrix(major, minor) @ c / 12.0
    scores /= len(PROFILES)
    order = np.argsort(scores)[::-1]

    def name(i: int) -> str:
        return f"{PITCHES[i % 12]} {'major' if i < 12 else 'minor'}"

    best, second = scores[order[0]], scores[order[1]]
    # Relative major/minor share all notes; a small gap between them is expected, not a doubt.
    conf = float(max(0.0, min(1.0, (best - second) * 4 + max(0.0, best) * 0.5)))
    return {
        "key": name(order[0]),
        "key_confidence": round(conf, 3),
        "key_alternatives": [{"key": name(i), "score": round(float(scores[i]), 3)} for i in order[1:4]],
    }


def key_from_audio(y: np.ndarray, sr: int, already_harmonic: bool = False) -> dict:
    import librosa

    if not already_harmonic:
        y = librosa.effects.harmonic(y, margin=3.0)
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=2048, bins_per_octave=36)
    # Weight frames by energy so quiet tails and noise matter less.
    energy = chroma.sum(axis=0)
    weights = energy / (energy.sum() + 1e-9)
    mean = (chroma * weights).sum(axis=1)
    out = key_from_chroma(mean)
    out["chroma_mean"] = [round(float(v), 4) for v in mean / (mean.max() + 1e-9)]
    return out


# ---------------------------------------------------------------- loudness


def loudness(data: np.ndarray, sr: int) -> dict:
    """Integrated loudness (LUFS, EBU R128 / BS.1770), true peak (dBTP, 4x oversampled), loudness range."""
    import pyloudnorm as pyln
    from scipy.signal import resample_poly

    x = data.T if data.ndim == 2 else data[:, None]  # samples x channels
    out: dict = {}
    meter = pyln.Meter(sr)
    if x.shape[0] >= int(sr * 0.5):
        out["loudness_lufs"] = round(float(meter.integrated_loudness(x)), 2)
    else:
        out["loudness_lufs"] = None

    sample_peak = float(np.max(np.abs(x))) if x.size else 0.0
    out["sample_peak_dbfs"] = round(20 * math.log10(sample_peak), 2) if sample_peak > 0 else None

    # True peak: oversample 4x per channel (limit length to keep it quick).
    tp = 0.0
    for ch in range(x.shape[1]):
        seg = x[:, ch]
        up = resample_poly(seg, 4, 1)
        tp = max(tp, float(np.max(np.abs(up))) if up.size else 0.0)
    out["true_peak_dbtp"] = round(20 * math.log10(tp), 2) if tp > 0 else None

    # Loudness range (EBU Tech 3342 approximation): short-term loudness, 3 s windows every 1 s.
    win, hop = 3 * sr, sr
    st = []
    for start in range(0, max(0, x.shape[0] - win) + 1, hop):
        block = x[start : start + win]
        if block.shape[0] < win:
            break
        val = meter.integrated_loudness(block)
        if np.isfinite(val) and val > -70:
            st.append(val)
    if len(st) >= 3:
        st_arr = np.asarray(st)
        gated = st_arr[st_arr > (10 * np.log10(np.mean(10 ** (st_arr / 10))) - 20)]
        if gated.size >= 2:
            out["loudness_range_lu"] = round(float(np.percentile(gated, 95) - np.percentile(gated, 10)), 2)
    rms = float(np.sqrt(np.mean(x**2))) if x.size else 0.0
    if rms > 0 and sample_peak > 0:
        out["crest_factor_db"] = round(20 * math.log10(sample_peak / rms), 2)
    out["clipped_samples"] = int(np.sum(np.abs(x) >= 0.999))
    return out


# ---------------------------------------------------------------- sections


def sections(y: np.ndarray, sr: int, max_sections: int = 10) -> list[dict]:
    """Section boundaries from timbre + harmony changes, each with its relative energy.

    No verse/chorus names are guessed; sections are numbered and ranked by energy.
    """
    import librosa

    dur = len(y) / sr
    if dur < 20:
        return [{"start": 0.0, "end": round(dur, 2), "energy": 1.0}]
    hop = 1024
    mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=13, hop_length=hop)
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop)
    feat = np.vstack([librosa.util.normalize(mfcc, axis=1), chroma])
    k = int(max(2, min(max_sections, round(dur / 20))))
    bounds = _segment_boundaries(feat, k)
    times = list(librosa.frames_to_time(bounds, sr=sr, hop_length=hop)) + [dur]
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    rms_t = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop)
    # Fold slivers under 1 s into the section before them, so the sections always cover the whole song.
    edges = [float(times[0])]
    for t in times[1:]:
        if float(t) - edges[-1] >= 1 or len(edges) == 1:
            edges.append(float(t))
        else:
            edges[-1] = float(t)
    if len(edges) > 2 and edges[1] - edges[0] < 1:
        del edges[1]
    out = []
    for a, b in zip(edges, edges[1:]):
        mask = (rms_t >= a) & (rms_t < b)
        out.append({"start": round(a, 2), "end": round(b, 2), "rms": float(np.mean(rms[mask])) if mask.any() else 0.0})
    peak = max((s["rms"] for s in out), default=0.0) or 1.0
    for i, s in enumerate(out, 1):
        s["index"] = i
        s["energy"] = round(s.pop("rms") / peak, 3)
    return out


def _segment_boundaries(feat: np.ndarray, k: int, step: int = 4) -> np.ndarray:
    """Start frames of k contiguous sections, by bottom-up (Ward) merging of neighbouring frames.

    Pure numpy, the same idea as librosa.segment.agglomerative, which needs scikit-learn:
    some Windows PCs block scikit-learn's compiled files under Smart App Control.
    """
    from scipy.ndimage import median_filter

    # Smooth over ~2 s so boundaries follow sections, not single hits, then thin the frames.
    smooth = median_filter(feat, size=(1, 9), mode="nearest")
    x = smooth[:, ::step].T.astype(np.float64)
    n = len(x)
    if n <= k:
        return np.arange(n) * step
    means = x.copy()
    counts = np.ones(n)
    starts = np.arange(n)
    while len(means) > k:
        d = means[1:] - means[:-1]
        cost = (counts[1:] * counts[:-1] / (counts[1:] + counts[:-1])) * np.einsum("ij,ij->i", d, d)
        i = int(np.argmin(cost))
        total = counts[i] + counts[i + 1]
        means[i] = (means[i] * counts[i] + means[i + 1] * counts[i + 1]) / total
        counts[i] = total
        means = np.delete(means, i + 1, axis=0)
        counts = np.delete(counts, i + 1)
        starts = np.delete(starts, i + 1)
    return starts * step


def vocal_activity(vocals: np.ndarray, mix: np.ndarray, sr: int) -> float:
    """Share of the song (0..1) where the vocal stem is clearly present in the mix.

    A frame counts when the vocal stem is above -45 dBFS and carries at least ~15% of the mix's level,
    so separation bleed on an instrumental doesn't read as singing.
    """
    import librosa

    if vocals.size == 0 or mix.size == 0:
        return 0.0
    n = min(len(vocals), len(mix))
    rv = librosa.feature.rms(y=vocals[:n], hop_length=1024)[0]
    rm = librosa.feature.rms(y=mix[:n], hop_length=1024)[0]
    active = (rv > 10 ** (-45 / 20)) & (rv > 0.15 * (rm + 1e-9))
    return round(float(np.mean(active)), 3)
