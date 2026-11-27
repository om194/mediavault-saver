"""Per-job temporary directories. Nothing is kept permanently on the server."""
from __future__ import annotations

import logging
import os
import shutil
import tempfile
import time
from pathlib import Path

log = logging.getLogger(__name__)
_PREFIX = "job-"


class TempStorage:
    def __init__(self, root: Path):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(self.root, 0o700)
        except OSError:
            pass

    def new_job_dir(self) -> Path:
        """Unique, unpredictable directory (mkdtemp creates it 0700)."""
        return Path(tempfile.mkdtemp(prefix=_PREFIX, dir=self.root))

    def contains(self, path: Path) -> bool:
        """True only if `path` resolves inside our root (guards against traversal/symlinks)."""
        try:
            Path(path).resolve().relative_to(self.root.resolve())
            return True
        except (ValueError, OSError):
            return False

    def remove(self, job_dir: Path | None) -> None:
        if job_dir and self.contains(job_dir) and Path(job_dir).resolve() != self.root.resolve():
            shutil.rmtree(job_dir, ignore_errors=True)

    def sweep_stale(self, older_than_seconds: float, keep: set[Path] | None = None) -> int:
        """Delete job dirs not touched recently (crashed runs, abandoned downloads)."""
        keep = {p.resolve() for p in (keep or set())}
        removed, now = 0, time.time()
        for child in self.root.glob(f"{_PREFIX}*"):
            try:
                if child.resolve() in keep or not child.is_dir():
                    continue
                if now - child.stat().st_mtime >= older_than_seconds:
                    shutil.rmtree(child, ignore_errors=True)
                    removed += 1
            except OSError:
                continue
        if removed:
            log.info("temp sweep removed %d stale job dir(s)", removed)
        return removed
