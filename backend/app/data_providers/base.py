import asyncio
import json
import time
import urllib.request
import urllib.parse
from typing import Any
from concurrent.futures import ThreadPoolExecutor

_executor = ThreadPoolExecutor(max_workers=8)


class MemoryCache:
    def __init__(self):
        self._store: dict[str, tuple[float, Any]] = {}

    def get(self, key: str, ttl: int = 60) -> Any | None:
        if key in self._store:
            ts, val = self._store[key]
            if time.time() - ts < ttl:
                return val
            del self._store[key]
        return None

    def set(self, key: str, value: Any):
        self._store[key] = (time.time(), value)

    def clear(self):
        self._store.clear()


cache = MemoryCache()

_DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Web3Agent/2.0)",
    "Accept": "application/json",
}


def _sync_fetch(url: str, headers: dict | None = None, timeout: int = 10) -> dict | list | None:
    try:
        req = urllib.request.Request(url, headers={**_DEFAULT_HEADERS, **(headers or {})})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode())
    except Exception:
        pass
    return None


async def safe_fetch(
    url: str,
    params: dict | None = None,
    headers: dict | None = None,
    ttl: int = 120,
) -> dict | list | None:
    if params:
        qs = urllib.parse.urlencode(params)
        full_url = f"{url}?{qs}"
    else:
        full_url = url

    cache_key = full_url
    cached = cache.get(cache_key, ttl)
    if cached is not None:
        return cached

    loop = asyncio.get_event_loop()
    data = await loop.run_in_executor(_executor, _sync_fetch, full_url, headers)

    if data is not None:
        cache.set(cache_key, data)

    return data
