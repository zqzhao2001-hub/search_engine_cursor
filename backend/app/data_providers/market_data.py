"""
市场数据提供者 — CoinGecko (免费) + Binance (公开API)

提供：价格、成交量、市值、K线、涨跌榜、趋势币种
"""

import asyncio
from .base import safe_fetch

COINGECKO = "https://api.coingecko.com/api/v3"
BINANCE = "https://api.binance.com/api/v3"


class MarketDataProvider:

    # ── CoinGecko ──

    @staticmethod
    async def get_top_coins(limit: int = 20) -> dict:
        data = await safe_fetch(
            f"{COINGECKO}/coins/markets",
            params={
                "vs_currency": "usd",
                "order": "market_cap_desc",
                "per_page": limit,
                "page": 1,
                "sparkline": "false",
            },
            ttl=120,
        )
        if not data:
            return {"error": "无法获取市场数据", "coins": []}

        coins = []
        for c in data:
            coins.append({
                "symbol": c.get("symbol", "").upper(),
                "name": c.get("name"),
                "price": c.get("current_price"),
                "market_cap": c.get("market_cap"),
                "volume_24h": c.get("total_volume"),
                "change_24h": c.get("price_change_percentage_24h"),
                "ath": c.get("ath"),
                "ath_change": c.get("ath_change_percentage"),
            })
        return {"coins": coins}

    @staticmethod
    async def get_coin_detail(coin_id: str) -> dict:
        data = await safe_fetch(
            f"{COINGECKO}/coins/{coin_id}",
            params={
                "localization": "false",
                "tickers": "true",
                "market_data": "true",
                "community_data": "true",
                "developer_data": "false",
            },
            ttl=180,
        )
        if not data:
            return {"error": f"无法获取 {coin_id} 详情"}

        md = data.get("market_data", {})
        return {
            "name": data.get("name"),
            "symbol": data.get("symbol", "").upper(),
            "price_usd": md.get("current_price", {}).get("usd"),
            "market_cap": md.get("market_cap", {}).get("usd"),
            "total_volume": md.get("total_volume", {}).get("usd"),
            "high_24h": md.get("high_24h", {}).get("usd"),
            "low_24h": md.get("low_24h", {}).get("usd"),
            "change_24h_pct": md.get("price_change_percentage_24h"),
            "change_7d_pct": md.get("price_change_percentage_7d"),
            "change_30d_pct": md.get("price_change_percentage_30d"),
            "circulating_supply": md.get("circulating_supply"),
            "total_supply": md.get("total_supply"),
            "max_supply": md.get("max_supply"),
            "ath": md.get("ath", {}).get("usd"),
            "ath_change_pct": md.get("ath_change_percentage", {}).get("usd"),
            "atl": md.get("atl", {}).get("usd"),
            "fdv": md.get("fully_diluted_valuation", {}).get("usd"),
            "community": {
                "twitter_followers": data.get("community_data", {}).get("twitter_followers"),
                "reddit_subscribers": data.get("community_data", {}).get("reddit_subscribers"),
            },
            "description": (data.get("description", {}).get("en") or "")[:500],
        }

    @staticmethod
    async def get_trending() -> dict:
        data = await safe_fetch(f"{COINGECKO}/search/trending", ttl=300)
        if not data:
            return {"trending": []}
        coins = []
        for item in data.get("coins", [])[:10]:
            c = item.get("item", {})
            coins.append({
                "name": c.get("name"),
                "symbol": c.get("symbol"),
                "market_cap_rank": c.get("market_cap_rank"),
                "score": c.get("score"),
            })
        return {"trending": coins}

    @staticmethod
    async def get_global_market() -> dict:
        data = await safe_fetch(f"{COINGECKO}/global", ttl=180)
        if not data:
            return {"error": "无法获取全球市场数据"}
        gd = data.get("data", {})
        return {
            "total_market_cap_usd": gd.get("total_market_cap", {}).get("usd"),
            "total_volume_24h_usd": gd.get("total_volume", {}).get("usd"),
            "btc_dominance": gd.get("market_cap_percentage", {}).get("btc"),
            "eth_dominance": gd.get("market_cap_percentage", {}).get("eth"),
            "active_cryptos": gd.get("active_cryptocurrencies"),
            "market_cap_change_24h_pct": gd.get("market_cap_change_percentage_24h_usd"),
        }

    # ── Binance ──

    @staticmethod
    async def get_binance_klines(symbol: str = "BTCUSDT", interval: str = "1d", limit: int = 7) -> dict:
        data = await safe_fetch(
            f"{BINANCE}/klines",
            params={"symbol": symbol.upper(), "interval": interval, "limit": limit},
            ttl=120,
        )
        if not data:
            return {"error": f"无法获取 {symbol} K线数据"}

        klines = []
        for k in data:
            klines.append({
                "open_time": k[0],
                "open": float(k[1]),
                "high": float(k[2]),
                "low": float(k[3]),
                "close": float(k[4]),
                "volume": float(k[5]),
                "close_time": k[6],
                "quote_volume": float(k[7]),
                "trades_count": k[8],
            })
        return {"symbol": symbol.upper(), "interval": interval, "klines": klines}

    @staticmethod
    async def get_binance_24h_ticker(symbol: str = "BTCUSDT") -> dict:
        data = await safe_fetch(
            f"{BINANCE}/ticker/24hr",
            params={"symbol": symbol.upper()},
            ttl=60,
        )
        if not data:
            return {"error": f"无法获取 {symbol} 24h行情"}
        return {
            "symbol": data.get("symbol"),
            "price_change_pct": float(data.get("priceChangePercent", 0)),
            "weighted_avg_price": float(data.get("weightedAvgPrice", 0)),
            "last_price": float(data.get("lastPrice", 0)),
            "high_price": float(data.get("highPrice", 0)),
            "low_price": float(data.get("lowPrice", 0)),
            "volume": float(data.get("volume", 0)),
            "quote_volume": float(data.get("quoteVolume", 0)),
            "trades_count": data.get("count"),
        }

    @staticmethod
    async def get_binance_orderbook(symbol: str = "BTCUSDT", limit: int = 10) -> dict:
        data = await safe_fetch(
            f"{BINANCE}/depth",
            params={"symbol": symbol.upper(), "limit": limit},
            ttl=30,
        )
        if not data:
            return {"error": f"无法获取 {symbol} 订单簿"}

        bids = [[float(p), float(q)] for p, q in data.get("bids", [])[:5]]
        asks = [[float(p), float(q)] for p, q in data.get("asks", [])[:5]]

        bid_total = sum(q for _, q in bids)
        ask_total = sum(q for _, q in asks)

        return {
            "symbol": symbol.upper(),
            "top_bids": bids,
            "top_asks": asks,
            "bid_volume": bid_total,
            "ask_volume": ask_total,
            "buy_sell_ratio": round(bid_total / ask_total, 3) if ask_total > 0 else None,
        }
