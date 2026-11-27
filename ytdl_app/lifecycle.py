"""Auto-shutdown when the browser tab is gone (desktop EXE only).

The page pings /api/heartbeat every 2s with a per-tab id. On unload it sends /api/closing.
A refresh sends 'closing' and then pings again within the grace period, so it does NOT shut us down.
Active downloads always keep the app alive.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Callable

log = logging.getLogger(__name__)


class LifecycleMonitor:
    def __init__(self, on_shutdown: Callable[[], None], has_active_work: Callable[[], bool],
                 heartbeat_timeout: float = 8.0, closing_grace: float = 4.0,
                 startup_grace: float = 60.0, clock: Callable[[], float] = time.monotonic):
        self.on_shutdown, self.has_active_work = on_shutdown, has_active_work
        self.heartbeat_timeout, self.closing_grace, self.startup_grace = heartbeat_timeout, closing_grace, startup_grace
        self._clock = clock
        self._started = clock()
        self._seen_any = False
        self._clients: dict[str, float] = {}      # tab id -> last ping
        self._closing: dict[str, float] = {}      # tab id -> time 'closing' arrived
        self._lock = threading.Lock()
        self._stop = threading.Event()

    def heartbeat(self, client: str) -> None:
        with self._lock:
            self._seen_any = True
            self._clients[client] = self._clock()
            self._closing.pop(client, None)       # a fresh ping cancels a pending close (refresh)

    def closing(self, client: str) -> None:
        with self._lock:
            if client in self._clients:
                self._closing[client] = self._clock()

    def should_shutdown(self) -> bool:
        now = self._clock()
        with self._lock:
            for c, t in list(self._clients.items()):
                gone = (c in self._closing and now - self._closing[c] > self.closing_grace) or \
                       now - t > self.heartbeat_timeout
                if gone:
                    self._clients.pop(c, None)
                    self._closing.pop(c, None)
            if self._clients:
                return False
            if not self._seen_any:
                return False                       # never opened: keep waiting (browser may be slow)
        return not self.has_active_work()

    def start(self) -> None:
        threading.Thread(target=self._loop, daemon=True, name="lifecycle").start()

    def stop(self) -> None:
        self._stop.set()

    def _loop(self) -> None:
        while not self._stop.wait(1.0):
            if self.should_shutdown():
                log.info("no browser tab connected; shutting down")
                self.on_shutdown()
                return
