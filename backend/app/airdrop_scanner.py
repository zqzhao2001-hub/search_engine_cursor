"""空投自动发现 — LLM 每日扫描 + 结构化输出"""
import time
import logging
import hashlib
from datetime import datetime
from app.llm_engine import client
from app.config import LLM_CHAT_MODEL

logger = logging.getLogger("airdrop")

_cache: dict = {"airdrops": [], "updated_at": 0, "scanning": False}
_SCAN_INTERVAL = 86400  # 24小时


def _id(title: str) -> str:
    return hashlib.md5(title.encode()).hexdigest()[:12]


AIRDROP_SCAN_PROMPT = """你是一个专业的 Web3 空投猎人。请根据你的最新知识，列出当前最值得关注的 Web3 空投机会。

要求：
1. 列出 10-15 个当前活跃或即将开始的空投项目
2. 优先选择：已融资项目、知名团队、主网即将上线、有明确代币计划的项目
3. 每个项目严格按以下 JSON 格式输出

输出格式（纯 JSON 数组，不要 markdown 代码块）：
[
  {
    "title": "项目名称",
    "type": "类型（L2空投/DeFi空投/跨链空投/新公链空投/再质押空投/社交空投/AI空投）",
    "status": "状态（未发币/交互中/测试网/进行中/即将开始/已确认）",
    "risk": "low 或 medium 或 high",
    "chains": ["所在链名称"],
    "category": "赛道（DeFi/NFT/L2/Social/Infra/AI/Gaming/跨链/模块化/再质押）",
    "url": "官网链接",
    "reason": "推荐理由（一句话，说明为什么值得参与）",
    "action": "参与步骤（简要3-5步，用→连接）",
    "cost": "预估成本（免费/低<$10/中$10-100/高>$100）",
    "potential": "预估价值（$100-500/$500-2000/$2000+）",
    "confidence": 8
  }
]

注意：
- 只推荐你有较高把握的项目，不确定的标注风险为 high
- 优先推荐免费或低成本的空投
- confidence 为 1-10 的整数，按从高到低排序
- 输出纯 JSON 数组，不要任何其他文字、不要 markdown"""


async def scan_airdrops() -> list[dict]:
    """调用 LLM 扫描当前空投机会"""
    try:
        logger.info("🪂 开始空投扫描...")
        resp = await client.chat.completions.create(
            model=LLM_CHAT_MODEL,
            messages=[
                {"role": "system", "content": "你是专业的Web3空投分析师。只输出纯JSON数组，不要任何其他文字。"},
                {"role": "user", "content": AIRDROP_SCAN_PROMPT},
            ],
            temperature=0.3,
            max_tokens=4096,
        )
        text = resp.choices[0].message.content.strip()

        # 提取 JSON（兼容 markdown 代码块）
        if "```" in text:
            parts = text.split("```")
            for p in parts:
                p = p.strip()
                if p.startswith("json"):
                    p = p[4:].strip()
                if p.startswith("["):
                    text = p
                    break

        # 找到 JSON 数组的起止
        start = text.find("[")
        end = text.rfind("]")
        if start == -1 or end == -1:
            logger.error("空投扫描：未找到 JSON 数组")
            return []
        text = text[start:end + 1]

        import json
        airdrops = json.loads(text)
        if not isinstance(airdrops, list):
            return []

        now = datetime.utcnow().isoformat() + "Z"
        for a in airdrops:
            a["id"] = _id(a.get("title", a.get("name", "")))
            a["scanned_at"] = now
            # 兼容字段名
            if "name" in a and "title" not in a:
                a["title"] = a.pop("name")
            if "chain" in a and "chains" not in a:
                a["chains"] = [a.pop("chain")]
            if "steps" in a and "action" not in a:
                a["action"] = a.pop("steps")

        airdrops.sort(key=lambda x: x.get("confidence", 0), reverse=True)
        logger.info(f"✅ 空投扫描完成，发现 {len(airdrops)} 个机会")
        return airdrops

    except Exception as e:
        logger.error(f"空投扫描失败: {e}")
        return []


async def get_airdrops() -> dict:
    """获取缓存的空投数据，过期自动重新扫描"""
    now = time.time()

    # 需要扫描：无缓存 或 超过24小时
    if not _cache["airdrops"] or (now - _cache["updated_at"]) > _SCAN_INTERVAL:
        if not _cache["scanning"]:
            _cache["scanning"] = True
            try:
                result = await scan_airdrops()
                if result:
                    _cache["airdrops"] = result
                    _cache["updated_at"] = now
            finally:
                _cache["scanning"] = False

    return {
        "airdrops": _cache["airdrops"],
        "last_scan": _cache["updated_at"],
        "next_scan": _cache["updated_at"] + _SCAN_INTERVAL if _cache["updated_at"] else 0,
        "scanning": _cache["scanning"],
        "count": len(_cache["airdrops"]),
    }


async def force_refresh() -> dict:
    """强制刷新"""
    _cache["updated_at"] = 0
    _cache["airdrops"] = []
    return await get_airdrops()
