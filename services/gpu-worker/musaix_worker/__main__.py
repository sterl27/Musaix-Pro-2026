"""Command line: python -m musaix_worker <command>

  check                 Show GPU, ffmpeg and Supabase status.
  run                   Start the worker (job queue + drop folder). Ctrl+C to stop.
  once                  Run one poll and exit (handy for testing).
  analyze-file PATH     Analyze a local file on the GPU and print the result. Nothing is uploaded.
  index-library FOLDER  Embed a folder of your finished songs so sound-alikes include them.
"""

from __future__ import annotations

import argparse
import json
import logging
import shutil
import sys
from pathlib import Path

from . import __version__
from .config import load_settings


def _setup_logging(verbose: bool) -> None:
    logging.basicConfig(
        level=logging.DEBUG if verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        datefmt="%H:%M:%S",
    )
    for noisy in ("urllib3", "httpx", "numba", "audio_separator", "transformers"):
        logging.getLogger(noisy).setLevel(logging.WARNING)


def cmd_check(settings) -> int:
    ok = True
    print(f"musaix-worker {__version__}")
    try:
        import torch

        print(f"torch {torch.__version__}, CUDA available: {torch.cuda.is_available()}")
        if torch.cuda.is_available():
            print(f"GPU: {torch.cuda.get_device_name(0)}")
        else:
            print("  ! No CUDA GPU visible. Reinstall torch with the CUDA build (see README).")
            ok = False
    except ImportError:
        print("  ! torch is not installed. Run setup-windows.ps1.")
        ok = False
    print(f"ffmpeg on PATH: {bool(shutil.which('ffmpeg'))}" + ("" if shutil.which("ffmpeg") else "  (needed for MP3/M4A)"))
    for mod in ("librosa", "pyloudnorm", "audio_separator", "transformers"):
        try:
            __import__(mod)
            print(f"{mod}: ok")
        except Exception as e:
            print(f"  ! {mod}: {type(e).__name__}: {e}")
            ok = False
    try:
        import beat_this  # noqa: F401

        print("beat_this: ok (neural tempo)")
    except Exception:
        print("beat_this: not installed (optional; librosa tempo is used)")
    if settings.supabase_url:
        try:
            from .supabase import Supabase

            db = Supabase(settings)
            tracks = db.owner_tracks()
            queued = db.next_queued_jobs(limit=50)
            print(f"Supabase: ok ({len(tracks)} tracks, {len(queued)} queued job(s))")
        except SystemExit as e:
            print(f"  ! {e}")
            ok = False
        except Exception as e:
            print(f"  ! Supabase: {e}")
            ok = False
    else:
        print("  ! SUPABASE_URL not set in .env")
        ok = False
    print(f"Drop folder: {settings.drop_folder or '(off)'}")
    print(f"Data folder: {settings.data_dir}")
    print("All good." if ok else "Fix the lines marked ! above.")
    return 0 if ok else 1


def cmd_analyze_file(settings, path: Path, out: Path | None, quick: bool) -> int:
    from .pipeline import Engine
    from .similar import load_library

    settings.cache_dir.mkdir(parents=True, exist_ok=True)
    engine = Engine(settings)
    skip = {"stems", "lyrics", "embedding"} if quick else set()
    res = engine.analyze(path, progress=lambda p, s: logging.info("%3d%%  %s", p, s), catalog=load_library(settings.library_index), skip=skip)
    res["features"].pop("clap_embedding", None)
    text = json.dumps(res, indent=2, default=str)
    if out:
        out.write_text(text, encoding="utf-8")
        print(f"Wrote {out}")
    else:
        print(text)
    return 0


def cmd_index_library(settings, folder: Path) -> int:
    from .analysis import load_mono
    from .models import Embedder, pick_device
    from .pipeline import sha256_file
    from .similar import load_library, save_library
    from .supabase import AUDIO_MIME

    existing = {e["hash"]: e for e in load_library(settings.library_index)}
    emb = Embedder(settings.clap_model, pick_device(settings.device))
    files = [f for f in sorted(folder.rglob("*")) if f.is_file() and f.suffix.lower() in AUDIO_MIME]
    print(f"{len(files)} audio files in {folder}")
    for i, f in enumerate(files, 1):
        h = sha256_file(f)
        if h in existing:
            continue
        try:
            y, sr = load_mono(f, sr=48000)
            existing[h] = {"title": f.stem, "hash": h, "embedding": emb.embed(y, sr)}
            print(f"[{i}/{len(files)}] {f.name}")
        except Exception as e:
            print(f"[{i}/{len(files)}] skipped {f.name}: {e}")
    save_library(settings.library_index, list(existing.values()))
    print(f"Library index: {len(existing)} songs -> {settings.library_index}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="musaix_worker", description="Musaix GPU worker")
    parser.add_argument("-v", "--verbose", action="store_true")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check")
    sub.add_parser("run")
    sub.add_parser("once")
    a = sub.add_parser("analyze-file")
    a.add_argument("path", type=Path)
    a.add_argument("--out", type=Path)
    a.add_argument("--quick", action="store_true", help="CPU-only measurements: skip stems, lyrics, sound-alikes")
    li = sub.add_parser("index-library")
    li.add_argument("folder", type=Path)
    args = parser.parse_args(argv)

    _setup_logging(args.verbose)
    settings = load_settings()

    if args.cmd == "check":
        return cmd_check(settings)
    if args.cmd == "analyze-file":
        return cmd_analyze_file(settings, args.path, args.out, args.quick)
    if args.cmd == "index-library":
        return cmd_index_library(settings, args.folder)

    from .lock import acquire
    from .worker import Worker

    held = acquire()
    if held is None:
        print("The worker is already running on this PC (another window or the start-with-Windows shortcut).")
        return 0
    worker = Worker(settings)
    if args.cmd == "once":
        n = worker.run_once()
        print(f"Ran {n} job(s).")
        return 0
    try:
        worker.run_forever()
    except KeyboardInterrupt:
        print("Stopped.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
