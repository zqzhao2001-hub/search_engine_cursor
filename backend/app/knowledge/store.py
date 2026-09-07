"""
知识库持久化存储 — JSON 文件 + 内存索引
按主题分类，带时间戳、置信度、来源追踪
"""

import json
import os
import time
import threading
from pathlib import Path
from datetime import datetime

_KB_DIR = Path(__file__).resolve().parent.parent.parent / "knowledge_base"
_KB_DIR.mkdir(exist_ok=True)

_INDEX_FILE = _KB_DIR / "index.json"
_lock = threading.Lock()


def _ts():
    return datetime.utcnow().isoformat(timespec="seconds") + "Z"


class KnowledgeStore:
    """线程安全的 JSON 知识库"""

    _entries: list[dict] = []
    _loaded = False

    # ── 主题分类 ──
    TOPICS = [
        "market_analysis",      # 行情趋势分析
        "defi_insights",        # DeFi 协议与收益洞察
        "onchain_patterns",     # 链上数据规律
        "sentiment_signals",    # 情绪信号解读
        "news_digest",          # 新闻摘要与影响
        "trading_strategies",   # 交易策略总结
        "risk_alerts",          # 风险预警
        "protocol_updates",     # 协议/项目更新
        "macro_crypto",         # 宏观与加密关联
        "emerging_narratives",  # 新兴叙事/热点
    ]

    TOPIC_LABELS = {
        "market_analysis": "行情趋势",
        "defi_insights": "DeFi 洞察",
        "onchain_patterns": "链上规律",
        "sentiment_signals": "情绪信号",
        "news_digest": "新闻摘要",
        "trading_strategies": "交易策略",
        "risk_alerts": "风险预警",
        "protocol_updates": "协议更新",
        "macro_crypto": "宏观关联",
        "emerging_narratives": "新兴叙事",
    }

    @classmethod
    def _ensure_loaded(cls):
        if cls._loaded:
            return
        with _lock:
            if cls._loaded:
                return
            if _INDEX_FILE.exists():
                try:
                    cls._entries = json.loads(_INDEX_FILE.read_text("utf-8"))
                except Exception:
                    cls._entries = []
            cls._loaded = True

    @classmethod
    def _save(cls):
        tmp = _INDEX_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(cls._entries, ensure_ascii=False, indent=2), "utf-8")
        tmp.replace(_INDEX_FILE)

    @classmethod
    def add(cls, topic: str, title: str, content: str,
            key_points: list[str] | None = None,
            data_sources: list[str] | None = None,
            confidence: float = 0.8) -> dict:
        """写入一条知识"""
        cls._ensure_loaded()
        entry = {
            "id": f"kb-{int(time.time() * 1000)}",
            "topic": topic,
            "title": title,
            "content": content,
            "key_points": key_points or [],
            "data_sources": data_sources or [],
            "confidence": round(min(1.0, max(0.0, confidence)), 2),
            "created_at": _ts(),
            "learn_cycle": cls.get_stats().get("total_cycles", 0),
        }
        with _lock:
            cls._entries.append(entry)
            # 每个主题最多保留 50 条，自动淘汰旧的
            topic_entries = [e for e in cls._entries if e["topic"] == topic]
            if len(topic_entries) > 50:
                oldest_ids = {e["id"] for e in topic_entries[:-50]}
                cls._entries = [e for e in cls._entries if e["id"] not in oldest_ids]
            cls._save()
        return entry

    @classmethod
    def query(cls, topic: str | None = None, limit: int = 20,
              keyword: str | None = None) -> list[dict]:
        """查询知识条目"""
        cls._ensure_loaded()
        results = list(cls._entries)
        if topic:
            results = [e for e in results if e["topic"] == topic]
        if keyword:
            kw = keyword.lower()
            results = [e for e in results
                       if kw in e.get("title", "").lower()
                       or kw in e.get("content", "").lower()
                       or any(kw in kp.lower() for kp in e.get("key_points", []))]
        results.sort(key=lambda e: e.get("created_at", ""), reverse=True)
        return results[:limit]

    @classmethod
    def get_latest_by_topic(cls, limit_per_topic: int = 3) -> dict[str, list[dict]]:
        """每个主题取最新 N 条"""
        cls._ensure_loaded()
        result = {}
        for topic in cls.TOPICS:
            items = [e for e in cls._entries if e["topic"] == topic]
            items.sort(key=lambda e: e.get("created_at", ""), reverse=True)
            if items:
                result[topic] = items[:limit_per_topic]
        return result

    @classmethod
    def build_context_for_chat(cls, user_msg: str = "", max_tokens_approx: int = 3000) -> str:
        """为聊天构建知识上下文：根据用户消息匹配相关知识"""
        cls._ensure_loaded()
        if not cls._entries:
            return ""

        msg_lower = user_msg.lower()

        topic_keywords = {
            "market_analysis": ["行情", "btc", "eth", "价格", "涨", "跌", "趋势", "分析", "market", "价位"],
            "defi_insights": ["defi", "收益", "apy", "tvl", "流动性", "质押", "借贷", "yield"],
            "onchain_patterns": ["链上", "gas", "dex", "交易量", "活跃", "onchain", "地址"],
            "sentiment_signals": ["情绪", "恐惧", "贪婪", "多空", "费率", "sentiment"],
            "news_digest": ["新闻", "资讯", "消息", "事件", "news", "热点"],
            "trading_strategies": ["策略", "交易", "合约", "杠杆", "止损", "做多", "做空"],
            "risk_alerts": ["风险", "预警", "警告", "暴跌", "清算", "risk"],
            "protocol_updates": ["协议", "更新", "升级", "发布", "protocol"],
            "macro_crypto": ["宏观", "美联储", "利率", "通胀", "美元", "macro"],
            "emerging_narratives": ["叙事", "热门", "meme", "ai", "rwa", "山寨", "轮动", "板块"],
        }

        matched_topics = set()
        for topic, keywords in topic_keywords.items():
            if any(kw in msg_lower for kw in keywords):
                matched_topics.add(topic)

        if not matched_topics:
            matched_topics = set(cls.TOPICS)

        entries = []
        for topic in matched_topics:
            items = [e for e in cls._entries if e["topic"] == topic]
            items.sort(key=lambda e: e.get("created_at", ""), reverse=True)
            entries.extend(items[:3])

        if not entries:
            return ""

        entries.sort(key=lambda e: e.get("created_at", ""), reverse=True)

        lines = ["📚 **AI 持续学习知识库**（以下为系统后台学习积累的最新洞察）：\n"]
        char_count = 0
        for e in entries:
            label = cls.TOPIC_LABELS.get(e["topic"], e["topic"])
            block = f"### [{label}] {e['title']}\n"
            if e.get("key_points"):
                block += "\n".join(f"- {kp}" for kp in e["key_points"][:5]) + "\n"
            block += f"\n{e['content'][:500]}\n"
            block += f"_置信度: {e['confidence']} | 来源: {', '.join(e.get('data_sources', [])[:3])} | {e['created_at']}_\n\n"

            if char_count + len(block) > max_tokens_approx * 3:
                break
            lines.append(block)
            char_count += len(block)

        return "\n".join(lines)

    @classmethod
    def get_stats(cls) -> dict:
        cls._ensure_loaded()
        topic_counts = {}
        for e in cls._entries:
            t = e.get("topic", "unknown")
            topic_counts[t] = topic_counts.get(t, 0) + 1

        cycle_file = _KB_DIR / "cycle_log.json"
        cycles = []
        if cycle_file.exists():
            try:
                cycles = json.loads(cycle_file.read_text("utf-8"))
            except Exception:
                pass

        return {
            "total_entries": len(cls._entries),
            "topic_counts": topic_counts,
            "total_cycles": len(cycles),
            "last_cycle": cycles[-1] if cycles else None,
            "kb_dir": str(_KB_DIR),
        }

    @classmethod
    def delete_entry(cls, entry_id: str):
        """按 id 删除一条知识"""
        cls._ensure_loaded()
        cls._entries = [e for e in cls._entries if e.get("id") != entry_id]
        cls._save()

    @classmethod
    def log_cycle(cls, cycle_info: dict):
        cycle_file = _KB_DIR / "cycle_log.json"
        cycles = []
        if cycle_file.exists():
            try:
                cycles = json.loads(cycle_file.read_text("utf-8"))
            except Exception:
                pass
        cycles.append({**cycle_info, "timestamp": _ts()})
        if len(cycles) > 200:
            cycles = cycles[-200:]
        cycle_file.write_text(json.dumps(cycles, ensure_ascii=False, indent=2), "utf-8")
