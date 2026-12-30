"""Keeps one worker running per PC, so the start-with-Windows shortcut and a manual start never double up."""

from __future__ import annotations

import socket

LOCK_PORT = 47213


def acquire(port: int = LOCK_PORT) -> socket.socket | None:
    """Returns a held socket while this is the only worker, or None if another one is already running.

    A bound localhost port is released by the OS when the process ends, even after a crash,
    so there is no stale lock file to clean up.
    """
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):  # Windows: refuse a second bind outright
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        sock.bind(("127.0.0.1", port))
        sock.listen(1)
    except OSError:
        sock.close()
        return None
    return sock
