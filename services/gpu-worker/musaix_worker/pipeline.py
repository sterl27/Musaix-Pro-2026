"""One full analysis of one audio file. Used by the job loop and by `analyze-file`."""

from __future__ import annotations

import hashlib
import logging
import shutil
import tempfile
import time
from pathlib import Path
from typing import Callable

import numpy as np

from . import ANALYZER, __version__
from . import analysis as A
from .config import Settings
from .models import Embedder, StemSeparator, Transcriber, gpu_name, pick_device
from .similar import cosine_top

log = logging.getLogger("musaix_worker")

Progress = Callable[[int, str], None]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


class Engine:
    """Holds the GPU models so they load once per worker process."""

    def __init__(self, settings: Settings):
        self.s = settings
        self.device = pick_device(settings.device)
        self.stems = StemSeparator(settings.stem_model, settings.data_dir / "separator-models")
        self.transcriber = Transcriber(settings.whisper_model, self.device)
        self.embedder = Embedder(settings.clap_model, self.device)

    def analyze(
        self,
        audio: Path,
        progress: Progress = lambda pct, step: None,
        catalog: list[dict] | None = None,
        skip: set[str] | None = None,
    ) -> dict:
        """Returns {features, limitations, timings}. `skip` can hold: stems, lyrics, embedding."""
        skip = skip or set()
        timings: dict[str, float] = {}
        limitations: list[str] = []

        def timed(name: str):
            class _T:
                def __enter__(self_inner):
                    self_inner.t = time.perf_counter()

                def __exit__(self_inner, *exc):
                    timings[name] = round(time.perf_counter() - self_inner.t, 2)
                    return False

            return _T()

        content_hash = sha256_file(audio)
        work = Path(tempfile.mkdtemp(prefix="musaix-", dir=self.s.cache_dir if self.s.cache_dir.exists() else None))
        try:
            progress(5, "loading audio")
            with timed("load"):
                mix, sr = A.load_mono(audio, sr=44100)
                stereo, sr_full = A.load_stereo(audio)
            duration = round(len(mix) / sr, 2)

            stems: dict[str, Path] = {}
            if "stems" not in skip:
                progress(10, "separating stems on GPU")
                try:
                    with timed("stems"):
                        stems = self.stems.separate(audio, work / "stems")
                except Exception as e:  # keep going on the full mix
                    log.warning("Stem separation failed: %s", e)
                    limitations.append(f"Stem separation failed ({type(e).__name__}); tempo and key measured on the full mix.")
            else:
                limitations.append("Stems skipped; tempo and key measured on the full mix.")

            def stem(name: str) -> np.ndarray | None:
                p = stems.get(name)
                if not p:
                    return None
                y, _ = A.load_mono(p, sr=sr)
                return y

            drums, bass, other, vocals = stem("drums"), stem("bass"), stem("other"), stem("vocals")

            progress(40, "tempo")
            with timed("tempo"):
                tempo = None
                if self.s.use_beat_this:
                    tempo = A.tempo_beat_this(stems.get("drums") or audio, self.device)
                if tempo is None:
                    tempo = A.tempo_from_audio(drums if drums is not None else mix, sr)
                tempo["tempo_source"] = "drum stem" if drums is not None else "full mix"

            progress(48, "key")
            with timed("key"):
                if bass is not None and other is not None:
                    n = min(len(bass), len(other))
                    harmonic = other[:n] + 0.6 * bass[:n]
                    key = A.key_from_audio(harmonic, sr, already_harmonic=False)
                    key["key_source"] = "bass + other stems"
                else:
                    key = A.key_from_audio(mix, sr)
                    key["key_source"] = "full mix"

            progress(55, "loudness")
            with timed("loudness"):
                loud = A.loudness(stereo, sr_full)

            progress(60, "sections")
            with timed("sections"):
                secs = A.sections(mix, sr)

            lyrics: dict = {"text": "", "instrumental": None}
            if vocals is not None:
                presence = A.vocal_activity(vocals, mix, sr)
                lyrics["vocal_presence"] = presence
                if presence < 0.05:
                    lyrics["instrumental"] = True
                elif "lyrics" not in skip:
                    progress(65, "transcribing vocals on GPU")
                    try:
                        with timed("lyrics"):
                            lyrics.update(self.transcriber.transcribe(vocals, sr))
                        lyrics["instrumental"] = False
                        limitations.append("Lyrics are a machine transcript of the vocal stem; proofread before publishing.")
                    except Exception as e:
                        log.warning("Transcription failed: %s", e)
                        limitations.append(f"Lyrics transcription failed ({type(e).__name__}).")
            else:
                limitations.append("No vocal stem, so lyrics were not transcribed.")

            embedding: list[float] = []
            similar: list[dict] = []
            if "embedding" not in skip:
                progress(85, "sound-alike search")
                try:
                    with timed("embedding"):
                        embedding = self.embedder.embed(mix, sr)
                    similar = cosine_top(embedding, catalog or [], k=8, exclude_hash=content_hash)
                except Exception as e:
                    log.warning("Embedding failed: %s", e)
                    limitations.append(f"Sound-alike search failed ({type(e).__name__}).")

            if tempo.get("tempo_confidence", 1) < 0.4:
                limitations.append("Tempo confidence is low; check the half/double-time alternatives.")
            if key.get("key_confidence", 1) < 0.25:
                limitations.append("Key confidence is low (modal, atonal or heavily percussive material).")

            features = {
                "duration_sec": duration,
                **tempo,
                **key,
                **loud,
                "sections": secs,
                "loudest_section": max(secs, key=lambda s: s["energy"])["index"] if secs else None,
                "lyrics": lyrics,
                "similar": similar,
                "clap_embedding": embedding,
                "stems_model": self.s.stem_model if stems else None,
                "device": self.device,
                "gpu": gpu_name(),
                "analyzer": ANALYZER,
                "analyzer_version": __version__,
            }
            progress(95, "saving")
            return {"features": features, "limitations": limitations, "timings": timings, "content_hash": content_hash}
        finally:
            shutil.rmtree(work, ignore_errors=True)


def summary(features: dict) -> dict:
    """The short version stored on the job row (no embedding, no full lyrics)."""
    keys = (
        "duration_sec",
        "tempo_bpm",
        "tempo_confidence",
        "tempo_alternatives",
        "tempo_source",
        "key",
        "key_confidence",
        "key_alternatives",
        "loudness_lufs",
        "true_peak_dbtp",
        "loudness_range_lu",
        "clipped_samples",
        "loudest_section",
        "gpu",
    )
    out = {k: features.get(k) for k in keys}
    lyr = features.get("lyrics") or {}
    out["instrumental"] = lyr.get("instrumental")
    out["lyrics_first_lines"] = "\n".join((lyr.get("text") or "").splitlines()[:4])
    out["similar"] = (features.get("similar") or [])[:5]
    return out
