"""
情绪指标提供者 — 恐惧贪婪指数 + 市场情绪综合分析

提供：恐惧贪婪指数、多空比、资金费率、清算数据
"""

import asyncio
from .base import safe_fetch

ALTERNATIVE_ME = "https://api.alternative.me"
COINGLASS_PUB = "https://open-api.coinglass.com/public/v2"


class SentimentProvider:

    @staticmethod
    async def get_fear_greed_index() -> dict:
        data = await safe_fetch(
            f"{ALTERNATIVE_ME}/fng/",
            params={"limit": 7, "format": "json"},
            ttl=600,
        )
        if not data or "data" not in data:
            return {"error": "无法获取恐惧贪婪指数"}

        entries = data["data"]
        current = entries[0] if entries else {}
        history = []
        for e in entries:
            history.append({
                "value": int(e.get("value", 0)),
                "classification": e.get("value_classification"),
                "timestamp": e.get("timestamp"),
            })

        value = int(current.get("value", 50))
        if value <= 25:
            signal = "极度恐惧 — 可能是买入机会（逆向思维）"
        elif value <= 45:
            signal = "恐惧 — 市场偏悲观，注意风险但也有机会"
        elif value <= 55:
            signal = "中性 — 市场观望情绪，建议谨慎操作"
        elif value <= 75:
            signal = "贪婪 — 市场偏乐观，注意追高风险"
        else:
            signal = "极度贪婪 — 高风险区域，警惕回调"

        return {
            "current_value": value,
            "classification": current.get("value_classification"),
            "signal": signal,
            "history_7d": history,
        }

    @staticmethod
    async def get_btc_long_short_ratio() -> dict:
        data = await safe_fetch(
            "https://fapi.binance.com/futures/data/globalLongShortAccountRatio",
            params={"symbol": "BTCUSDT", "period": "1h", "limit": 12},
            ttl=120,
        )
        if not data:
            return {"error": "无法获取多空比数据"}

        latest = data[0] if data else {}
        ratio = float(latest.get("longShortRatio", 1))

        if ratio > 1.5:
            signal = "多头情绪极高，警惕空头反转"
        elif ratio > 1.1:
            signal = "多头占优，市场偏看涨"
        elif ratio > 0.9:
            signal = "多空均衡，方向不明"
        elif ratio > 0.7:
            signal = "空头占优，市场偏看跌"
        else:
            signal = "空头情绪极高，可能出现空头回补反弹"

        history = [
            {
                "long_pct": round(float(d.get("longAccount", 0)) * 100, 1),
                "short_pct": round(float(d.get("shortAccount", 0)) * 100, 1),
                "ratio": float(d.get("longShortRatio", 0)),
            }
            for d in data[:6]
        ]

        return {
            "long_short_ratio": ratio,
            "long_pct": round(float(latest.get("longAccount", 0)) * 100, 1),
            "short_pct": round(float(latest.get("shortAccount", 0)) * 100, 1),
            "signal": signal,
            "recent_history": history,
        }

    @staticmethod
    async def get_funding_rates() -> dict:
        data = await safe_fetch(
            "https://fapi.binance.com/fapi/v1/fundingRate",
            params={"symbol": "BTCUSDT", "limit": 10},
            ttl=120,
        )
        if not data:
            return {"error": "无法获取资金费率"}

        latest = data[-1] if data else {}
        rate = float(latest.get("fundingRate", 0))

        if rate > 0.001:
            signal = "高正费率 — 多头拥挤，付费持多，回调风险增大"
        elif rate > 0:
            signal = "正费率 — 多头占优，市场偏看涨"
        elif rate > -0.001:
            signal = "负费率 — 空头占优，市场偏看跌"
        else:
            signal = "高负费率 — 空头拥挤，空头回补可能引发反弹"

        return {
            "current_rate": rate,
            "rate_pct": f"{rate * 100:.4f}%",
            "signal": signal,
            "recent_rates": [
                {"rate": float(d.get("fundingRate", 0)), "time": d.get("fundingTime")}
                for d in data[-5:]
            ],
        }

    @staticmethod
    async def get_open_interest() -> dict:
        data = await safe_fetch(
            "https://fapi.binance.com/fapi/v1/openInterest",
            params={"symbol": "BTCUSDT"},
            ttl=60,
        )
        if not data:
            return {"error": "无法获取持仓量数据"}

        return {
            "symbol": "BTCUSDT",
            "open_interest": float(data.get("openInterest", 0)),
        }

    @staticmethod
    async def get_composite_sentiment() -> dict:
        """综合情绪打分。"""
        fg, ls, fr = await asyncio.gather(
            SentimentProvider.get_fear_greed_index(),
            SentimentProvider.get_btc_long_short_ratio(),
            SentimentProvider.get_funding_rates(),
        )

        scores = []

        fg_val = fg.get("current_value", 50)
        scores.append(fg_val)

        ls_ratio = ls.get("long_short_ratio", 1)
        ls_score = min(max(ls_ratio * 50, 0), 100)
        scores.append(ls_score)

        fund_rate = fr.get("current_rate", 0)
        fr_score = 50 + fund_rate * 10000
        fr_score = min(max(fr_score, 0), 100)
        scores.append(fr_score)

        composite = sum(scores) / len(scores) if scores else 50

        if composite < 25:
            overall = "极度恐惧"
        elif composite < 40:
            overall = "偏恐惧"
        elif composite < 60:
            overall = "中性"
        elif composite < 75:
            overall = "偏贪婪"
        else:
            overall = "极度贪婪"

        return {
            "composite_score": round(composite, 1),
            "overall_sentiment": overall,
            "components": {
                "fear_greed": fg,
                "long_short": ls,
                "funding_rate": fr,
            },
        }
