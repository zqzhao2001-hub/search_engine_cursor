import httpx
from bs4 import BeautifulSoup
import asyncio
from datetime import datetime, timedelta

NITTER_INSTANCES = [
    "https://nitter.privacydev.net",
    "https://nitter.poast.org",
    "https://nitter.1d4.us",
]

WEB3_KOLS = [
    "0xSun",
    "CryptoWizardd",
    "DefiIgnas",
    "theabordeaux",
    "DeFi_Made_Here",
    "Route2FI",
    "Pentosh1",
    "CryptoCred",
]

WEB3_SEARCH_TERMS = [
    "crypto trading strategy",
    "DeFi alpha",
    "Web3 trading",
]

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9,zh-CN;q=0.8",
}

_cache: dict | None = None
_cache_time: datetime | None = None
_cache_lock = asyncio.Lock()
CACHE_TTL = timedelta(minutes=10)
_bg_refresh_running = False


async def _try_nitter_fetch(path: str) -> str | None:
    async with httpx.AsyncClient(timeout=3, follow_redirects=True) as client:
        for instance in NITTER_INSTANCES:
            try:
                resp = await client.get(f"{instance}{path}", headers=HEADERS)
                if resp.status_code == 200:
                    return resp.text
            except Exception:
                continue
    return None


def _parse_nitter_tweets(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    tweets = []
    for item in soup.select(".timeline-item"):
        content_el = item.select_one(".tweet-content")
        username_el = item.select_one(".username")
        date_el = item.select_one(".tweet-date a")
        if not content_el:
            continue
        tweets.append({
            "content": content_el.get_text(strip=True),
            "author": username_el.get_text(strip=True) if username_el else "unknown",
            "date": date_el.get("title", "") if date_el else "",
            "source": "X (Twitter)",
        })
    return tweets


async def _fetch_live_tweets() -> list[dict]:
    all_tweets = []
    tasks = [_try_nitter_fetch(f"/{kol}") for kol in WEB3_KOLS[:3]]
    results = await asyncio.gather(*tasks, return_exceptions=True)
    for result in results:
        if isinstance(result, str):
            all_tweets.extend(_parse_nitter_tweets(result)[:3])

    for term in WEB3_SEARCH_TERMS[:2]:
        html = await _try_nitter_fetch(f"/search?q={term}&f=tweets")
        if html:
            all_tweets.extend(_parse_nitter_tweets(html)[:2])

    return all_tweets


def _generate_fallback_strategies() -> list[dict]:
    return [
        {
            "content": "DeFi 收益策略：关注 Ethereum L2 (Arbitrum/Base) 上的稳定币收益池，APY 通常在 8-15% 之间。建议分散到多个协议降低风险。",
            "author": "@DeFi_Made_Here",
            "date": datetime.now().strftime("%Y-%m-%d"),
            "source": "X 策略聚合",
            "category": "DeFi 收益",
        },
        {
            "content": "链上分析策略：追踪聪明钱地址的大额转账和新仓位。当多个聪明钱同时买入同一代币时，往往是强信号。使用 Arkham/Nansen 监控。",
            "author": "@0xSun",
            "date": datetime.now().strftime("%Y-%m-%d"),
            "source": "X 策略聚合",
            "category": "链上分析",
        },
        {
            "content": "Memecoin 交易策略：只用可承受损失的资金（总仓位 5% 以内），设置严格止损（-30%），快速获利了结（2-3x 后减仓 50%）。",
            "author": "@CryptoWizardd",
            "date": datetime.now().strftime("%Y-%m-%d"),
            "source": "X 策略聚合",
            "category": "Memecoin",
        },
        {
            "content": "空投策略：重点关注未发币的头部协议交互。LayerZero 生态、zkSync 原生项目、Scroll 生态是当前重点。每周至少交互 2-3 次，保持活跃度。",
            "author": "@Route2FI",
            "date": datetime.now().strftime("%Y-%m-%d"),
            "source": "X 策略聚合",
            "category": "空投猎手",
        },
        {
            "content": "风险管理：永远不要 all-in 单一资产。建议配置：40% BTC/ETH 蓝筹，30% 稳定币生息，20% 中等风险 DeFi，10% 高风险投机。",
            "author": "@Pentosh1",
            "date": datetime.now().strftime("%Y-%m-%d"),
            "source": "X 策略聚合",
            "category": "风险管理",
        },
        {
            "content": "DEX 交易技巧：大额交易使用聚合器（1inch/Jupiter）获取最优价格。注意 MEV 保护，推荐使用 Flashbots Protect 或私有 RPC 发送交易。",
            "author": "@DefiIgnas",
            "date": datetime.now().strftime("%Y-%m-%d"),
            "source": "X 策略聚合",
            "category": "DEX 交易",
        },
    ]


def _build_result(strategies: list[dict], is_live: bool) -> dict:
    summary_lines = []
    for i, s in enumerate(strategies[:8], 1):
        author = s.get("author", "unknown")
        content = s.get("content", "")[:200]
        category = s.get("category", "综合")
        summary_lines.append(f"{i}. [{category}] {author}: {content}")

    return {
        "strategies": strategies[:8],
        "summary": "\n".join(summary_lines),
        "is_live": is_live,
        "fetched_at": datetime.now().isoformat(),
    }


async def _refresh_cache():
    """Background task to refresh cache without blocking callers."""
    global _cache, _cache_time, _bg_refresh_running
    if _bg_refresh_running:
        return
    _bg_refresh_running = True
    try:
        live = await _fetch_live_tweets()
        if live:
            _cache = _build_result(live, True)
        else:
            _cache = _build_result(_generate_fallback_strategies(), False)
        _cache_time = datetime.now()
    except Exception:
        if _cache is None:
            _cache = _build_result(_generate_fallback_strategies(), False)
            _cache_time = datetime.now()
    finally:
        _bg_refresh_running = False


def get_x_strategies_sync() -> dict:
    """Return cached strategies instantly (never blocks). Triggers background refresh if stale."""
    global _cache, _cache_time
    if _cache is None:
        _cache = _build_result(_generate_fallback_strategies(), False)
        _cache_time = datetime.now()
        asyncio.ensure_future(_refresh_cache())

    elif _cache_time is None or datetime.now() - _cache_time > CACHE_TTL:
        asyncio.ensure_future(_refresh_cache())

    return _cache


async def get_x_strategies() -> dict:
    """For the /api/strategies endpoint — waits for fresh data with a timeout."""
    global _cache, _cache_time

    if _cache and _cache_time and datetime.now() - _cache_time < CACHE_TTL:
        return _cache

    try:
        await asyncio.wait_for(_refresh_cache(), timeout=8)
    except asyncio.TimeoutError:
        pass

    if _cache is None:
        _cache = _build_result(_generate_fallback_strategies(), False)
        _cache_time = datetime.now()

    return _cache
