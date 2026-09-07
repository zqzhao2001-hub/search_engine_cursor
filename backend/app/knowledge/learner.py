"""
后台知识学习进程 — Claude claude-opus-4-6 持续学习 Web3 最新知识

学习循环：
  1. 根据主题优先级拉取实时数据
  2. 构建 prompt 发送给 Claude 分析
  3. 解析 LLM 输出为结构化知识
  4. 存入知识库
  5. 等待间隔后进入下一轮
"""

import asyncio
import json
import logging
import time
from datetime import datetime

from openai import AsyncOpenAI
from app.config import LLM_API_KEY, LLM_BASE_URL, LLM_CHAT_MODEL
from app.knowledge.store import KnowledgeStore
from app.knowledge.topics import LEARNING_TOPICS, LLM_OUTPUT_FORMAT
from app.data_providers.aggregator import DataAggregator
from app.data_providers.market_data import MarketDataProvider
from app.data_providers.chain_data import ChainDataProvider
from app.data_providers.sentiment import SentimentProvider
from app.data_providers.social import SocialDataProvider
from app.x_scraper import get_x_strategies

logger = logging.getLogger("knowledge.learner")
logger.setLevel(logging.INFO)
if not logger.handlers:
    h = logging.StreamHandler()
    h.setFormatter(logging.Formatter("%(asctime)s [LEARNER] %(message)s", datefmt="%H:%M:%S"))
    logger.addHandler(h)


class KnowledgeLearner:
    """后台学习引擎"""

    CYCLE_INTERVAL = 30 * 60   # 每轮间隔 30 分钟
    TOPIC_DELAY = 15           # 每个主题间隔 15 秒（控制 API 速率）

    def __init__(self):
        self._client = AsyncOpenAI(api_key=LLM_API_KEY, base_url=LLM_BASE_URL)
        self._cycle_count = 0
        self._running = False
        self._task: asyncio.Task | None = None
        self._status = "idle"
        self._current_topic = None
        self._last_error = None

    @property
    def status(self) -> dict:
        stats = KnowledgeStore.get_stats()
        return {
            "running": self._running,
            "status": self._status,
            "current_topic": self._current_topic,
            "cycle_count": self._cycle_count,
            "last_error": self._last_error,
            "knowledge_stats": stats,
        }

    def start(self):
        if self._running:
            return
        self._running = True
        self._task = asyncio.create_task(self._run_loop())
        logger.info("🧠 知识学习引擎已启动")

    def stop(self):
        self._running = False
        if self._task:
            self._task.cancel()
        logger.info("🧠 知识学习引擎已停止")

    async def _run_loop(self):
        await asyncio.sleep(10)  # 启动延迟，等数据提供者就绪

        while self._running:
            try:
                self._cycle_count += 1
                self._status = "learning"
                logger.info(f"📖 === 学习轮次 #{self._cycle_count} 开始 ===")

                cycle_start = time.time()
                learned = 0
                errors = 0

                for topic_cfg in LEARNING_TOPICS:
                    if not self._running:
                        break

                    should_run = self._should_run_topic(topic_cfg)
                    if not should_run:
                        continue

                    try:
                        self._current_topic = topic_cfg["name"]
                        self._status = f"学习: {topic_cfg['name']}"
                        logger.info(f"  📚 学习主题: {topic_cfg['name']}")

                        success = await self._learn_topic(topic_cfg)
                        if success:
                            learned += 1
                            logger.info(f"  ✅ {topic_cfg['name']} 学习完成")
                        else:
                            errors += 1
                            logger.warning(f"  ⚠️ {topic_cfg['name']} 学习失败")

                    except Exception as e:
                        errors += 1
                        self._last_error = f"{topic_cfg['name']}: {str(e)[:100]}"
                        logger.error(f"  ❌ {topic_cfg['name']} 异常: {e}")

                    await asyncio.sleep(self.TOPIC_DELAY)

                elapsed = round(time.time() - cycle_start, 1)
                KnowledgeStore.log_cycle({
                    "cycle": self._cycle_count,
                    "learned": learned,
                    "errors": errors,
                    "elapsed_sec": elapsed,
                })

                stats = KnowledgeStore.get_stats()
                logger.info(
                    f"📖 === 轮次 #{self._cycle_count} 完成 | "
                    f"学习 {learned} 个主题 | 失败 {errors} | "
                    f"耗时 {elapsed}s | 知识库总计 {stats['total_entries']} 条 ==="
                )

                self._status = "waiting"
                self._current_topic = None
                await asyncio.sleep(self.CYCLE_INTERVAL)

            except asyncio.CancelledError:
                break
            except Exception as e:
                self._last_error = str(e)[:200]
                logger.error(f"学习循环异常: {e}")
                self._status = "error"
                await asyncio.sleep(60)

    def _should_run_topic(self, topic_cfg: dict) -> bool:
        """根据优先级决定本轮是否执行该主题"""
        prio = topic_cfg.get("priority", 1)
        if prio == 1:
            return True
        if prio == 2:
            return self._cycle_count % 2 == 0
        if prio == 3:
            return self._cycle_count % 3 == 0
        return self._cycle_count % prio == 0

    async def _fetch_data(self, data_needs: list[str]) -> dict:
        """根据主题需求拉取数据"""
        data = {}
        fetchers = {
            "market_overview": DataAggregator.get_market_overview,
            "top_coins": lambda: MarketDataProvider.get_top_coins(20),
            "binance_tickers": lambda: MarketDataProvider.get_binance_24h_ticker("BTCUSDT"),
            "sentiment": SentimentProvider.get_composite_sentiment,
            "fear_greed": SentimentProvider.get_fear_greed_index,
            "defi_tvl": ChainDataProvider.get_defi_tvl_overview,
            "yields": ChainDataProvider.get_top_yields,
            "dex_volumes": ChainDataProvider.get_dex_volumes,
            "gas": ChainDataProvider.get_eth_gas,
            "stablecoins": ChainDataProvider.get_stablecoin_overview,
            "bridges": ChainDataProvider.get_bridge_volumes,
            "news": SocialDataProvider.get_crypto_news,
            "reddit": SocialDataProvider.get_reddit_crypto,
            "trending": MarketDataProvider.get_trending,
            "x_strategies": get_x_strategies,
        }

        tasks = {}
        for need in data_needs:
            if need in fetchers:
                tasks[need] = fetchers[need]

        for key, fetcher in tasks.items():
            try:
                result = await asyncio.wait_for(fetcher(), timeout=15)
                data[key] = result
            except Exception as e:
                logger.debug(f"    数据拉取 {key} 失败: {e}")
                data[key] = None

        return data

    def _format_data_for_prompt(self, data: dict) -> str:
        """将拉取的数据格式化为 LLM 可读的文本，控制总大小"""
        lines = []
        total = 0
        max_total = 6000
        for key, value in data.items():
            if value is None:
                continue
            try:
                if isinstance(value, (dict, list)):
                    text = json.dumps(value, ensure_ascii=False, default=str)
                    if len(text) > 2000:
                        text = text[:2000] + "..."
                else:
                    text = str(value)
                chunk = f"[{key}]:\n{text}\n"
                if total + len(chunk) > max_total:
                    break
                lines.append(chunk)
                total += len(chunk)
            except Exception:
                pass
        return "\n".join(lines) if lines else "暂无数据"

    async def _learn_topic(self, topic_cfg: dict) -> bool:
        """执行单个主题的学习"""
        data = await self._fetch_data(topic_cfg["data_needs"])

        non_null = sum(1 for v in data.values() if v is not None)
        if non_null == 0:
            logger.warning(f"    {topic_cfg['name']}: 所有数据源为空，跳过")
            return False

        data_text = self._format_data_for_prompt(data)
        full_prompt = (
            f"{topic_cfg['prompt']}\n\n"
            f"--- 实时数据 ---\n{data_text}\n\n"
            f"--- 输出格式要求 ---\n{LLM_OUTPUT_FORMAT}"
        )

        try:
            response = await asyncio.wait_for(
                self._client.chat.completions.create(
                    model=LLM_CHAT_MODEL,
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "你是一个专业的 Web3 数据分析师。"
                                "你的任务是分析实时数据并输出结构化的知识洞察。"
                                "请严格按 JSON 格式输出，不要包含 markdown 代码块标记（不要写```json）。"
                                "直接输出纯 JSON 对象。回答要简洁精练。"
                            ),
                        },
                        {"role": "user", "content": full_prompt},
                    ],
                    temperature=0.5,
                    max_tokens=1500,
                ),
                timeout=120,
            )

            raw = response.choices[0].message.content.strip()
            parsed = self._parse_llm_output(raw)

            if not parsed:
                logger.warning(f"    {topic_cfg['name']}: LLM 输出解析失败")
                logger.debug(f"    原始输出: {raw[:300]}")
                return False

            entry = KnowledgeStore.add(
                topic=topic_cfg["topic"],
                title=parsed.get("title", topic_cfg["name"]),
                content=parsed.get("content", ""),
                key_points=parsed.get("key_points", []),
                data_sources=parsed.get("data_sources", []),
                confidence=parsed.get("confidence", 0.7),
            )

            logger.info(f"    💾 已存入: [{entry['topic']}] {entry['title']}")
            return True

        except asyncio.TimeoutError:
            logger.warning(f"    {topic_cfg['name']}: LLM 请求超时")
            return False
        except Exception as e:
            logger.error(f"    {topic_cfg['name']}: LLM 调用异常 - {e}")
            return False

    def _parse_llm_output(self, raw: str) -> dict | None:
        """解析 LLM 的 JSON 输出，容错处理"""
        text = raw.strip()

        # 去掉可能的 markdown 代码块标记
        if text.startswith("```"):
            lines = text.split("\n")
            lines = lines[1:]  # 去掉 ```json
            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]
            text = "\n".join(lines).strip()

        try:
            result = json.loads(text)
            if isinstance(result, dict) and "title" in result:
                return result
        except json.JSONDecodeError:
            pass

        # 尝试提取 JSON 子串
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end > start:
            try:
                result = json.loads(text[start:end + 1])
                if isinstance(result, dict):
                    return result
            except json.JSONDecodeError:
                pass

        # 最后尝试：即使 JSON 解析失败，也提取有用信息
        if len(text) > 50:
            return {
                "title": text[:50].split("\n")[0],
                "content": text[:600],
                "key_points": [],
                "confidence": 0.5,
                "data_sources": [],
            }

        return None

    async def force_learn(self, topic_id: str | None = None) -> dict:
        """手动触发学习（API 调用）"""
        results = []
        topics = LEARNING_TOPICS
        if topic_id:
            topics = [t for t in topics if t["topic"] == topic_id]
            if not topics:
                return {"error": f"主题 {topic_id} 不存在"}

        for tc in topics:
            self._current_topic = tc["name"]
            self._status = f"手动学习: {tc['name']}"
            try:
                ok = await self._learn_topic(tc)
                results.append({"topic": tc["topic"], "name": tc["name"], "success": ok})
            except Exception as e:
                results.append({"topic": tc["topic"], "name": tc["name"], "success": False, "error": str(e)[:100]})
            await asyncio.sleep(3)

        self._status = "waiting" if self._running else "idle"
        self._current_topic = None
        return {"results": results, "total": len(results), "success": sum(1 for r in results if r["success"])}
