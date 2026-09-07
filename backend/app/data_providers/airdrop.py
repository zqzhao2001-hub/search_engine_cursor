"""空投发现模块 — 聚合多源数据，每日扫描缓存"""
import asyncio
import json
import time
import hashlib
import urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from typing import Any

_executor = ThreadPoolExecutor(max_workers=4)
_CACHE_FILE = Path(__file__).resolve().parent.parent / "airdrop_cache.json"
_SCAN_INTERVAL = 86400  # 24小时
_last_scan = 0.0
_cached_airdrops: list[dict] = []

_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    "Accept": "application/json",
}


def _http_get(url: str, timeout: int = 15) -> Any:
    req = urllib.request.Request(url, headers=_HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _make_id(title: str, source: str) -> str:
    return hashlib.md5(f"{source}:{title}".encode()).hexdigest()[:12]


# ── 数据源 1: DeFiLlama 协议（未发币的高TVL项目 = 潜在空投） ──
def _scan_defi_unlaunched() -> list[dict]:
    """找出 TVL 高但还没发币的协议"""
    results = []
    try:
        data = _http_get("https://api.llama.fi/protocols")
        for p in data:
            # 没有代币 symbol 或 symbol 为 "-" 的高 TVL 协议
            symbol = p.get("symbol", "")
            tvl = p.get("tvl", 0) or 0
            name = p.get("name", "")
            category = p.get("category", "")
            chains = p.get("chains", [])
            url = p.get("url", "")

            if tvl >= 50_000_000 and (not symbol or symbol == "-" or symbol.lower() == name.lower()):
                results.append({
                    "id": _make_id(name, "defi_unlaunched"),
                    "title": name,
                    "type": "潜在空投",
                    "status": "未发币",
                    "risk": "medium",
                    "tvl": tvl,
                    "chains": chains[:5] if chains else [],
                    "category": category,
                    "url": url,
                    "source": "DeFiLlama",
                    "reason": f"TVL ${tvl/1e6:.0f}M 但尚未发币，历史上类似项目（如 Arbitrum、zkSync）均有空投",
                    "action": f"前往 {url} 进行交互：存款、交易、提供流动性，积累链上记录",
                })
    except Exception as e:
        print(f"[AIRDROP] DeFi scan error: {e}")
    return results


# ── 数据源 2: 热门 L2/新链生态（通常有空投计划） ──
def _scan_ecosystem_airdrops() -> list[dict]:
    """已知有空投预期的生态"""
    known_ecosystems = [
        {
            "title": "Linea",
            "type": "L2 生态空投",
            "status": "交互中",
            "risk": "low",
            "chains": ["Linea"],
            "category": "Layer 2",
            "url": "https://linea.build",
            "source": "生态追踪",
            "reason": "ConsenSys 旗下 L2，已确认代币计划，交互用户有望获得空投",
            "action": "桥接资金到 Linea → 在 SyncSwap/Nile 交易 → 提供流动性 → 参与官方活动",
        },
        {
            "title": "Scroll",
            "type": "L2 生态空投",
            "status": "交互中",
            "risk": "low",
            "chains": ["Scroll"],
            "category": "Layer 2",
            "url": "https://scroll.io",
            "source": "生态追踪",
            "reason": "zkEVM L2，已有 Session 积分系统，交互越多积分越高",
            "action": "桥接 ETH 到 Scroll → 在 Ambient/SpaceFi 交易 → 铸造 NFT → 参与 Scroll Sessions",
        },
        {
            "title": "Monad",
            "type": "新公链空投",
            "status": "测试网",
            "risk": "medium",
            "chains": ["Monad"],
            "category": "Layer 1",
            "url": "https://monad.xyz",
            "source": "生态追踪",
            "reason": "融资 $225M 的高性能 EVM 链，测试网已上线，早期交互者大概率获得空投",
            "action": "加入 Discord → 参与测试网交互 → 关注官方任务平台 → 保持社区活跃",
        },
        {
            "title": "Berachain",
            "type": "新公链空投",
            "status": "主网上线",
            "risk": "medium",
            "chains": ["Berachain"],
            "category": "Layer 1",
            "url": "https://berachain.com",
            "source": "生态追踪",
            "reason": "PoL 共识机制创新链，社区热度极高，BERA 代币已上线但生态空投持续",
            "action": "在 BEX 提供流动性 → 质押获取 BGT → 参与 Bend/Berps 等生态协议",
        },
        {
            "title": "EigenLayer",
            "type": "再质押空投",
            "status": "进行中",
            "risk": "low",
            "chains": ["Ethereum"],
            "category": "Restaking",
            "url": "https://eigenlayer.xyz",
            "source": "生态追踪",
            "reason": "再质押龙头，EIGEN 代币已空投第一季，后续季度仍有分配",
            "action": "质押 ETH/LST 到 EigenLayer → 委托给 Operator → 参与 AVS 生态项目",
        },
        {
            "title": "LayerZero",
            "type": "跨链空投",
            "status": "第二季",
            "risk": "low",
            "chains": ["多链"],
            "category": "跨链",
            "url": "https://layerzero.network",
            "source": "生态追踪",
            "reason": "全链互操作协议，ZRO 第一季已空投，第二季分配预期中",
            "action": "使用 Stargate 跨链 → 在多链间转移资产 → 保持跨链交互频率",
        },
        {
            "title": "Hyperlane",
            "type": "跨链空投",
            "status": "未发币",
            "risk": "medium",
            "chains": ["多链"],
            "category": "跨链",
            "url": "https://hyperlane.xyz",
            "source": "生态追踪",
            "reason": "模块化跨链协议，融资 $18.5M，尚未发币，早期用户有空投预期",
            "action": "使用 Hyperlane 桥跨链 → 在支持的链间转移资产 → 关注官方公告",
        },
        {
            "title": "Initia",
            "type": "模块化链空投",
            "status": "测试网",
            "risk": "medium",
            "chains": ["Initia"],
            "category": "模块化",
            "url": "https://initia.xyz",
            "source": "生态追踪",
            "reason": "模块化 L1，融资 $7.5M，测试网活跃，代币计划已确认",
            "action": "参与测试网 → 完成官方任务 → 在 Initia 生态 dApp 交互",
        },
    ]

    results = []
    for eco in known_ecosystems:
        eco["id"] = _make_id(eco["title"], "ecosystem")
        results.append(eco)
    return results


# ── 数据源 3: CoinGecko 新上线代币（可能有空投快照） ──
def _scan_new_listings() -> list[dict]:
    """最近新上线的代币，可能还有追溯空投"""
    results = []
    try:
        data = _http_get(
            "https://api.coingecko.com/api/v3/coins/markets"
            "?vs_currency=usd&order=id_asc&per_page=50&page=1"
            "&sparkline=false&price_change_percentage=7d"
        )
        # 找出最近 7 天涨幅大且市值较小的（可能是新空投代币）
        for coin in data:
            change_7d = coin.get("price_change_percentage_7d_in_currency") or 0
            mcap = coin.get("market_cap") or 0
            if change_7d > 50 and 1_000_000 < mcap < 500_000_000:
                results.append({
                    "id": _make_id(coin["name"], "new_listing"),
                    "title": f"{coin['name']} ({coin['symbol'].upper()})",
                    "type": "新币上线",
                    "status": "已上线",
                    "risk": "high",
                    "chains": [],
                    "category": "新代币",
                    "url": f"https://www.coingecko.com/en/coins/{coin['id']}",
                    "source": "CoinGecko",
                    "reason": f"7日涨幅 {change_7d:.0f}%，市值 ${mcap/1e6:.1f}M，可能有空投或激励活动",
                    "action": "研究项目背景 → 检查是否有空投资格 → 谨慎评估后决定是否参与",
                })
    except Exception as e:
        print(f"[AIRDROP] New listings scan error: {e}")
    return results[:5]


# ── 主扫描函数 ──
def _do_scan() -> list[dict]:
    """执行完整扫描"""
    print("[AIRDROP] 🔍 开始每日空投扫描...")
    all_drops = []

    # 1. 未发币高 TVL 协议
    unlaunched = _scan_defi_unlaunched()
    all_drops.extend(unlaunched[:10])
    print(f"[AIRDROP]   未发币协议: {len(unlaunched)} 个")

    # 2. 已知生态空投
    ecosystems = _scan_ecosystem_airdrops()
    all_drops.extend(ecosystems)
    print(f"[AIRDROP]   生态空投: {len(ecosystems)} 个")

    # 3. 新上线代币
    new_coins = _scan_new_listings()
    all_drops.extend(new_coins)
    print(f"[AIRDROP]   新币追踪: {len(new_coins)} 个")

    # 去重
    seen = set()
    unique = []
    for d in all_drops:
        if d["id"] not in seen:
            seen.add(d["id"])
            d["scanned_at"] = time.time()
            unique.append(d)

    # 排序：低风险优先，TVL 高优先
    risk_order = {"low": 0, "medium": 1, "high": 2}
    unique.sort(key=lambda x: (risk_order.get(x.get("risk", "high"), 2), -(x.get("tvl", 0) or 0)))

    print(f"[AIRDROP] ✅ 扫描完成，共发现 {len(unique)} 个空投机会")

    # 缓存到磁盘
    try:
        _CACHE_FILE.write_text(json.dumps({
            "scanned_at": time.time(),
            "count": len(unique),
            "airdrops": unique,
        }, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception as e:
        print(f"[AIRDROP] 缓存写入失败: {e}")

    return unique


def _load_cache() -> tuple[float, list[dict]]:
    """从磁盘加载缓存"""
    if _CACHE_FILE.exists():
        try:
            data = json.loads(_CACHE_FILE.read_text("utf-8"))
            return data.get("scanned_at", 0), data.get("airdrops", [])
        except Exception:
            pass
    return 0, []


async def get_airdrops(force: bool = False) -> dict:
    """获取空投数据，自动判断是否需要重新扫描"""
    global _last_scan, _cached_airdrops

    # 首次加载从磁盘读取
    if not _cached_airdrops and not _last_scan:
        _last_scan, _cached_airdrops = _load_cache()

    # 判断是否需要重新扫描
    need_scan = force or (time.time() - _last_scan > _SCAN_INTERVAL)

    if need_scan:
        loop = asyncio.get_event_loop()
        _cached_airdrops = await loop.run_in_executor(_executor, _do_scan)
        _last_scan = time.time()

    return {
        "airdrops": _cached_airdrops,
        "count": len(_cached_airdrops),
        "last_scan": _last_scan,
        "next_scan": _last_scan + _SCAN_INTERVAL,
    }
