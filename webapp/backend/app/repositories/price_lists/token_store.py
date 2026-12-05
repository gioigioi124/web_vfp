"""Kho lưu trữ token tạm trên RAM cho dữ liệu Excel preview kích thước lớn."""

from __future__ import annotations

import threading
import time
from typing import Any, Dict, Optional, Tuple
import uuid


class _PreviewTokenStore:
    """Thread-safe short-lived store so large parsed Excel payloads do not round-trip via browser."""

    def __init__(self, ttl_seconds: float = 900.0, max_entries: int = 16):
        self.ttl = ttl_seconds
        self.max_entries = max_entries
        self._lock = threading.Lock()
        self._store: Dict[str, Tuple[float, Any]] = {}

    def put(self, payload: Any) -> str:
        token = uuid.uuid4().hex
        now = time.monotonic()
        with self._lock:
            expired = [k for k, (exp, _) in self._store.items() if exp <= now]
            for k in expired:
                self._store.pop(k, None)
            if len(self._store) >= self.max_entries:
                oldest = min(self._store.items(), key=lambda kv: kv[1][0])[0]
                self._store.pop(oldest, None)
            self._store[token] = (now + self.ttl, payload)
        return token

    def pop(self, token: Optional[str]) -> Optional[Any]:
        if not token:
            return None
        now = time.monotonic()
        with self._lock:
            entry = self._store.pop(token, None)
            if not entry:
                return None
            exp, payload = entry
            if exp <= now:
                return None
            return payload
