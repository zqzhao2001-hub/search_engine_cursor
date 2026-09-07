"""后台管理 API 路由"""
import os
import time
import hashlib
import psutil
from pathlib import Path
from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel

router = APIRouter(prefix="/api/admin", tags=["admin"])

# ── 管理员密码（环境变量或默认） ──
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "web3agent2026")
_admin_tokens: dict[str, float] = {}  # token -> expire_time

_SESSIONS_DIR = Path(__file__).resolve().parent.parent / "sessions"
_start_time = time.time()


def _check_admin(authorization: str | None):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "需要管理员登录")
    token = authorization[7:]
    expire = _admin_tokens.get(token)
    if not expire or expire < time.time():
        _admin_tokens.pop(token, None)
        raise HTTPException(401, "登录已过期")


# ── 登录 ──

class AdminLogin(BaseModel):
    password: str


@router.post("/login")
async def admin_login(req: AdminLogin):
    if req.password != ADMIN_PASSWORD:
        raise HTTPException(403, "密码错误")
    token = hashlib.sha256(f"admin:{time.time()}:{req.password}".encode()).hexdigest()
    _admin_tokens[token] = time.time() + 86400 * 7  # 7天有效
    return {"token": token}


# ── 仪表盘统计 ──

@router.get("/dashboard")
async def dashboard(authorization: str | None = Header(None)):
    _check_admin(authorization)

    # 统计用户和会话
    users = []
    total_sessions = 0
    total_messages = 0

    if _SESSIONS_DIR.exists():
        for wallet_dir in _SESSIONS_DIR.iterdir():
            if not wallet_dir.is_dir():
                continue
            wallet = wallet_dir.name
            session_count = 0
            msg_count = 0
            last_active = 0

            for f in wallet_dir.glob("*.json"):
                session_count += 1
                try:
                    import json
                    data = json.loads(f.read_text("utf-8"))
                    msg_count += data.get("message_count", 0)
                    updated = data.get("updated_at", 0)
                    if updated > last_active:
                        last_active = updated
                except Exception:
                    pass

            total_sessions += session_count
            total_messages += msg_count
            users.append({
                "wallet": wallet,
                "sessions": session_count,
                "messages": msg_count,
                "last_active": last_active,
                "is_trial": wallet.startswith("trial_"),
            })

    users.sort(key=lambda x: x["last_active"], reverse=True)

    # 系统信息
    try:
        mem = psutil.virtual_memory()
        cpu = psutil.cpu_percent(interval=0.5)
        disk = psutil.disk_usage("/")
        sys_info = {
            "cpu_percent": cpu,
            "mem_total_mb": round(mem.total / 1024 / 1024),
            "mem_used_mb": round(mem.used / 1024 / 1024),
            "mem_percent": mem.percent,
            "disk_total_gb": round(disk.total / 1024 / 1024 / 1024, 1),
            "disk_used_gb": round(disk.used / 1024 / 1024 / 1024, 1),
            "disk_percent": round(disk.percent, 1),
        }
    except Exception:
        sys_info = {}

    uptime = time.time() - _start_time

    return {
        "stats": {
            "total_users": len([u for u in users if not u["is_trial"]]),
            "trial_users": len([u for u in users if u["is_trial"]]),
            "total_sessions": total_sessions,
            "total_messages": total_messages,
            "uptime_hours": round(uptime / 3600, 1),
        },
        "system": sys_info,
        "recent_users": users[:50],
    }


# ── 用户管理 ──

@router.get("/users")
async def list_users(authorization: str | None = Header(None)):
    _check_admin(authorization)

    users = []
    if _SESSIONS_DIR.exists():
        for wallet_dir in _SESSIONS_DIR.iterdir():
            if not wallet_dir.is_dir():
                continue
            wallet = wallet_dir.name
            session_files = list(wallet_dir.glob("*.json"))
            msg_count = 0
            last_active = 0
            first_seen = float("inf")

            for f in session_files:
                try:
                    import json
                    data = json.loads(f.read_text("utf-8"))
                    msg_count += data.get("message_count", 0)
                    updated = data.get("updated_at", 0)
                    if updated > last_active:
                        last_active = updated
                    if updated < first_seen:
                        first_seen = updated
                except Exception:
                    pass

            users.append({
                "wallet": wallet,
                "sessions": len(session_files),
                "messages": msg_count,
                "first_seen": first_seen if first_seen < float("inf") else 0,
                "last_active": last_active,
                "is_trial": wallet.startswith("trial_"),
            })

    users.sort(key=lambda x: x["last_active"], reverse=True)
    return {"users": users, "total": len(users)}


# ── 用户会话详情 ──

@router.get("/users/{wallet}/sessions")
async def user_sessions(wallet: str, authorization: str | None = Header(None)):
    _check_admin(authorization)

    wallet_dir = _SESSIONS_DIR / wallet.lower()
    if not wallet_dir.exists():
        raise HTTPException(404, "用户不存在")

    sessions = []
    for f in wallet_dir.glob("*.json"):
        try:
            import json
            data = json.loads(f.read_text("utf-8"))
            sessions.append({
                "session_id": data.get("session_id"),
                "title": data.get("title", "新对话"),
                "message_count": data.get("message_count", 0),
                "updated_at": data.get("updated_at", 0),
            })
        except Exception:
            pass

    sessions.sort(key=lambda x: x["updated_at"], reverse=True)
    return {"wallet": wallet, "sessions": sessions}


@router.get("/sessions/{wallet}/{session_id}")
async def session_detail(wallet: str, session_id: str, authorization: str | None = Header(None)):
    _check_admin(authorization)

    f = _SESSIONS_DIR / wallet.lower() / f"{session_id}.json"
    if not f.exists():
        raise HTTPException(404, "会话不存在")

    import json
    data = json.loads(f.read_text("utf-8"))
    return data


@router.delete("/sessions/{wallet}/{session_id}")
async def delete_session_admin(wallet: str, session_id: str, authorization: str | None = Header(None)):
    _check_admin(authorization)

    f = _SESSIONS_DIR / wallet.lower() / f"{session_id}.json"
    if f.exists():
        f.unlink()
    return {"status": "ok"}


# ── 知识库管理 ──

@router.get("/knowledge")
async def knowledge_overview(authorization: str | None = Header(None)):
    _check_admin(authorization)
    from app.knowledge import KnowledgeStore
    return {
        "stats": KnowledgeStore.get_stats(),
        "entries": KnowledgeStore.query(limit=100),
    }


@router.delete("/knowledge/{entry_id}")
async def delete_knowledge(entry_id: str, authorization: str | None = Header(None)):
    _check_admin(authorization)
    from app.knowledge import KnowledgeStore
    KnowledgeStore.delete_entry(entry_id)
    return {"status": "ok"}
