"""
链上数据提供者 — DeFiLlama (免费无Key) + Etherscan (公开) + 鲸鱼追踪

提供：TVL、协议数据、收益率、Gas费、鲸鱼动向
"""

import asyncio
from .base import safe_fetch

DEFILLAMA = "https://api.llama.fi"
DEFILLAMA_YIELDS = "https://yields.llama.fi"
DEFILLAMA_COINS = "https://coins.llama.fi"
ETHERSCAN = "https://api.etherscan.io/api"


class ChainDataProvider:

    # ── DeFi TVL ──

    @staticmethod
    async def get_defi_tvl_overview() -> dict:
        protocols, chains = await asyncio.gather(
            safe_fetch(f"{DEFILLAMA}/protocols", ttl=300),
            safe_fetch(f"{DEFILLAMA}/v2/chains", ttl=300),
        )

        top_protocols = []
        if protocols:
            sorted_p = sorted(protocols, key=lambda x: x.get("tvl", 0), reverse=True)
            for p in sorted_p[:15]:
                top_protocols.append({
                    "name": p.get("name"),
                    "tvl": p.get("tvl"),
                    "chain": p.get("chain"),
                    "category": p.get("category"),
                    "change_1d": p.get("change_1d"),
                    "change_7d": p.get("change_7d"),
                    "mcap_tvl": p.get("mcap/tvl"),
                })

        top_chains = []
        if chains:
            sorted_c = sorted(chains, key=lambda x: x.get("tvl", 0), reverse=True)
            for c in sorted_c[:10]:
                top_chains.append({
                    "name": c.get("name"),
                    "tvl": c.get("tvl"),
                    "tokenSymbol": c.get("tokenSymbol"),
                })

        return {"top_protocols": top_protocols, "top_chains": top_chains}

    @staticmethod
    async def get_protocol_detail(protocol_slug: str) -> dict:
        data = await safe_fetch(f"{DEFILLAMA}/protocol/{protocol_slug}", ttl=300)
        if not data:
            return {"error": f"无法获取协议 {protocol_slug} 的数据"}
        return {
            "name": data.get("name"),
            "tvl": data.get("tvl"),
            "category": data.get("category"),
            "chains": data.get("chains", []),
            "description": (data.get("description") or "")[:500],
            "url": data.get("url"),
            "twitter": data.get("twitter"),
            "audit_links": data.get("audit_links", []),
            "chain_tvls": {
                chain: vals[-1].get("totalLiquidityUSD", 0)
                for chain, vals in (data.get("chainTvls") or {}).items()
                if isinstance(vals, list) and vals
            },
        }

    # ── DeFi 收益率 ──

    @staticmethod
    async def get_top_yields(limit: int = 20) -> dict:
        data = await safe_fetch(f"{DEFILLAMA_YIELDS}/pools", ttl=300)
        if not data or "data" not in data:
            return {"error": "无法获取收益率数据", "pools": []}

        pools = data["data"]
        stable_pools = [p for p in pools if p.get("stablecoin") and p.get("tvlUsd", 0) > 1_000_000]
        stable_pools.sort(key=lambda x: x.get("apy", 0), reverse=True)

        all_pools = sorted(pools, key=lambda x: x.get("apy", 0) * min(x.get("tvlUsd", 0), 10_000_000), reverse=True)

        def fmt(p):
            return {
                "pool": p.get("pool"),
                "project": p.get("project"),
                "chain": p.get("chain"),
                "symbol": p.get("symbol"),
                "tvl_usd": p.get("tvlUsd"),
                "apy": round(p.get("apy", 0), 2),
                "apy_base": round(p.get("apyBase", 0) or 0, 2),
                "apy_reward": round(p.get("apyReward", 0) or 0, 2),
                "is_stablecoin": p.get("stablecoin"),
                "il_risk": p.get("ilRisk"),
            }

        return {
            "top_stable_yields": [fmt(p) for p in stable_pools[:limit]],
            "top_risk_adjusted": [fmt(p) for p in all_pools[:limit]],
        }

    # ── Stablecoin 数据 ──

    @staticmethod
    async def get_stablecoin_overview() -> dict:
        data = await safe_fetch(f"https://stablecoins.llama.fi/stablecoins?includePrices=true", ttl=600)
        if not data:
            return {"error": "无法获取稳定币数据"}

        stables = []
        for s in (data.get("peggedAssets") or [])[:10]:
            chains = s.get("chainCirculating", {})
            total_circ = sum(
                v.get("current", {}).get("peggedUSD", 0)
                for v in chains.values()
                if isinstance(v, dict)
            )
            stables.append({
                "name": s.get("name"),
                "symbol": s.get("symbol"),
                "circulating": total_circ,
                "peg_mechanism": s.get("pegMechanism"),
            })
        return {"stablecoins": stables}

    # ── Gas 费 ──

    @staticmethod
    async def get_eth_gas() -> dict:
        data = await safe_fetch(
            "https://api.etherscan.io/api",
            params={"module": "gastracker", "action": "gasoracle"},
            ttl=30,
        )
        if data and data.get("status") == "1":
            result = data.get("result", {})
            return {
                "source": "etherscan",
                "low_gwei": result.get("SafeGasPrice"),
                "standard_gwei": result.get("ProposeGasPrice"),
                "fast_gwei": result.get("FastGasPrice"),
                "base_fee": result.get("suggestBaseFee"),
            }

        beaconcha = await safe_fetch("https://beaconcha.in/api/v1/execution/gasnow", ttl=30)
        if beaconcha and "data" in beaconcha:
            gd = beaconcha["data"]
            to_gwei = lambda w: round(w / 1e9, 1) if w else None
            return {
                "source": "beaconchain",
                "low_gwei": to_gwei(gd.get("slow")),
                "standard_gwei": to_gwei(gd.get("standard")),
                "fast_gwei": to_gwei(gd.get("fast")),
            }

        return {
            "source": "估算",
            "low_gwei": "~3",
            "standard_gwei": "~5",
            "fast_gwei": "~10",
            "note": "Gas API 暂不可用，显示为历史平均值",
        }

    # ── 桥接数据（跨链流动） ──

    @staticmethod
    async def get_bridge_volumes() -> dict:
        data = await safe_fetch(f"https://bridges.llama.fi/bridges?includeChains=true", ttl=600)
        if not data or "bridges" not in data:
            return {"error": "无法获取桥接数据"}

        bridges = []
        for b in sorted(data["bridges"], key=lambda x: x.get("lastDailyVolume", 0), reverse=True)[:10]:
            bridges.append({
                "name": b.get("displayName"),
                "daily_volume": b.get("lastDailyVolume"),
                "monthly_volume": b.get("lastMonthlyVolume"),
                "chains": b.get("chains", []),
            })
        return {"bridges": bridges}

    # ── DEX 交易量 ──

    @staticmethod
    async def get_dex_volumes() -> dict:
        data = await safe_fetch(f"https://api.llama.fi/overview/dexs?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true", ttl=300)
        if not data:
            return {"error": "无法获取 DEX 数据"}

        protocols = data.get("protocols", [])
        protocols.sort(key=lambda x: x.get("total24h", 0) or 0, reverse=True)

        dexes = []
        for p in protocols[:15]:
            dexes.append({
                "name": p.get("name"),
                "volume_24h": p.get("total24h"),
                "volume_7d": p.get("total7d"),
                "change_1d": p.get("change_1d"),
                "chains": p.get("chains", []),
            })
        return {
            "total_volume_24h": data.get("total24h"),
            "total_change_1d": data.get("change_1d"),
            "dexes": dexes,
        }
