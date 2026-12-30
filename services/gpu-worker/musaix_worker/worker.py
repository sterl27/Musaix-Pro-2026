"""The job loop: poll the Supabase queue, run jobs on the GPU, post results back.

Also watches an optional drop folder: a new audio file there is uploaded to your private
`musaix-audio` bucket, gets a Musaix track and a queued job, and is analyzed right away.
"""

from __future__ import annotations

import json
import logging
import re
import shutil
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import ANALYZER, __version__
from .config import Settings
from .pipeline import Engine, sha256_file, summary
from .similar import load_library
from .supabase import AUDIO_MIME, Supabase

log = logging.getLogger("musaix_worker")

MAX_UPLOAD_BYTES = 100 * 1024 * 1024  # the bucket's limit


def _safe_name(name: str) -> str:
    stem = re.sub(r"[^A-Za-z0-9._ -]+", "", name).strip().replace(" ", "_")
    return stem[:80] or "track"


class Worker:
    def __init__(self, settings: Settings, db: Supabase | None = None, engine: Engine | None = None):
        self.s = settings
        self.db = db or Supabase(settings)
        self.engine = engine or Engine(settings)
        self.s.cache_dir.mkdir(parents=True, exist_ok=True)
        self.local_files: dict[str, Path] = {}  # input_path -> local file (drop folder uploads)
        self.state_file = self.s.data_dir / "drop-state.json"
        self.seen: dict[str, str] = self._load_state()

    # ---------- drop folder ----------
    def _load_state(self) -> dict[str, str]:
        try:
            return json.loads(self.state_file.read_text())
        except Exception:
            return {}

    def _save_state(self) -> None:
        self.state_file.parent.mkdir(parents=True, exist_ok=True)
        self.state_file.write_text(json.dumps(self.seen, indent=1))

    def scan_drop_folder(self) -> int:
        folder = self.s.drop_folder
        if not folder:
            return 0
        folder.mkdir(parents=True, exist_ok=True)
        done_dir = folder / "analyzed"
        added = 0
        for f in sorted(folder.iterdir()):
            if not f.is_file() or f.suffix.lower() not in AUDIO_MIME:
                continue
            # Wait until the file has stopped growing (still being exported or copied).
            size1 = f.stat().st_size
            time.sleep(1.5)
            if not f.exists() or f.stat().st_size != size1 or size1 == 0:
                continue
            digest = sha256_file(f)
            if digest in self.seen:
                continue
            if size1 > MAX_UPLOAD_BYTES:
                log.error("%s is over 100 MB; export it as FLAC or MP3 and drop it again.", f.name)
                rejected = folder / "too-large"
                rejected.mkdir(exist_ok=True)
                shutil.move(str(f), rejected / f.name)
                continue
            path = f"{self.s.owner_user_id}/drop/{digest[:16]}-{_safe_name(f.name)}"
            log.info("Uploading %s to your private bucket", f.name)
            self.db.upload(path, f)
            track = self.db.create_track(
                title=f.stem,
                audio_path=path,
                metadata={"origin": "pc-drop-folder", "original_filename": f.name, "content_hash": digest},
            )
            job = self.db.queue_job(track["id"], path)
            done_dir.mkdir(exist_ok=True)
            target = done_dir / f.name
            if target.exists():
                target = done_dir / f"{f.stem}-{digest[:8]}{f.suffix}"
            shutil.move(str(f), target)
            self.local_files[path] = target
            self.seen[digest] = job["id"]
            self._save_state()
            log.info("Queued %s as track %s (job %s)", f.name, track["id"], job["id"])
            added += 1
        return added

    # ---------- jobs ----------
    def catalog(self) -> list[dict]:
        items = [{"source": "musaix", **e} for e in self.db.past_embeddings(ANALYZER)]
        return items + load_library(self.s.library_index)

    def process(self, job: dict) -> None:
        job_id, track_id, input_path = job["id"], job["track_id"], job["input_path"]
        log.info("Job %s: track %s", job_id, track_id)
        local = self.local_files.get(input_path)
        tmp_audio: Path | None = None
        try:
            self.db.update_track(track_id, {"status": "analyzing"})
            if not local or not local.exists():
                tmp_audio = self.s.cache_dir / f"{job_id}{Path(input_path).suffix or '.wav'}"
                self.db.download(input_path, tmp_audio)
                local = tmp_audio

            last = {"pct": -10}

            def progress(pct: int, step: str) -> None:
                log.info("  %3d%%  %s", pct, step)
                if pct - last["pct"] >= 5:
                    last["pct"] = pct
                    try:
                        self.db.progress(job_id, pct)
                    except Exception as e:  # progress is best-effort
                        log.debug("progress update failed: %s", e)

            catalog = []
            try:
                catalog = [c for c in self.catalog() if c.get("track_id") != track_id]
            except Exception as e:
                log.warning("Could not load past embeddings: %s", e)

            out = self.engine.analyze(local, progress=progress, catalog=catalog)
            f = out["features"]
            saved = self.db.save_analysis(
                {
                    "track_id": track_id,
                    "analysis_job_id": job_id,
                    "analyzer": ANALYZER,
                    "analyzer_version": __version__,
                    "audio_content_hash": out["content_hash"],
                    "features": f,
                    "artifacts": {"timings_sec": out["timings"]},
                    "limitations": out["limitations"],
                }
            )
            patch: dict = {"status": "analyzed", "duration_sec": f.get("duration_sec")}
            if f.get("tempo_bpm"):
                patch["tempo_bpm"] = f["tempo_bpm"]
            if f.get("key"):
                patch["estimated_key"] = f["key"]
            self.db.update_track(track_id, patch)
            self.db.complete(
                job_id,
                {
                    "analyzer": ANALYZER,
                    "analyzer_version": __version__,
                    "analysis_id": saved.get("id"),
                    "summary": summary(f),
                    "limitations": out["limitations"],
                    "timings_sec": out["timings"],
                },
            )
            log.info("Job %s done in %.0fs", job_id, sum(out["timings"].values()))
        except Exception as e:
            log.exception("Job %s failed", job_id)
            msg = f"{type(e).__name__}: {e}"
            try:
                self.db.fail(job_id, msg)
                self.db.update_track(track_id, {"status": "failed"})
            except Exception:
                log.exception("Could not mark job %s failed", job_id)
        finally:
            if tmp_audio is not None:
                tmp_audio.unlink(missing_ok=True)

    def run_once(self) -> int:
        """One poll: scan the drop folder, then claim and run queued jobs. Returns jobs run."""
        try:
            self.scan_drop_folder()
        except Exception:
            log.exception("Drop folder scan failed")
        ran = 0
        for job in self.db.next_queued_jobs():
            claimed = self.db.claim(job["id"])
            if not claimed:
                continue  # another worker took it
            self.process(claimed)
            ran += 1
        return ran

    def run_forever(self) -> None:
        stale = (datetime.now(timezone.utc) - timedelta(minutes=30)).isoformat()
        n = self.db.requeue_stale(stale)
        if n:
            log.info("Put %d unfinished job(s) from an earlier run back in the queue", n)
        log.info(
            "Worker %s ready on %s. Polling every %.0fs%s. Ctrl+C to stop.",
            self.s.worker_name,
            self.engine.device,
            self.s.poll_seconds,
            f", watching {self.s.drop_folder}" if self.s.drop_folder else "",
        )
        idle = 0
        while True:
            try:
                ran = self.run_once()
            except KeyboardInterrupt:
                raise
            except Exception:
                log.exception("Poll failed; retrying")
                ran = 0
            idle = 0 if ran else min(idle + 1, 6)
            # Back off gently while idle (5s, then up to 30s) to keep requests minimal.
            time.sleep(self.s.poll_seconds * (1 + idle))
