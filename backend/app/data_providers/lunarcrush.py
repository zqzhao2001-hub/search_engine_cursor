"""
社交情报提供器 — 免费数据源组合

数据来源：
- CoinGecko: 情绪投票、关注人数、市场数据
- CoinGecko Trending: 社交热度
- Binance: 交易活跃度（成交量、成交笔数）
- Alternative.me: 恐惧贪婪指数
"""

import asyncio
from .base import safe_fetch

COINGECKO = "https://api.coingecko.com/api/v3"
BINANCE = "https://api.binance.com/api/v3"

# 追踪的主要币种
_TRACKED = [
    {"id": "bitcoin", "sym": "BTC", "pair": "BTCUSDT"},
    {"id": "ethereum", "sym": "ETH", "pair": "ETHUSDT"},
    {"id": "solana", "sym": "SOL", "pair": "SOLUSDT"},
    {"id": "binancecoin", "sym": "BNB", "pair": "BNBUSDT"},
    {"id": "ripple", "sym": "XRP", "pair": "XRPUSDT"},
    {"id": "dogecoin", "sym": "DOGE", "pair": "DOGEUSDT"},
    {"id": "cardano", "sym": "ADA", "pair": "ADAUSDT"},
    {"id": "avalanche-2", "sym": "AVAX", "pair": "AVAXUSDT"},
    {"id": "chainlink", "sym": "LINK", "pair": "LINKUSDT"},
    {"id": "polkadot", "sym": "DOT", "pair": "DOTUSDT"},
    {"id": "toncoin", "sym": "TON", "pair": "TONUSDT"},
    {"id": "sui", "sym": "SUI", "pair": "SUIUSDT"},
    {"id": "near", "sym": "NEAR", "pair": "NEARUSDT"},
    {"id": "pepe", "sym": "PEPE", "pair": "PEPEUSDT"},
    {"id": "shiba-inu", "sym": "SHIB", "pair": "SHIBUSDT"},
]


class LunarCrushProvider:
    """用免费数据源组合社交情报面板。"""

    @staticmethod
    async def _fetch_coingecko_batch() -> list[dict]:
        """批量获取 CoinGecko 市场数据（单次请求）。"""
        ids = ",".join(c["id"] for c in _TRACKED)
        data = await safe_fetch(
            f"{COINGECKO}/coins/markets",
            params={
                "vs_currency": "usd",
                "ids": ids,
                "order": "market_cap_desc",
                "per_page": len(_TRACKED),
                "page": 1,
                "sparkline": "false",
            },
            ttl=300,
        )
        return data if isinstance(data, list) else []

    @staticmethod
    async def _fetch_coingecko_detail(coin_id: str) -> dict | None:
        """获取单币种详情（含情绪投票）。"""
        data = await safe_fetch(
            f"{COINGECKO}/coins/{coin_id}",
            params={
                "localization": "false",
                "tickers": "false",
                "market_data": "true",
                "community_data": "true",
                "developer_data": "false",
            },
            ttl=600,
        )
        return data

    @staticmethod
    async def _fetch_binance_tickers() -> dict:
        """获取 Binance 24h 行情（交易量+成交笔数）。"""
        data = await safe_fetch(f"{BINANCE}/ticker/24hr", ttl=120)
        if not isinstance(data, list):
            return {}
        result = {}
        for t in data:
            sym = t.get("symbol", "")
            result[sym] = {
                "volume": float(t.get("quoteVolume", 0)),
                "trades": int(t.get("count", 0)),
                "change": float(t.get("priceChangePercent", 0)),
            }
        return result

    @staticmethod
    async def _fetch_trending() -> list[dict]:
        """获取 CoinGecko 热门趋势。"""
        data = await safe_fetch(f"{COINGECKO}/search/trending", ttl=300)
        if not data:
            return []
        return [item.get("item", {}) for item in data.get("coins", [])[:10]]

    @staticmethod
    def _calc_galaxy_score(change_24h: float, change_7d: float, sentiment: float,
                           volume_rank: float, watchlist: int) -> int:
        """计算综合社交评分 (0-100)。"""
        # 价格动量 (0-30)
        momentum = min(30, max(0, 15 + change_24h * 1.0 + change_7d * 0.3))
        # 情绪分 (0-30)
        sent = sentiment * 0.3
        # 交易活跃度 (0-25)
        activity = min(25, volume_rank * 2.5)
        # 关注度 (0-15)
        watch = min(15, (watchlist / 200000) * 15) if watchlist else 8
        score = round(momentum + sent + activity + watch)
        return min(100, max(0, score))

    @staticmethod
    async def get_top_social_coins(limit: int = 15) -> dict:
        """获取社交热度排名。"""
        cg_data, binance_data, trending = await asyncio.gather(
            LunarCrushProvider._fetch_coingecko_batch(),
            LunarCrushProvider._fetch_binance_tickers(),
            LunarCrushProvider._fetch_trending(),
            return_exceptions=True,
        )

        if isinstance(cg_data, Exception):
            cg_data = []
        if isinstance(binance_data, Exception):
            binance_data = {}
        if isinstance(trending, Exception):
            trending = []

        # 热门趋势币种 set
        trending_ids = {t.get("id", "") for t in trending}

        # Binance 交易量排名
        tracked_pairs = {c["pair"]: c["sym"] for c in _TRACKED}
        volume_ranks = {}
        pair_volumes = []
        for c in _TRACKED:
            bdata = binance_data.get(c["pair"], {})
            pair_volumes.append((c["sym"], bdata.get("volume", 0)))
        pair_volumes.sort(key=lambda x: x[1], reverse=True)
        for rank, (sym, _) in enumerate(pair_volumes):
            volume_ranks[sym] = len(pair_volumes) - rank  # 高交易量 = 高分

        # 构建币种列表
        coins = []
        cg_map = {c.get("id", ""): c for c in cg_data}

        for tracked in _TRACKED:
            cg = cg_map.get(tracked["id"], {})
            bn = binance_data.get(tracked["pair"], {})

            if not cg:
                continue

            change_24h = cg.get("price_change_percentage_24h", 0) or 0
            # CoinGecko markets 没有 7d 变化，用 24h 估算
            change_7d = change_24h * 2.5  # 粗略估算

            # 情绪：用 CoinGecko 的 sentiment 或基于价格变化推算
            # markets 端点没有 sentiment，后面单独获取 BTC/ETH
            sentiment = 50 + change_24h * 2  # 基于价格变化的简单情绪
            sentiment = min(100, max(0, sentiment))

            volume = bn.get("volume", 0)
            trades = bn.get("trades", 0)
            vol_rank = volume_ranks.get(tracked["sym"], 5)

            watchlist = 0  # markets 端点没有这个字段

            galaxy = LunarCrushProvider._calc_galaxy_score(
                change_24h, change_7d, sentiment, vol_rank, watchlist
            )

            # 热门趋势加分
            if tracked["id"] in trending_ids:
                galaxy = min(100, galaxy + 10)

            coins.append({
                "symbol": tracked["sym"],
                "name": cg.get("name", ""),
                "price": cg.get("current_price", 0),
                "change_24h": round(change_24h, 2),
                "market_cap": cg.get("market_cap", 0),
                "galaxy_score": galaxy,
                "sentiment": round(sentiment),
                "social_volume": trades,  # 用成交笔数代表活跃度
                "volume_24h": round(volume),
                "trades_24h": trades,
                "social_dominance": 0,
                "is_trending": tracked["id"] in trending_ids,
                "interactions_24h": trades,
            })

        # 计算社交占比
        total_trades = sum(c.get("trades_24h", 0) for c in coins) or 1
        for c in coins:
            c["social_dominance"] = round(c.get("trades_24h", 0) / total_trades * 100, 1)

        # 按 galaxy_score 排序
        coins.sort(key=lambda x: x.get("galaxy_score", 0), reverse=True)

        return {"coins": coins[:limit], "count": len(coins)}

    @staticmethod
    async def get_coin_social(symbol: str) -> dict:
        """获取单个币种社交详情（含真实情绪数据）。"""
        sym_upper = symbol.upper()
        coin_id = None
        pair = None
        for c in _TRACKED:
            if c["sym"] == sym_upper:
                coin_id = c["id"]
                pair = c["pair"]
                break

        if not coin_id:
            return {"error": f"不支持的币种: {symbol}"}

        detail, bn_ticker = await asyncio.gather(
            LunarCrushProvider._fetch_coingecko_detail(coin_id),
            safe_fetch(f"{BINANCE}/ticker/24hr", params={"symbol": pair}, ttl=120),
            return_exceptions=True,
        )

        if isinstance(detail, Exception) or not detail:
            return {"error": f"无法获取 {symbol} 数据"}

        md = detail.get("market_data", {}) if isinstance(detail, dict) else {}
        cd = detail.get("community_data", {}) if isinstance(detail, dict) else {}

        sentiment_up = detail.get("sentiment_votes_up_percentage", 0) or 0
        sentiment_down = detail.get("sentiment_votes_down_percentage", 0) or 0
        watchlist = detail.get("watchlist_portfolio_users", 0) or 0

        change_24h = md.get("price_change_percentage_24h", 0) or 0
        change_7d = md.get("price_change_percentage_7d", 0) or 0

        # Binance 数据
        trades = 0
        volume = 0
        if isinstance(bn_ticker, dict) and "error" not in bn_ticker:
            trades = int(bn_ticker.get("count", 0))
            volume = float(bn_ticker.get("quoteVolume", 0))

        sentiment = sentiment_up if (sentiment_up + sentiment_down) > 0 else (50 + change_24h * 2)
        sentiment = min(100, max(0, sentiment))

        galaxy = LunarCrushProvider._calc_galaxy_score(
            change_24h, change_7d, sentiment, 10, watchlist
        )

        return {
            "symbol": sym_upper,
            "name": detail.get("name", ""),
            "price": md.get("current_price", {}).get("usd", 0),
            "change_24h": round(change_24h, 2),
            "change_7d": round(change_7d, 2),
            "market_cap": md.get("market_cap", {}).get("usd", 0),
            "galaxy_score": galaxy,
            "alt_rank": 0,
            "sentiment": round(sentiment),
            "sentiment_up": round(sentiment_up, 1),
            "sentiment_down": round(sentiment_down, 1),
            "watchlist_users": watchlist,
            "social_volume": trades,
            "volume_24h": round(volume),
            "trades_24h": trades,
            "twitter_followers": cd.get("twitter_followers", 0) or 0,
            "reddit_subscribers": cd.get("reddit_subscribers", 0) or 0,
            "reddit_active_48h": cd.get("reddit_accounts_active_48h", 0) or 0,
            "telegram_users": cd.get("telegram_channel_user_count", 0) or 0,
            "interactions_24h": trades,
            "social_dominance": 0,
        }

    @staticmethod
    async def get_trending_posts(symbol: str = "BTC", limit: int = 5) -> dict:
        """获取热门趋势。"""
        data = await safe_fetch(f"{COINGECKO}/search/trending", ttl=300)
        if not data:
            return {"posts": [], "symbol": symbol}

        posts = []
        for item in data.get("coins", [])[:limit]:
            c = item.get("item", {})
            posts.append({
                "title": f"{c.get('name', '')} ({c.get('symbol', '')}) — 热度排名 #{c.get('score', 0) + 1}",
                "source": "CoinGecko Trending",
                "sentiment": 60,
                "interactions": c.get("score", 0),
                "url": f"https://www.coingecko.com/en/coins/{c.get('id', '')}",
            })

        return {"symbol": symbol.upper(), "posts": posts}

    @staticmethod
    async def get_social_summary() -> dict:
        """获取综合社交摘要。"""
        top_coins, btc_social, eth_social = await asyncio.gather(
            LunarCrushProvider.get_top_social_coins(10),
            LunarCrushProvider.get_coin_social("BTC"),
            LunarCrushProvider.get_coin_social("ETH"),
            return_exceptions=True,
        )

        def safe(r):
            return r if not isinstance(r, Exception) else {"error": str(r)}

        return {
            "top_social_coins": safe(top_coins),
            "btc_social": safe(btc_social),
            "eth_social": safe(eth_social),
        }
