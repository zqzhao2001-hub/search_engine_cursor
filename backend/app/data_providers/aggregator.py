"""
数据聚合器 — 并行获取所有数据源，构建 LLM 上下文。

采用 "快速返回" 策略：所有数据并行获取，单个失败不影响整体。
"""

import asyncio
from datetime import datetime

from .market_data import MarketDataProvider
from .chain_data import ChainDataProvider
from .sentiment import SentimentProvider
from .social import SocialDataProvider
from .lunarcrush import LunarCrushProvider


class DataAggregator:

    @staticmethod
    async def get_market_overview() -> dict:
        """快速获取市场概览（用于每次对话上下文）。"""
        results = await asyncio.gather(
            MarketDataProvider.get_global_market(),
            MarketDataProvider.get_top_coins(10),
            MarketDataProvider.get_trending(),
            SentimentProvider.get_fear_greed_index(),
            SentimentProvider.get_btc_long_short_ratio(),
            LunarCrushProvider.get_top_social_coins(5),
            return_exceptions=True,
        )

        return {
            "global_market": results[0] if not isinstance(results[0], Exception) else {},
            "top_coins": results[1] if not isinstance(results[1], Exception) else {},
            "trending": results[2] if not isinstance(results[2], Exception) else {},
            "fear_greed": results[3] if not isinstance(results[3], Exception) else {},
            "long_short": results[4] if not isinstance(results[4], Exception) else {},
            "social_hottest": results[5] if not isinstance(results[5], Exception) else {},
            "timestamp": datetime.now().isoformat(),
        }

    @staticmethod
    async def get_full_context() -> dict:
        """获取完整数据上下文（用于深度分析请求）。"""
        results = await asyncio.gather(
            MarketDataProvider.get_global_market(),
            MarketDataProvider.get_top_coins(15),
            MarketDataProvider.get_trending(),
            MarketDataProvider.get_binance_24h_ticker("BTCUSDT"),
            MarketDataProvider.get_binance_24h_ticker("ETHUSDT"),
            SentimentProvider.get_composite_sentiment(),
            ChainDataProvider.get_defi_tvl_overview(),
            ChainDataProvider.get_top_yields(10),
            ChainDataProvider.get_dex_volumes(),
            ChainDataProvider.get_eth_gas(),
            SocialDataProvider.get_crypto_news(),
            LunarCrushProvider.get_social_summary(),
            return_exceptions=True,
        )

        def safe(r):
            return r if not isinstance(r, Exception) else {"error": str(r)}

        return {
            "global_market": safe(results[0]),
            "top_coins": safe(results[1]),
            "trending": safe(results[2]),
            "btc_ticker": safe(results[3]),
            "eth_ticker": safe(results[4]),
            "sentiment": safe(results[5]),
            "defi_tvl": safe(results[6]),
            "top_yields": safe(results[7]),
            "dex_volumes": safe(results[8]),
            "gas": safe(results[9]),
            "news": safe(results[10]),
            "lunarcrush": safe(results[11]),
            "timestamp": datetime.now().isoformat(),
        }

    @staticmethod
    def format_for_llm(data: dict) -> str:
        """将聚合数据格式化为 LLM 可读的文本。"""
        lines = ["📊 === 实时 Web3 数据概览 ===\n"]

        # 全球市场
        gm = data.get("global_market", {})
        if gm and "error" not in gm:
            cap = gm.get("total_market_cap_usd")
            vol = gm.get("total_volume_24h_usd")
            btc_d = gm.get("btc_dominance")
            change = gm.get("market_cap_change_24h_pct")
            lines.append("【全球市场】")
            if cap:
                lines.append(f"  总市值: ${cap/1e12:.2f}T | 24h成交量: ${vol/1e9:.1f}B" if vol else f"  总市值: ${cap/1e12:.2f}T")
            if btc_d:
                lines.append(f"  BTC占比: {btc_d:.1f}% | ETH占比: {gm.get('eth_dominance', 0):.1f}%")
            if change:
                lines.append(f"  24h市值变化: {change:+.2f}%")
            lines.append("")

        # Top 币种
        tc = data.get("top_coins", {})
        coins = tc.get("coins", [])
        if coins:
            lines.append("【主要币种行情 Top10】")
            for c in coins[:10]:
                sym = c.get("symbol", "?")
                price = c.get("price", 0)
                ch24 = c.get("change_24h")
                mcap = c.get("market_cap", 0)
                ch24_s = f"{ch24:+.1f}%" if ch24 is not None else "N/A"
                lines.append(f"  {sym}: ${price:,.2f} | 24h: {ch24_s} | 市值: ${mcap/1e9:.1f}B")
            lines.append("")

        # BTC/ETH 详情
        for key, label in [("btc_ticker", "BTC"), ("eth_ticker", "ETH")]:
            tk = data.get(key, {})
            if tk and "error" not in tk:
                lines.append(f"【{label} 交易详情 (Binance 24h)】")
                lines.append(f"  价格: ${tk.get('last_price', 0):,.2f} | 涨跌: {tk.get('price_change_pct', 0):+.2f}%")
                lines.append(f"  最高: ${tk.get('high_price', 0):,.2f} | 最低: ${tk.get('low_price', 0):,.2f}")
                lines.append(f"  成交量: {tk.get('volume', 0):,.0f} | 成交笔数: {tk.get('trades_count', 0):,}")
                lines.append("")

        # 趋势币种
        trending = data.get("trending", {}).get("trending", [])
        if trending:
            lines.append("【热门趋势币种】")
            for t in trending[:5]:
                lines.append(f"  {t.get('name')} ({t.get('symbol')}) — 排名 #{t.get('market_cap_rank', 'N/A')}")
            lines.append("")

        # 情绪指标
        sentiment = data.get("sentiment", {})
        if sentiment and "error" not in sentiment:
            lines.append("【市场情绪指标】")
            lines.append(f"  综合评分: {sentiment.get('composite_score', 'N/A')}/100 — {sentiment.get('overall_sentiment', 'N/A')}")

            fg = sentiment.get("components", {}).get("fear_greed", {})
            if fg and "error" not in fg:
                lines.append(f"  恐惧贪婪指数: {fg.get('current_value')}/100 ({fg.get('classification')}) — {fg.get('signal', '')}")

            ls = sentiment.get("components", {}).get("long_short", {})
            if ls and "error" not in ls:
                lines.append(f"  BTC多空比: {ls.get('long_short_ratio', 'N/A')} (多:{ls.get('long_pct')}% / 空:{ls.get('short_pct')}%) — {ls.get('signal', '')}")

            fr = sentiment.get("components", {}).get("funding_rate", {})
            if fr and "error" not in fr:
                lines.append(f"  资金费率: {fr.get('rate_pct')} — {fr.get('signal', '')}")
            lines.append("")
        else:
            fg_only = data.get("fear_greed", {})
            if fg_only and "error" not in fg_only:
                lines.append("【恐惧贪婪指数】")
                lines.append(f"  {fg_only.get('current_value')}/100 ({fg_only.get('classification')}) — {fg_only.get('signal', '')}")
                lines.append("")

        # DeFi TVL
        defi = data.get("defi_tvl", {})
        protos = defi.get("top_protocols", [])
        if protos:
            lines.append("【DeFi TVL Top10】")
            for p in protos[:10]:
                tvl = p.get("tvl", 0)
                ch1d = p.get("change_1d")
                ch_s = f" ({ch1d:+.1f}%)" if ch1d else ""
                lines.append(f"  {p.get('name')}: ${tvl/1e9:.2f}B{ch_s} [{p.get('category', '')}]")
            lines.append("")

        # DeFi 收益率
        yields = data.get("top_yields", {})
        stable_y = yields.get("top_stable_yields", [])
        if stable_y:
            lines.append("【稳定币高收益池 Top5】")
            for y in stable_y[:5]:
                lines.append(f"  {y.get('project')}/{y.get('chain')} — {y.get('symbol')}: APY {y.get('apy')}% (TVL: ${y.get('tvl_usd', 0)/1e6:.1f}M)")
            lines.append("")

        # DEX 交易量
        dex = data.get("dex_volumes", {})
        dexes = dex.get("dexes", [])
        if dexes:
            total_v = dex.get("total_volume_24h")
            lines.append(f"【DEX 24h交易量" + (f" 总计: ${total_v/1e9:.1f}B】" if total_v else "】"))
            for d in dexes[:5]:
                v24 = d.get("volume_24h")
                v_s = f"${v24/1e6:.0f}M" if v24 else "N/A"
                lines.append(f"  {d.get('name')}: {v_s}")
            lines.append("")

        # Gas
        gas = data.get("gas", {})
        if gas and "error" not in gas:
            lines.append("【ETH Gas费】")
            lines.append(f"  慢: {gas.get('low_gwei') or gas.get('slow')} Gwei | 标准: {gas.get('standard_gwei') or gas.get('standard')} Gwei | 快: {gas.get('fast_gwei') or gas.get('fast')} Gwei")
            lines.append("")

        # 新闻
        news_data = data.get("news", {})
        news_list = news_data.get("news", []) if isinstance(news_data, dict) else []
        if news_list:
            lines.append("【最新加密新闻 (多源聚合)】")
            for n in news_list[:10]:
                title = n.get("title", "")
                source = n.get("source", "")
                icon = n.get("source_icon", "📰")
                cat = n.get("category", "")
                summary = n.get("summary", "")[:100]
                lines.append(f"  {icon} [{source}] {title}")
                if summary:
                    lines.append(f"    摘要: {summary}")
            lines.append("")

            sources = news_data.get("sources", {})
            if sources:
                active = [f"{k}({v})" for k, v in sources.items() if v > 0]
                if active:
                    lines.append(f"  新闻来源: {', '.join(active)}")
                    lines.append("")

        # LunarCrush 社交数据
        lc = data.get("lunarcrush", {})
        if lc and "error" not in lc:
            # 社交热度排名
            top_social = lc.get("top_social_coins", {})
            social_coins = top_social.get("coins", []) if isinstance(top_social, dict) else []
            if social_coins:
                lines.append("【🌙 LunarCrush 社交热度排名】")
                for sc in social_coins[:10]:
                    sym = sc.get("symbol", "?")
                    gs = sc.get("galaxy_score", 0)
                    sv = sc.get("social_volume", 0)
                    sent = sc.get("sentiment", 0)
                    sd = sc.get("social_dominance", 0)
                    inter = sc.get("interactions_24h", 0)
                    sent_label = "看涨" if sent and sent > 60 else ("看跌" if sent and sent < 40 else "中性")
                    lines.append(f"  {sym}: Galaxy Score {gs}/100 | 社交量 {sv:,} | 情绪 {sent_label}({sent}) | 社交占比 {sd:.1f}% | 互动 {inter:,}")
                lines.append("")

            # BTC 社交详情
            btc_s = lc.get("btc_social", {})
            if btc_s and "error" not in btc_s:
                lines.append("【🌙 BTC 社交情绪 (LunarCrush)】")
                lines.append(f"  Galaxy Score: {btc_s.get('galaxy_score', 0)}/100 | AltRank: #{btc_s.get('alt_rank', 'N/A')}")
                lines.append(f"  社交量: {btc_s.get('social_volume', 0):,} | 互动: {btc_s.get('interactions_24h', 0):,} | 贡献者: {btc_s.get('social_contributors', 0):,}")
                btc_sent = btc_s.get("sentiment", 0)
                btc_sent_label = "看涨" if btc_sent and btc_sent > 60 else ("看跌" if btc_sent and btc_sent < 40 else "中性")
                lines.append(f"  情绪: {btc_sent_label} ({btc_sent}/100) | 社交占比: {btc_s.get('social_dominance', 0):.1f}%")
                lines.append("")

            # ETH 社交详情
            eth_s = lc.get("eth_social", {})
            if eth_s and "error" not in eth_s:
                lines.append("【🌙 ETH 社交情绪 (LunarCrush)】")
                lines.append(f"  Galaxy Score: {eth_s.get('galaxy_score', 0)}/100 | AltRank: #{eth_s.get('alt_rank', 'N/A')}")
                lines.append(f"  社交量: {eth_s.get('social_volume', 0):,} | 互动: {eth_s.get('interactions_24h', 0):,}")
                eth_sent = eth_s.get("sentiment", 0)
                eth_sent_label = "看涨" if eth_sent and eth_sent > 60 else ("看跌" if eth_sent and eth_sent < 40 else "中性")
                lines.append(f"  情绪: {eth_sent_label} ({eth_sent}/100)")
                lines.append("")
        else:
            # 市场概览中的简要社交数据
            sh = data.get("social_hottest", {})
            social_coins = sh.get("coins", []) if isinstance(sh, dict) else []
            if social_coins:
                lines.append("【🌙 社交热度 Top5 (LunarCrush)】")
                for sc in social_coins[:5]:
                    lines.append(f"  {sc.get('symbol', '?')}: Galaxy {sc.get('galaxy_score', 0)} | 社交量 {sc.get('social_volume', 0):,} | 情绪 {sc.get('sentiment', 0)}")
                lines.append("")

        lines.append(f"数据更新时间: {data.get('timestamp', 'N/A')}")
        return "\n".join(lines)

    @staticmethod
    def format_market_overview(data: dict) -> str:
        """快速概览格式化（轻量版）。"""
        lines = ["📊 市场快照:\n"]

        gm = data.get("global_market", {})
        if gm and "error" not in gm:
            cap = gm.get("total_market_cap_usd")
            if cap:
                lines.append(f"总市值: ${cap/1e12:.2f}T | BTC占比: {gm.get('btc_dominance', 0):.1f}%")

        tc = data.get("top_coins", {}).get("coins", [])
        for c in tc[:5]:
            ch24 = c.get("change_24h")
            lines.append(f"{c.get('symbol', '?')}: ${c.get('price', 0):,.2f} ({ch24:+.1f}%)" if ch24 is not None else f"{c.get('symbol')}: ${c.get('price', 0):,.2f}")

        fg = data.get("fear_greed", {})
        if fg and "error" not in fg:
            lines.append(f"\n恐惧贪婪: {fg.get('current_value')}/100 ({fg.get('classification')})")

        return "\n".join(lines)
