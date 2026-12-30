"""GPU models, loaded once and kept warm between jobs.

- Stems: Demucs htdemucs_ft (4 stems) through python-audio-separator.
- Lyrics: Whisper large-v3 through Hugging Face transformers, on the vocal stem.
- Similarity: LAION CLAP (music checkpoint) audio embeddings.

All three run locally on the RTX 4070 Super (12 GB holds them together in fp16).
Model weights download once to the Hugging Face / audio-separator caches.
"""

from __future__ import annotations

import logging
from pathlib import Path

import numpy as np

log = logging.getLogger("musaix_worker")


def pick_device(pref: str = "auto") -> str:
    if pref in {"cpu", "cuda"}:
        return pref
    try:
        import torch

        return "cuda" if torch.cuda.is_available() else "cpu"
    except Exception:
        return "cpu"


def gpu_name() -> str | None:
    try:
        import torch

        return torch.cuda.get_device_name(0) if torch.cuda.is_available() else None
    except Exception:
        return None


# ---------------------------------------------------------------- stems


class StemSeparator:
    STEM_KEYS = ("vocals", "drums", "bass", "other")

    def __init__(self, model_file: str, model_dir: Path):
        self.model_file = model_file
        self.model_dir = model_dir
        self.work_dir = model_dir.parent / "stems-work"
        self._sep = None

    def _load(self):
        from audio_separator.separator import Separator  # heavy import, only when needed

        if self._sep is None:
            self.work_dir.mkdir(parents=True, exist_ok=True)
            self._sep = Separator(
                output_dir=str(self.work_dir),
                output_format="WAV",
                model_file_dir=str(self.model_dir),
                use_soundfile=True,  # write WAV stems without needing ffmpeg
                log_level=logging.WARNING,
            )
            self._sep.load_model(model_filename=self.model_file)
        return self._sep

    def separate(self, audio: Path, out_dir: Path) -> dict[str, Path]:
        """Writes vocals/drums/bass/other WAVs into out_dir and returns their paths."""
        import uuid

        out_dir.mkdir(parents=True, exist_ok=True)
        sep = self._load()
        tag = uuid.uuid4().hex[:8]
        names = {key.capitalize(): f"{tag}_{key}" for key in self.STEM_KEYS}
        sep.separate(str(audio), custom_output_names=names)
        stems: dict[str, Path] = {}
        for key in self.STEM_KEYS:
            src = self.work_dir / f"{tag}_{key}.wav"
            if src.exists():
                dest = out_dir / f"{key}.wav"
                src.replace(dest)
                stems[key] = dest
        if not stems:
            raise RuntimeError(f"{self.model_file} produced no stems")
        return stems


# ---------------------------------------------------------------- lyrics


class Transcriber:
    def __init__(self, model_id: str, device: str):
        self.model_id = model_id
        self.device = device
        self._pipe = None

    def _load(self):
        if self._pipe is None:
            import torch
            from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor, pipeline

            dtype = torch.float16 if self.device == "cuda" else torch.float32
            model = AutoModelForSpeechSeq2Seq.from_pretrained(
                self.model_id, dtype=dtype, low_cpu_mem_usage=True, use_safetensors=True
            ).to(self.device)
            processor = AutoProcessor.from_pretrained(self.model_id)
            self._pipe = pipeline(
                "automatic-speech-recognition",
                model=model,
                tokenizer=processor.tokenizer,
                feature_extractor=processor.feature_extractor,
                dtype=dtype,
                device=self.device,
                chunk_length_s=30,
                batch_size=8 if self.device == "cuda" else 1,
            )
        return self._pipe

    def transcribe(self, vocals: np.ndarray, sr: int) -> dict:
        import librosa

        pipe = self._load()
        audio = librosa.resample(vocals, orig_sr=sr, target_sr=16000) if sr != 16000 else vocals
        out = pipe(
            {"raw": audio.astype(np.float32), "sampling_rate": 16000},
            return_timestamps=True,
            generate_kwargs={"task": "transcribe"},
        )
        chunks = out.get("chunks") or []
        lines = []
        last = None
        for c in chunks:
            text = (c.get("text") or "").strip()
            if not text or text == last:  # drop Whisper's repeated-line loops
                continue
            last = text
            ts = c.get("timestamp") or (None, None)
            lines.append({"start": ts[0], "end": ts[1], "text": text})
        text = "\n".join(line["text"] for line in lines) or (out.get("text") or "").strip()
        return {
            "text": text,
            "lines": lines[:400],
            "model": self.model_id,
            "source": "vocal-stem",
            "word_count": len(text.split()),
        }


# ---------------------------------------------------------------- embeddings


class Embedder:
    SR = 48000

    def __init__(self, model_id: str, device: str):
        self.model_id = model_id
        self.device = device
        self._model = None
        self._proc = None

    def _load(self):
        if self._model is None:
            from transformers import ClapFeatureExtractor, ClapModel

            self._model = ClapModel.from_pretrained(self.model_id).to(self.device).eval()
            self._proc = ClapFeatureExtractor.from_pretrained(self.model_id)
        return self._model, self._proc

    def embed(self, y: np.ndarray, sr: int, windows: int = 12, seconds: float = 10.0) -> list[float]:
        """Mean of unit-normalized CLAP embeddings over up to `windows` 10-second slices."""
        import librosa
        import torch

        model, proc = self._load()
        y48 = librosa.resample(y, orig_sr=sr, target_sr=self.SR) if sr != self.SR else y
        win = int(seconds * self.SR)
        if len(y48) <= win:
            slices = [y48]
        else:
            starts = np.linspace(0, len(y48) - win, num=min(windows, max(1, len(y48) // win)))
            slices = [y48[int(s) : int(s) + win] for s in starts]
        batch = [s.astype(np.float32) for s in slices]
        inputs = proc(batch, sampling_rate=self.SR, return_tensors="pt")
        inputs = {k: v.to(self.device) for k, v in inputs.items() if k in ("input_features", "is_longer")}
        with torch.no_grad():
            out = model.get_audio_features(**inputs)
        # transformers 5 returns an output object whose pooler_output is the projected embedding;
        # transformers 4 returned the tensor itself.
        emb = getattr(out, "pooler_output", out)
        emb = torch.nn.functional.normalize(emb.float(), dim=-1).mean(dim=0)
        emb = torch.nn.functional.normalize(emb, dim=-1)
        return [round(float(v), 6) for v in emb.cpu().numpy()]
