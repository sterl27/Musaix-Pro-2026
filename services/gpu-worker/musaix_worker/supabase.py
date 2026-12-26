"""Tiny Supabase REST + Storage client for the worker.

The worker uses the service role key, because the live jobs table has no user UPDATE policy:
only a trusted worker may move a job to processing/completed/failed. Every query below is
pinned to the one owner id from .env, so the worker never touches anyone else's rows.
The PC only makes outgoing HTTPS requests; nothing on it is exposed to the internet.
"""

from __future__ import annotations

import json
import mimetypes
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests

from .config import Settings

TIMEOUT = 60

AUDIO_MIME = {
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
    ".flac": "audio/flac",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".aac": "audio/aac",
    ".ogg": "audio/ogg",
}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class SupabaseError(RuntimeError):
    pass


class Supabase:
    def __init__(self, settings: Settings, session: requests.Session | None = None):
        settings.require_supabase()
        self.s = settings
        self.http = session or requests.Session()
        self.http.headers.update(
            {
                "apikey": settings.service_role_key,
                "Authorization": f"Bearer {settings.service_role_key}",
            }
        )
        self.owner = settings.owner_user_id

    # ---------- REST ----------
    def _rest(self, method: str, path: str, *, body: Any = None, prefer: str | None = None) -> Any:
        headers = {"Content-Type": "application/json"}
        if prefer:
            headers["Prefer"] = prefer
        res = self.http.request(
            method,
            f"{self.s.supabase_url}/rest/v1/{path}",
            data=json.dumps(body) if body is not None else None,
            headers=headers,
            timeout=TIMEOUT,
        )
        if res.status_code >= 300:
            raise SupabaseError(f"{method} {path.split('?')[0]} -> {res.status_code}: {res.text[:300]}")
        return res.json() if res.text else None

    def select(self, table: str, query: str) -> list[dict]:
        return self._rest("GET", f"{table}?{query}") or []

    def insert(self, table: str, row: dict, *, upsert_on: str | None = None) -> list[dict]:
        path = table
        prefer = "return=representation"
        if upsert_on:
            path += f"?on_conflict={upsert_on}"
            prefer += ",resolution=merge-duplicates"
        return self._rest("POST", path, body=row, prefer=prefer) or []

    def update(self, table: str, filters: str, patch: dict) -> list[dict]:
        return self._rest("PATCH", f"{table}?{filters}", body=patch, prefer="return=representation") or []

    # ---------- jobs ----------
    def next_queued_jobs(self, limit: int = 5) -> list[dict]:
        return self.select(
            "musaix_analysis_jobs",
            f"select=id,track_id,input_path,created_at&user_id=eq.{self.owner}"
            f"&status=eq.queued&order=created_at.asc&limit={limit}",
        )

    def claim(self, job_id: str) -> dict | None:
        """Atomically moves one queued job to processing. Returns None if another worker got it first."""
        rows = self.update(
            "musaix_analysis_jobs",
            f"id=eq.{job_id}&user_id=eq.{self.owner}&status=eq.queued",
            {
                "status": "processing",
                "progress": 2,
                "started_at": now_iso(),
                "updated_at": now_iso(),
                "worker_region": self.s.worker_name,
            },
        )
        return rows[0] if rows else None

    def progress(self, job_id: str, pct: int) -> None:
        self.update(
            "musaix_analysis_jobs",
            f"id=eq.{job_id}&user_id=eq.{self.owner}",
            {"progress": max(0, min(99, int(pct))), "updated_at": now_iso()},
        )

    def complete(self, job_id: str, result: dict) -> None:
        self.update(
            "musaix_analysis_jobs",
            f"id=eq.{job_id}&user_id=eq.{self.owner}",
            {
                "status": "completed",
                "progress": 100,
                "result": result,
                "error_message": None,
                "completed_at": now_iso(),
                "updated_at": now_iso(),
            },
        )

    def fail(self, job_id: str, message: str) -> None:
        self.update(
            "musaix_analysis_jobs",
            f"id=eq.{job_id}&user_id=eq.{self.owner}",
            {
                "status": "failed",
                "error_message": message[:1000],
                "completed_at": now_iso(),
                "updated_at": now_iso(),
            },
        )

    def requeue_stale(self, older_than_iso: str) -> int:
        """Puts this worker's jobs that were left processing (e.g. PC restarted) back in the queue."""
        rows = self.update(
            "musaix_analysis_jobs",
            f"user_id=eq.{self.owner}&status=eq.processing&worker_region=eq.{quote(self.s.worker_name)}"
            f"&started_at=lt.{quote(older_than_iso)}",
            {"status": "queued", "progress": 0, "started_at": None, "updated_at": now_iso()},
        )
        return len(rows)

    # ---------- tracks & analyses ----------
    def track(self, track_id: str) -> dict | None:
        rows = self.select(
            "musaix_tracks",
            f"select=id,title,status,metadata,audio_path&user_id=eq.{self.owner}&id=eq.{track_id}",
        )
        return rows[0] if rows else None

    def update_track(self, track_id: str, patch: dict) -> None:
        patch = {**patch, "updated_at": now_iso()}
        self.update("musaix_tracks", f"id=eq.{track_id}&user_id=eq.{self.owner}", patch)

    def create_track(self, title: str, audio_path: str, metadata: dict) -> dict:
        rows = self.insert(
            "musaix_tracks",
            {
                "user_id": self.owner,
                "title": title,
                "artist": "s73rl",
                "source_type": "upload",
                "status": "uploaded",
                "audio_path": audio_path,
                "metadata": metadata,
            },
        )
        return rows[0]

    def queue_job(self, track_id: str, input_path: str) -> dict:
        rows = self.insert(
            "musaix_analysis_jobs",
            {
                "user_id": self.owner,
                "track_id": track_id,
                "status": "queued",
                "progress": 0,
                "input_path": input_path,
            },
        )
        return rows[0]

    def save_analysis(self, row: dict) -> dict:
        rows = self.insert(
            "musaix_mir_analyses",
            row,
            upsert_on="track_id,analyzer,analyzer_version,audio_content_hash",
        )
        return rows[0]

    def owner_tracks(self) -> list[dict]:
        return self.select(
            "musaix_tracks",
            f"select=id,title&user_id=eq.{self.owner}&order=created_at.desc&limit=1000",
        )

    def past_embeddings(self, analyzer: str) -> list[dict]:
        """CLAP embeddings of the owner's earlier GPU analyses: [{track_id, title, embedding, hash}]."""
        tracks = {t["id"]: t["title"] for t in self.owner_tracks()}
        if not tracks:
            return []
        out: list[dict] = []
        ids = list(tracks)
        for i in range(0, len(ids), 100):
            chunk = ",".join(ids[i : i + 100])
            rows = self.select(
                "musaix_mir_analyses",
                f"select=track_id,audio_content_hash,emb:features->clap_embedding,created_at"
                f"&analyzer=eq.{analyzer}&track_id=in.({chunk})&order=created_at.desc",
            )
            seen: set[str] = set()
            for r in rows:
                if r["track_id"] in seen or not isinstance(r.get("emb"), list):
                    continue
                seen.add(r["track_id"])
                out.append(
                    {
                        "track_id": r["track_id"],
                        "title": tracks.get(r["track_id"], ""),
                        "embedding": r["emb"],
                        "hash": r.get("audio_content_hash"),
                    }
                )
        return out

    # ---------- storage ----------
    def _object_url(self, path: str) -> str:
        return f"{self.s.supabase_url}/storage/v1/object/{self.s.bucket}/{quote(path, safe='/')}"

    def check_owned_path(self, path: str) -> None:
        if not path.startswith(f"{self.owner}/") or ".." in path.split("/"):
            raise SupabaseError("Refusing an audio path outside your own folder.")

    def download(self, path: str, dest: Path) -> Path:
        self.check_owned_path(path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        with self.http.get(self._object_url(path), stream=True, timeout=TIMEOUT) as res:
            if res.status_code >= 300:
                raise SupabaseError(f"Download failed ({res.status_code}): {res.text[:200]}")
            with open(dest, "wb") as fh:
                for chunk in res.iter_content(1 << 20):
                    fh.write(chunk)
        return dest

    def upload(self, path: str, file: Path) -> None:
        self.check_owned_path(path)
        mime = AUDIO_MIME.get(file.suffix.lower()) or mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        with open(file, "rb") as fh:
            res = self.http.post(
                self._object_url(path),
                data=fh,
                headers={"Content-Type": mime, "x-upsert": "false"},
                timeout=600,
            )
        if res.status_code >= 300 and "already exists" not in res.text.lower():
            raise SupabaseError(f"Upload failed ({res.status_code}): {res.text[:200]}")
