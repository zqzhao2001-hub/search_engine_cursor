import json
import uuid
import asyncio
import time
import hashlib
from pathlib import Path
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from app.llm_engine import chat_completion, stream_chat_completion
from app.x_scraper import get_x_strategies, get_x_strategies_sync
from app.data_providers.aggregator import DataAggregator
from app.data_providers.market_data import MarketDataProvider
from app.data_providers.chain_data import ChainDataProvider
from app.data_providers.sentiment import SentimentProvider
from app.data_providers.social import SocialDataProvider
from app.knowledge import KnowledgeStore, KnowledgeLearner
from app.admin import router as admin_router

app = FastAPI(title="Web3 Trading Agent API", version="4.2.0")

app.include_router(admin_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── 会话持久化 ──
_SESSIONS_DIR = Path(__file__).resolve().parent.parent / "sessions"
_SESSIONS_DIR.mkdir(exist_ok=True)

# 内存缓存
sessions: dict[str, list[dict]] = {}
_market_cache: dict | None = None
_market_cache_task: asyncio.Task | None = None
_learner = KnowledgeLearner()

# ── 认证令牌 (wallet -> token) ──
_auth_tokens: dict[str, str] = {}  # token -> wallet_address


def _wallet_dir(wallet: str) -> Path:
    safe = wallet.lower()
    d = _SESSIONS_DIR / safe
    d.mkdir(exist_ok=True)
    return d


def _save_session(wallet: str, session_id: str, messages: list[dict], title: str | None = None):
    d = _wallet_dir(wallet)
    meta_file = d / f"{session_id}.json"
    data = {
        "session_id": session_id,
        "wallet": wallet.lower(),
        "title": title or _gen_title(messages),
        "messages": messages,
        "updated_at": time.time(),
        "message_count": len([m for m in messages if m.get("role") == "user"]),
    }
    meta_file.write_text(json.dumps(data, ensure_ascii=False), "utf-8")


def _gen_title(messages: list[dict]) -> str:
    for m in messages:
        if m.get("role") == "user" and m.get("content"):
            t = m["content"][:40]
            return t + ("…" if len(m["content"]) > 40 else "")
    return "新对话"


def _load_session(wallet: str, session_id: str) -> dict | None:
    f = _wallet_dir(wallet) / f"{session_id}.json"
    if not f.exists():
        return None
    try:
        return json.loads(f.read_text("utf-8"))
    except Exception:
        return None


def _list_sessions(wallet: str) -> list[dict]:
    d = _wallet_dir(wallet)
    result = []
    for f in d.glob("*.json"):
        try:
            data = json.loads(f.read_text("utf-8"))
            result.append({
                "session_id": data["session_id"],
                "title": data.get("title", "新对话"),
                "updated_at": data.get("updated_at", 0),
                "message_count": data.get("message_count", 0),
            })
        except Exception:
            pass
    result.sort(key=lambda x: x["updated_at"], reverse=True)
    return result


def _get_wallet(authorization: str | None) -> str:
    """从 Authorization header 提取钱包地址"""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="未登录，请连接钱包")
    token = authorization[7:]
    wallet = _auth_tokens.get(token)
    if not wallet:
        raise HTTPException(status_code=401, detail="登录已过期，请重新连接钱包")
    return wallet


async def _refresh_market_data():
    global _market_cache
    try:
        _market_cache = await DataAggregator.get_market_overview()
    except Exception:
        pass


@app.on_event("startup")
async def startup():
    global _market_cache_task
    await _refresh_market_data()

    async def periodic_refresh():
        while True:
            await asyncio.sleep(120)
            await _refresh_market_data()

    _market_cache_task = asyncio.create_task(periodic_refresh())
    _learner.start()


# ── 钱包认证 ──

class WalletAuthRequest(BaseModel):
    address: str
    signature: str
    message: str


@app.post("/api/auth/verify")
async def auth_verify(req: WalletAuthRequest):
    """验证钱包签名，返回 token"""
    addr = req.address.strip()
    if not addr.startswith("0x") or len(addr) != 42:
        raise HTTPException(400, "无效的钱包地址")

    # 简化验证：生产环境应用 eth_account 验证签名
    # 这里信任前端 ethers.js 的签名流程
    token = hashlib.sha256(f"{addr}:{req.signature}:{time.time()}".encode()).hexdigest()
    _auth_tokens[token] = addr.lower()

    return {"token": token, "address": addr.lower()}


@app.post("/api/auth/logout")
async def auth_logout(authorization: str | None = Header(None)):
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:]
        _auth_tokens.pop(token, None)
    return {"status": "ok"}


# ── 会话管理 ──

@app.get("/api/sessions")
async def list_sessions(authorization: str | None = Header(None)):
    wallet = _get_wallet(authorization)
    return {"sessions": _list_sessions(wallet)}


@app.get("/api/sessions/{session_id}")
async def get_session(session_id: str, authorization: str | None = Header(None)):
    wallet = _get_wallet(authorization)
    data = _load_session(wallet, session_id)
    if not data:
        raise HTTPException(404, "会话不存在")
    return data


@app.delete("/api/sessions/{session_id}")
async def delete_session(session_id: str, authorization: str | None = Header(None)):
    wallet = _get_wallet(authorization)
    f = _wallet_dir(wallet) / f"{session_id}.json"
    if f.exists():
        f.unlink()
    sessions.pop(session_id, None)
    return {"status": "ok"}


# ── 免费试用追踪 (IP -> 已用次数) ──
_trial_usage: dict[str, int] = {}
TRIAL_LIMIT = 1


def _get_wallet_or_none(authorization: str | None) -> str | None:
    """有 token 就返回钱包地址，没有返回 None（不抛异常）"""
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization[7:]
    return _auth_tokens.get(token)


# ── 聊天 ──

class ChatRequest(BaseModel):
    message: str
    session_id: str | None = None
    stream: bool = True


@app.get("/api/health")
async def health():
    return {"status": "ok", "version": "4.1.0", "learner": _learner.status}


@app.post("/api/chat")
async def chat(req: ChatRequest, request: Request, authorization: str | None = Header(None)):
    wallet = _get_wallet_or_none(authorization)

    # 未登录 → 检查免费试用额度
    if not wallet:
        client_ip = (
            request.headers.get("x-real-ip")
            or request.headers.get("x-forwarded-for", "").split(",")[0].strip()
            or request.client.host
            or "unknown"
        )
        used = _trial_usage.get(client_ip, 0)
        if used >= TRIAL_LIMIT:
            raise HTTPException(status_code=403, detail="TRIAL_EXHAUSTED")
        _trial_usage[client_ip] = used + 1
        wallet = f"trial_{client_ip}"

    session_id = req.session_id or str(uuid.uuid4())
    if session_id not in sessions:
        saved = _load_session(wallet, session_id)
        if saved:
            sessions[session_id] = saved.get("messages", [])
        else:
            sessions[session_id] = []

    sessions[session_id].append({"role": "user", "content": req.message})

    x_data = get_x_strategies_sync()
    x_summary = x_data["summary"]

    msg_lower = req.message.lower()
    needs_deep = any(k in msg_lower for k in [
        "分析", "策略", "defi", "收益", "tvl", "gas", "情绪",
        "新闻", "行情", "数据", "风险", "market", "yield", "sentiment",
        "链上", "dex", "桥", "稳定币", "空投", "详细",
    ])

    if needs_deep:
        try:
            full_data = await asyncio.wait_for(DataAggregator.get_full_context(), timeout=12)
            data_context = DataAggregator.format_for_llm(full_data)
        except asyncio.TimeoutError:
            data_context = DataAggregator.format_market_overview(_market_cache or {})
    else:
        data_context = DataAggregator.format_market_overview(_market_cache or {})

    kb_context = KnowledgeStore.build_context_for_chat(req.message)
    if kb_context:
        data_context = data_context + "\n\n" + kb_context

    if req.stream:
        async def event_generator():
            yield f"data: {json.dumps({'type': 'session', 'session_id': session_id})}\n\n"
            yield f"data: {json.dumps({'type': 'strategies', 'data': x_data['strategies'], 'is_live': x_data['is_live']})}\n\n"

            full_response = ""
            async for token in stream_chat_completion(sessions[session_id], data_context, x_summary):
                full_response += token
                yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"

            sessions[session_id].append({"role": "assistant", "content": full_response})
            # 持久化
            _save_session(wallet, session_id, sessions[session_id])
            yield f"data: {json.dumps({'type': 'done'})}\n\n"

        return StreamingResponse(event_generator(), media_type="text/event-stream")

    response = await chat_completion(sessions[session_id], data_context, x_summary)
    sessions[session_id].append({"role": "assistant", "content": response})
    _save_session(wallet, session_id, sessions[session_id])

    return {
        "session_id": session_id,
        "response": response,
        "strategies": x_data["strategies"],
        "is_live": x_data["is_live"],
    }


@app.post("/api/clear")
async def clear_session(req: dict, authorization: str | None = Header(None)):
    session_id = req.get("session_id")
    if session_id and session_id in sessions:
        del sessions[session_id]
    return {"status": "ok"}


# ── 市场数据 ──

@app.get("/api/market/overview")
async def market_overview():
    return _market_cache or await DataAggregator.get_market_overview()

@app.get("/api/market/coins")
async def market_coins():
    return await MarketDataProvider.get_top_coins(20)

@app.get("/api/market/coin/{coin_id}")
async def coin_detail(coin_id: str):
    return await MarketDataProvider.get_coin_detail(coin_id)

@app.get("/api/market/trending")
async def trending():
    return await MarketDataProvider.get_trending()

@app.get("/api/market/ticker/{symbol}")
async def binance_ticker(symbol: str):
    return await MarketDataProvider.get_binance_24h_ticker(symbol.upper())

@app.get("/api/market/klines/{symbol}")
async def binance_klines(symbol: str, interval: str = "1d", limit: int = 30):
    return await MarketDataProvider.get_binance_klines(symbol.upper(), interval, limit)

@app.get("/api/market/orderbook/{symbol}")
async def orderbook(symbol: str):
    return await MarketDataProvider.get_binance_orderbook(symbol.upper())

# ── 链上数据 ──

@app.get("/api/chain/defi")
async def defi_tvl():
    return await ChainDataProvider.get_defi_tvl_overview()

@app.get("/api/chain/yields")
async def yields():
    return await ChainDataProvider.get_top_yields()

@app.get("/api/chain/dex")
async def dex_volumes():
    return await ChainDataProvider.get_dex_volumes()

@app.get("/api/chain/gas")
async def gas():
    return await ChainDataProvider.get_eth_gas()

@app.get("/api/chain/bridges")
async def bridges():
    return await ChainDataProvider.get_bridge_volumes()

@app.get("/api/chain/stablecoins")
async def stablecoins():
    return await ChainDataProvider.get_stablecoin_overview()

# ── 情绪指标 ──

@app.get("/api/sentiment")
async def sentiment():
    return await SentimentProvider.get_composite_sentiment()

@app.get("/api/sentiment/fear-greed")
async def fear_greed():
    return await SentimentProvider.get_fear_greed_index()

# ── 社交 & 新闻 ──

@app.get("/api/strategies")
async def strategies():
    return await get_x_strategies()

@app.get("/api/social/news")
async def news():
    return await SocialDataProvider.get_crypto_news()

@app.get("/api/social/news/categories")
async def news_categories():
    return await SocialDataProvider.get_news_by_category()

@app.get("/api/social/reddit")
async def reddit():
    return await SocialDataProvider.get_reddit_crypto()

@app.get("/api/social/reddit/defi")
async def reddit_defi():
    return await SocialDataProvider.get_reddit_defi()

@app.get("/api/social/all")
async def social_all():
    return await SocialDataProvider.get_all_social()

# ── LunarCrush 社交数据 ──

from app.data_providers.lunarcrush import LunarCrushProvider

@app.get("/api/lunarcrush/top")
async def lunarcrush_top(limit: int = 15):
    return await LunarCrushProvider.get_top_social_coins(limit)

@app.get("/api/lunarcrush/coin/{symbol}")
async def lunarcrush_coin(symbol: str):
    return await LunarCrushProvider.get_coin_social(symbol)

@app.get("/api/lunarcrush/posts/{symbol}")
async def lunarcrush_posts(symbol: str, limit: int = 5):
    return await LunarCrushProvider.get_trending_posts(symbol, limit)

@app.get("/api/lunarcrush/summary")
async def lunarcrush_summary():
    return await LunarCrushProvider.get_social_summary()

# ── 知识库 ──

@app.get("/api/knowledge/status")
async def knowledge_status():
    return _learner.status

@app.get("/api/knowledge/entries")
async def knowledge_entries(topic: str | None = None, keyword: str | None = None, limit: int = 30):
    return {
        "entries": KnowledgeStore.query(topic=topic, keyword=keyword, limit=limit),
        "stats": KnowledgeStore.get_stats(),
    }

@app.get("/api/knowledge/latest")
async def knowledge_latest():
    return {
        "by_topic": KnowledgeStore.get_latest_by_topic(limit_per_topic=3),
        "stats": KnowledgeStore.get_stats(),
    }

@app.get("/api/knowledge/topics")
async def knowledge_topics():
    return {
        "topics": [
            {"id": t, "label": KnowledgeStore.TOPIC_LABELS.get(t, t)}
            for t in KnowledgeStore.TOPICS
        ]
    }

@app.post("/api/knowledge/learn")
async def trigger_learn(req: dict | None = None):
    topic_id = req.get("topic") if req else None
    result = await _learner.force_learn(topic_id)
    return result

@app.get("/api/data/full")
async def full_data():
    data = await DataAggregator.get_full_context()
    return {"data": data, "formatted": DataAggregator.format_for_llm(data)}

# ── 空投发现 ──

from app.airdrop_scanner import get_airdrops, force_refresh as airdrop_refresh

@app.get("/api/airdrops")
async def airdrops():
    return await get_airdrops()

@app.post("/api/airdrops/refresh")
async def airdrops_force():
    return await airdrop_refresh()
