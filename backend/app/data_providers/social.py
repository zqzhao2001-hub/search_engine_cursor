"""
社交媒体 & 新闻数据提供者

多源新闻聚合：CoinTelegraph / CoinDesk / TheBlock / Decrypt / Bitcoin Magazine / WuBlockchain / DeFiPrime
社交数据：Reddit r/CryptoCurrency / CoinGecko 社交指标
"""

import asyncio
import re
from datetime import datetime
from .base import safe_fetch

RSS2JSON = "https://api.rss2json.com/v1/api.json"

NEWS_FEEDS = [
    {
        "name": "CoinTelegraph",
        "rss": "https://cointelegraph.com/rss",
        "lang": "en",
        "category": "综合",
        "icon": "📰",
    },
    {
        "name": "CoinDesk",
        "rss": "https://www.coindesk.com/arc/outboundfeeds/rss/",
        "lang": "en",
        "category": "综合",
        "icon": "📰",
    },
    {
        "name": "The Block",
        "rss": "https://www.theblock.co/rss.xml",
        "lang": "en",
        "category": "深度",
        "icon": "🔍",
    },
    {
        "name": "Decrypt",
        "rss": "https://decrypt.co/feed",
        "lang": "en",
        "category": "综合",
        "icon": "📰",
    },
    {
        "name": "Bitcoin Magazine",
        "rss": "https://bitcoinmagazine.com/feed",
        "lang": "en",
        "category": "BTC",
        "icon": "₿",
    },
    {
        "name": "Wu Blockchain",
        "rss": "https://wublock.substack.com/feed",
        "lang": "en/cn",
        "category": "亚洲视角",
        "icon": "🌏",
    },
    {
        "name": "DeFiPrime",
        "rss": "https://defiprime.com/feed.xml",
        "lang": "en",
        "category": "DeFi",
        "icon": "🌾",
    },
]


def _clean_html(text: str) -> str:
    if not text:
        return ""
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"&nbsp;", " ", text)
    text = re.sub(r"&amp;", "&", text)
    text = re.sub(r"&lt;", "<", text)
    text = re.sub(r"&gt;", ">", text)
    text = re.sub(r"&#\d+;", "", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


async def _fetch_rss_feed(feed: dict) -> list[dict]:
    data = await safe_fetch(
        RSS2JSON,
        params={"rss_url": feed["rss"]},
        ttl=300,
    )
    if not data or data.get("status") != "ok":
        return []

    articles = []
    for item in data.get("items", [])[:8]:
        desc = _clean_html(item.get("description") or "")
        content = _clean_html(item.get("content") or "")
        summary = desc[:200] if desc else content[:200]

        articles.append({
            "title": item.get("title", "").strip(),
            "url": item.get("link") or item.get("guid", ""),
            "source": feed["name"],
            "source_icon": feed["icon"],
            "category": feed["category"],
            "published_at": item.get("pubDate", ""),
            "summary": summary,
            "thumbnail": item.get("thumbnail") or item.get("enclosure", {}).get("link", ""),
        })
    return articles


class SocialDataProvider:

    @staticmethod
    async def get_crypto_news() -> dict:
        """并行获取所有 RSS 新闻源。"""
        tasks = [_fetch_rss_feed(feed) for feed in NEWS_FEEDS]
        results = await asyncio.gather(*tasks, return_exceptions=True)

        all_articles = []
        source_stats = {}

        for i, result in enumerate(results):
            feed_name = NEWS_FEEDS[i]["name"]
            if isinstance(result, list) and result:
                all_articles.extend(result)
                source_stats[feed_name] = len(result)
            else:
                source_stats[feed_name] = 0

        all_articles.sort(key=lambda x: x.get("published_at", ""), reverse=True)

        return {
            "news": all_articles[:30],
            "total": len(all_articles),
            "sources": source_stats,
            "fetched_at": datetime.now().isoformat(),
        }

    @staticmethod
    async def get_news_by_category() -> dict:
        """按分类聚合新闻。"""
        raw = await SocialDataProvider.get_crypto_news()
        articles = raw.get("news", [])

        categorized = {}
        for a in articles:
            cat = a.get("category", "综合")
            if cat not in categorized:
                categorized[cat] = []
            categorized[cat].append(a)

        return {
            "categories": categorized,
            "fetched_at": raw.get("fetched_at"),
        }

    @staticmethod
    async def get_reddit_crypto() -> dict:
        """Reddit r/CryptoCurrency 热帖。"""
        data = await safe_fetch(
            "https://www.reddit.com/r/CryptoCurrency/hot.json",
            params={"limit": 15},
            headers={"User-Agent": "Web3Agent/2.0"},
            ttl=300,
        )
        if not data or "data" not in data:
            return {"posts": []}

        posts = []
        for child in data["data"].get("children", [])[:15]:
            d = child.get("data", {})
            if d.get("stickied"):
                continue
            posts.append({
                "title": d.get("title"),
                "score": d.get("score"),
                "num_comments": d.get("num_comments"),
                "url": f"https://reddit.com{d.get('permalink', '')}",
                "author": d.get("author"),
                "created_utc": d.get("created_utc"),
                "selftext": _clean_html((d.get("selftext") or "")[:200]),
                "flair": d.get("link_flair_text", ""),
            })
        return {"posts": posts}

    @staticmethod
    async def get_reddit_defi() -> dict:
        """Reddit r/defi 热帖。"""
        data = await safe_fetch(
            "https://www.reddit.com/r/defi/hot.json",
            params={"limit": 10},
            headers={"User-Agent": "Web3Agent/2.0"},
            ttl=300,
        )
        if not data or "data" not in data:
            return {"posts": []}

        posts = []
        for child in data["data"].get("children", [])[:10]:
            d = child.get("data", {})
            if d.get("stickied"):
                continue
            posts.append({
                "title": d.get("title"),
                "score": d.get("score"),
                "num_comments": d.get("num_comments"),
                "url": f"https://reddit.com{d.get('permalink', '')}",
                "author": d.get("author"),
                "flair": d.get("link_flair_text", ""),
            })
        return {"posts": posts}

    @staticmethod
    async def get_crypto_social_stats(coin_id: str = "bitcoin") -> dict:
        """从 CoinGecko 获取社交媒体指标。"""
        data = await safe_fetch(
            f"https://api.coingecko.com/api/v3/coins/{coin_id}",
            params={"localization": "false", "community_data": "true", "developer_data": "true"},
            ttl=600,
        )
        if not data:
            return {"error": f"无法获取 {coin_id} 社交数据"}

        cd = data.get("community_data", {})
        dd = data.get("developer_data", {})
        return {
            "coin": coin_id,
            "community": {
                "twitter_followers": cd.get("twitter_followers"),
                "reddit_subscribers": cd.get("reddit_subscribers"),
                "reddit_active_accounts": cd.get("reddit_accounts_active_48h"),
                "telegram_members": cd.get("telegram_channel_user_count"),
            },
            "developer": {
                "github_forks": dd.get("forks"),
                "github_stars": dd.get("stars"),
                "total_issues": dd.get("total_issues"),
                "closed_issues": dd.get("closed_issues"),
                "commit_count_4w": dd.get("commit_count_4_weeks"),
            },
            "sentiment_up_pct": data.get("sentiment_votes_up_percentage"),
            "sentiment_down_pct": data.get("sentiment_votes_down_percentage"),
            "watchlist_users": data.get("watchlist_portfolio_users"),
        }

    @staticmethod
    async def get_all_social() -> dict:
        """获取所有社交数据。"""
        news, reddit_crypto, reddit_defi = await asyncio.gather(
            SocialDataProvider.get_crypto_news(),
            SocialDataProvider.get_reddit_crypto(),
            SocialDataProvider.get_reddit_defi(),
            return_exceptions=True,
        )

        return {
            "news": news.get("news", []) if isinstance(news, dict) else [],
            "news_sources": news.get("sources", {}) if isinstance(news, dict) else {},
            "reddit_crypto": reddit_crypto.get("posts", []) if isinstance(reddit_crypto, dict) else [],
            "reddit_defi": reddit_defi.get("posts", []) if isinstance(reddit_defi, dict) else [],
            "fetched_at": datetime.now().isoformat(),
        }
