"""Model wrappers with fake backends (no downloads, no GPU)."""

import sys
import types
from pathlib import Path

import numpy as np

from musaix_worker.models import StemSeparator, Transcriber


def test_stem_separator_names_and_moves_stems(tmp_path, monkeypatch):
    calls = {}

    class FakeSeparator:
        def __init__(self, output_dir, **kwargs):
            calls["init"] = kwargs
            self.output_dir = Path(output_dir)

        def load_model(self, model_filename):
            calls["model"] = model_filename

        def separate(self, path, custom_output_names=None):
            out = []
            for stem, name in custom_output_names.items():
                p = self.output_dir / f"{name}.wav"
                p.write_bytes(b"RIFF")
                out.append(p.name)
            return out

    mod = types.ModuleType("audio_separator.separator")
    mod.Separator = FakeSeparator
    monkeypatch.setitem(sys.modules, "audio_separator", types.ModuleType("audio_separator"))
    monkeypatch.setitem(sys.modules, "audio_separator.separator", mod)

    sep = StemSeparator("htdemucs_ft.yaml", tmp_path / "models")
    stems = sep.separate(tmp_path / "song.wav", tmp_path / "job")
    assert set(stems) == {"vocals", "drums", "bass", "other"}
    assert all(p.parent == tmp_path / "job" and p.exists() for p in stems.values())
    assert calls["model"] == "htdemucs_ft.yaml"
    assert calls["init"]["use_soundfile"] is True
    assert not list(sep.work_dir.glob("*.wav"))  # nothing left behind


def test_transcriber_drops_repeated_lines():
    t = Transcriber("openai/whisper-large-v3", "cpu")
    seen = {}

    def fake_pipe(inputs, **kwargs):
        seen["sr"] = inputs["sampling_rate"]
        seen["kwargs"] = kwargs
        return {
            "text": "x",
            "chunks": [
                {"text": " Streets too quiet ", "timestamp": (0.0, 2.0)},
                {"text": "Streets too quiet", "timestamp": (2.0, 4.0)},
                {"text": "city sleep", "timestamp": (4.0, 6.0)},
            ],
        }

    t._pipe = fake_pipe
    out = t.transcribe(np.zeros(16000 * 3, dtype=np.float32), 16000)
    assert out["text"] == "Streets too quiet\ncity sleep"
    assert seen["sr"] == 16000 and seen["kwargs"]["return_timestamps"] is True
    assert out["word_count"] == 5
