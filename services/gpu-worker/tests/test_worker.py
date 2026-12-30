"""Job-loop tests with a fake Supabase and a fake GPU engine (no network, no GPU)."""

import json
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from musaix_worker.config import Settings
from musaix_worker.similar import cosine_top
from musaix_worker.supabase import Supabase, SupabaseError
from musaix_worker.worker import Worker

OWNER = "77ade9c9-f142-42d3-83e8-5eccd35e5964"


def settings(tmp_path: Path, drop: bool = False) -> Settings:
    return Settings(
        supabase_url="https://example.supabase.co",
        service_role_key="service-key",
        owner_user_id=OWNER,
        data_dir=tmp_path / "data",
        drop_folder=(tmp_path / "drop") if drop else None,
    )


class FakeDB:
    def __init__(self):
        self.jobs = []
        self.tracks = {}
        self.analyses = []
        self.uploads = {}
        self.claimed = []

    def next_queued_jobs(self, limit=5):
        return [j for j in self.jobs if j["status"] == "queued"][:limit]

    def claim(self, job_id):
        for j in self.jobs:
            if j["id"] == job_id and j["status"] == "queued":
                j["status"] = "processing"
                self.claimed.append(job_id)
                return dict(j)
        return None

    def progress(self, job_id, pct):
        self._job(job_id)["progress"] = pct

    def complete(self, job_id, result):
        j = self._job(job_id)
        j.update(status="completed", progress=100, result=result)

    def fail(self, job_id, message):
        self._job(job_id).update(status="failed", error_message=message)

    def _job(self, job_id):
        return next(j for j in self.jobs if j["id"] == job_id)

    def update_track(self, track_id, patch):
        self.tracks.setdefault(track_id, {}).update(patch)

    def download(self, path, dest):
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(self.uploads[path])
        return dest

    def upload(self, path, file):
        assert path.startswith(f"{OWNER}/")
        self.uploads[path] = Path(file).read_bytes()

    def create_track(self, title, audio_path, metadata):
        tid = f"track-{len(self.tracks) + 1}"
        self.tracks[tid] = {"title": title, "audio_path": audio_path, "metadata": metadata}
        return {"id": tid}

    def queue_job(self, track_id, input_path):
        job = {"id": f"job-{len(self.jobs) + 1}", "track_id": track_id, "input_path": input_path, "status": "queued", "progress": 0}
        self.jobs.append(job)
        return job

    def save_analysis(self, row):
        self.analyses.append(row)
        return {"id": f"analysis-{len(self.analyses)}", **row}

    def past_embeddings(self, analyzer):
        return [{"track_id": "old-1", "title": "Cold Case", "embedding": [1.0, 0.0], "hash": "h-old"}]


class FakeEngine:
    device = "cpu"

    def __init__(self, fail=False):
        self.fail = fail
        self.seen_catalog = None

    def analyze(self, audio, progress=lambda p, s: None, catalog=None, skip=None):
        assert Path(audio).exists()
        self.seen_catalog = catalog
        if self.fail:
            raise RuntimeError("CUDA out of memory")
        progress(50, "half")
        return {
            "features": {
                "duration_sec": 2.0,
                "tempo_bpm": 131.0,
                "key": "F minor",
                "lyrics": {"text": "line one\nline two", "instrumental": False},
                "similar": [{"title": "Cold Case", "score": 0.91}],
                "clap_embedding": [0.1, 0.2],
            },
            "limitations": ["Lyrics are a machine transcript"],
            "timings": {"stems": 1.0},
            "content_hash": "abc",
        }


def wav(path: Path, seconds=2.0):
    sr = 22050
    y = (0.2 * np.sin(2 * np.pi * 220 * np.arange(int(sr * seconds)) / sr)).astype(np.float32)
    sf.write(path, y, sr)
    return path


def test_queued_job_runs_and_posts_results(tmp_path):
    db = FakeDB()
    path = f"{OWNER}/song.wav"
    db.uploads[path] = wav(tmp_path / "song.wav").read_bytes()
    db.jobs.append({"id": "job-1", "track_id": "t1", "input_path": path, "status": "queued", "progress": 0})
    engine = FakeEngine()
    w = Worker(settings(tmp_path), db=db, engine=engine)

    assert w.run_once() == 1
    job = db.jobs[0]
    assert job["status"] == "completed"
    assert job["result"]["summary"]["tempo_bpm"] == 131.0
    assert "clap_embedding" not in json.dumps(job["result"])
    assert db.analyses[0]["features"]["clap_embedding"] == [0.1, 0.2]
    assert db.analyses[0]["analyzer"] == "musaix-gpu-worker"
    assert db.tracks["t1"]["status"] == "analyzed"
    assert db.tracks["t1"]["tempo_bpm"] == 131.0
    assert db.tracks["t1"]["estimated_key"] == "F minor"
    assert engine.seen_catalog[0]["title"] == "Cold Case"
    # the downloaded copy is cleaned up
    assert not list((tmp_path / "data" / "cache").glob("job-1*"))


def test_failed_job_is_marked_failed(tmp_path):
    db = FakeDB()
    path = f"{OWNER}/song.wav"
    db.uploads[path] = wav(tmp_path / "song.wav").read_bytes()
    db.jobs.append({"id": "job-1", "track_id": "t1", "input_path": path, "status": "queued", "progress": 0})
    w = Worker(settings(tmp_path), db=db, engine=FakeEngine(fail=True))
    w.run_once()
    assert db.jobs[0]["status"] == "failed"
    assert "CUDA out of memory" in db.jobs[0]["error_message"]
    assert db.tracks["t1"]["status"] == "failed"


def test_job_claimed_elsewhere_is_skipped(tmp_path):
    db = FakeDB()
    db.jobs.append({"id": "job-1", "track_id": "t1", "input_path": f"{OWNER}/x.wav", "status": "queued", "progress": 0})
    db.claim = lambda job_id: None  # another worker won the race
    w = Worker(settings(tmp_path), db=db, engine=FakeEngine())
    assert w.run_once() == 0


def test_drop_folder_uploads_queues_and_analyzes_once(tmp_path):
    db = FakeDB()
    s = settings(tmp_path, drop=True)
    s.drop_folder.mkdir(parents=True)
    wav(s.drop_folder / "No L final.wav")
    (s.drop_folder / "notes.txt").write_text("ignore me")
    w = Worker(s, db=db, engine=FakeEngine())

    assert w.run_once() == 1
    (path,) = db.uploads
    assert path.startswith(f"{OWNER}/drop/") and path.endswith("No_L_final.wav")
    track = next(iter(db.tracks.values()))
    assert track["title"] == "No L final"
    assert db.jobs[0]["status"] == "completed"
    assert (s.drop_folder / "analyzed" / "No L final.wav").exists()
    assert (s.drop_folder / "notes.txt").exists()

    # Dropping the same file again does nothing.
    wav(s.drop_folder / "No L final.wav")
    assert w.run_once() == 0
    assert len(db.jobs) == 1


def test_cosine_top_excludes_same_audio():
    items = [
        {"title": "same", "embedding": [1, 0], "hash": "h1"},
        {"title": "close", "embedding": [0.9, 0.1], "hash": "h2"},
        {"title": "far", "embedding": [0, 1], "hash": "h3"},
    ]
    top = cosine_top([1, 0], items, k=2, exclude_hash="h1")
    assert [t["title"] for t in top] == ["close", "far"]
    assert "embedding" not in top[0]


class FakeResponse:
    def __init__(self, status=200, body=None):
        self.status_code = status
        self.text = json.dumps(body) if body is not None else ""

    def json(self):
        return json.loads(self.text)


class FakeSession:
    def __init__(self, responses):
        self.headers = {}
        self.calls = []
        self.responses = list(responses)

    def request(self, method, url, data=None, headers=None, timeout=None):
        self.calls.append((method, url, data, headers))
        return self.responses.pop(0)


def test_claim_only_moves_queued_jobs_of_the_owner(tmp_path):
    sess = FakeSession([FakeResponse(200, [])])
    db = Supabase(settings(tmp_path), session=sess)
    assert db.claim("job-9") is None
    method, url, data, headers = sess.calls[0]
    assert method == "PATCH"
    assert "status=eq.queued" in url and f"user_id=eq.{OWNER}" in url and "id=eq.job-9" in url
    assert json.loads(data)["status"] == "processing"
    assert sess.headers["Authorization"] == "Bearer service-key"


def test_storage_paths_outside_owner_folder_are_refused(tmp_path):
    db = Supabase(settings(tmp_path), session=FakeSession([]))
    with pytest.raises(SupabaseError):
        db.download("someone-else/song.wav", tmp_path / "x.wav")
    with pytest.raises(SupabaseError):
        db.download(f"{OWNER}/../other/song.wav", tmp_path / "x.wav")


def test_settings_must_be_complete(tmp_path):
    s = settings(tmp_path)
    s.owner_user_id = "not-a-uuid"
    with pytest.raises(SystemExit):
        Supabase(s, session=FakeSession([]))


def test_only_one_worker_runs_per_pc():
    from musaix_worker.lock import acquire

    first = acquire(port=47299)
    assert first is not None
    try:
        assert acquire(port=47299) is None
    finally:
        first.close()
    again = acquire(port=47299)
    assert again is not None
    again.close()
