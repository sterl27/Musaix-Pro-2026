"""Sound-alike search: cosine similarity of CLAP embeddings against past songs.

Two sources: earlier GPU analyses stored in Supabase, and an optional local index of a
folder of finished songs on the PC (built with `python -m musaix_worker index-library`).
"""

from __future__ import annotations

from pathlib import Path

import numpy as np


def cosine_top(query: list[float], items: list[dict], k: int = 8, exclude_hash: str | None = None) -> list[dict]:
    if not query or not items:
        return []
    q = np.asarray(query, dtype=np.float32)
    q /= np.linalg.norm(q) + 1e-9
    scored = []
    for it in items:
        if exclude_hash and it.get("hash") == exclude_hash:
            continue
        v = np.asarray(it["embedding"], dtype=np.float32)
        if v.shape != q.shape:
            continue
        score = float(q @ (v / (np.linalg.norm(v) + 1e-9)))
        scored.append({k2: v2 for k2, v2 in it.items() if k2 not in ("embedding", "hash")} | {"score": round(score, 4)})
    scored.sort(key=lambda r: r["score"], reverse=True)
    return scored[:k]


def load_library(path: Path) -> list[dict]:
    if not path.exists():
        return []
    data = np.load(path, allow_pickle=False)
    names = [str(n) for n in data["names"]]
    hashes = [str(h) for h in data["hashes"]]
    embs = data["embeddings"]
    return [
        {"source": "pc-library", "title": n, "hash": h, "embedding": e.tolist()}
        for n, h, e in zip(names, hashes, embs)
    ]


def save_library(path: Path, entries: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez(
        path,
        names=np.asarray([e["title"] for e in entries]),
        hashes=np.asarray([e["hash"] for e in entries]),
        embeddings=np.asarray([e["embedding"] for e in entries], dtype=np.float32),
    )
