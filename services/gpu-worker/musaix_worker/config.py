"""Settings, read from environment variables or a .env file next to the worker."""

from __future__ import annotations

import os
import re
import socket
from dataclasses import dataclass, field
from pathlib import Path

UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)

WORKER_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv() -> None:
    try:
        from dotenv import load_dotenv
    except ImportError:  # optional
        return
    load_dotenv(WORKER_DIR / ".env", override=False)


def _default_data_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~/.local/share")
    return Path(base) / "musaix-worker"


@dataclass
class Settings:
    supabase_url: str = ""
    service_role_key: str = ""
    owner_user_id: str = ""
    bucket: str = "musaix-audio"
    drop_folder: Path | None = None
    data_dir: Path = field(default_factory=_default_data_dir)
    poll_seconds: float = 5.0
    device: str = "auto"  # auto | cuda | cpu
    stem_model: str = "htdemucs_ft.yaml"
    whisper_model: str = "openai/whisper-large-v3"
    clap_model: str = "laion/larger_clap_music"
    use_beat_this: bool = True
    worker_name: str = field(default_factory=lambda: f"pc-{socket.gethostname()}".lower()[:60])

    @property
    def cache_dir(self) -> Path:
        return self.data_dir / "cache"

    @property
    def library_index(self) -> Path:
        return self.data_dir / "library.npz"

    def require_supabase(self) -> None:
        missing = [
            name
            for name, value in (
                ("SUPABASE_URL", self.supabase_url),
                ("SUPABASE_SERVICE_ROLE_KEY", self.service_role_key),
                ("MUSAIX_OWNER_USER_ID", self.owner_user_id),
            )
            if not value
        ]
        if missing:
            raise SystemExit(f"Set {', '.join(missing)} in services/gpu-worker/.env first.")
        if not UUID_RE.match(self.owner_user_id):
            raise SystemExit("MUSAIX_OWNER_USER_ID must be your Supabase user id (a UUID).")
        if not self.supabase_url.startswith("https://"):
            raise SystemExit("SUPABASE_URL must start with https://")


def _bool(value: str | None, default: bool) -> bool:
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def load_settings() -> Settings:
    _load_dotenv()
    env = os.environ
    s = Settings(
        supabase_url=env.get("SUPABASE_URL", "").strip().rstrip("/"),
        service_role_key=env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        owner_user_id=env.get("MUSAIX_OWNER_USER_ID", "").strip(),
        bucket=env.get("MUSAIX_AUDIO_BUCKET", "musaix-audio").strip() or "musaix-audio",
        poll_seconds=float(env.get("MUSAIX_POLL_SECONDS", "5") or 5),
        device=(env.get("MUSAIX_DEVICE", "auto") or "auto").strip().lower(),
        stem_model=env.get("MUSAIX_STEM_MODEL", "htdemucs_ft.yaml").strip() or "htdemucs_ft.yaml",
        whisper_model=env.get("MUSAIX_WHISPER_MODEL", "openai/whisper-large-v3").strip()
        or "openai/whisper-large-v3",
        clap_model=env.get("MUSAIX_CLAP_MODEL", "laion/larger_clap_music").strip() or "laion/larger_clap_music",
        use_beat_this=_bool(env.get("MUSAIX_USE_BEAT_THIS"), True),
    )
    drop = env.get("MUSAIX_DROP_FOLDER", "").strip()
    if drop:
        s.drop_folder = Path(drop).expanduser()
    data = env.get("MUSAIX_DATA_DIR", "").strip()
    if data:
        s.data_dir = Path(data).expanduser()
    return s
