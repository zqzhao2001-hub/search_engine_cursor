import { useState, useEffect, useCallback } from 'react'
import { useTheme } from '../hooks/useTheme'
import './admin.css'

const API = '/api/admin'

function api(path, opts = {}) {
  const token = localStorage.getItem('admin_token')
  return fetch(`${API}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...opts.headers,
    },
  }).then(async r => {
    if (r.status === 401) {
      localStorage.removeItem('admin_token')
      window.location.reload()
      throw new Error('未授权')
    }
    if (!r.ok) {
      const d = await r.json().catch(() => ({}))
      throw new Error(d.detail || `错误 ${r.status}`)
    }
    return r.json()
  })
}

// ── 登录页 ──
function LoginPage({ onLogin }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    setLoading(true)
    try {
      const d = await api('/login', {
        method: 'POST',
        body: JSON.stringify({ password: pw }),
      })
      localStorage.setItem('admin_token', d.token)
      onLogin()
    } catch (e) {
      setErr(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="admin-login">
      <form onSubmit={submit} className="admin-login-card">
        <div className="admin-login-icon">🔐</div>
        <h1>管理后台</h1>
        <p>Web3 Trading Agent</p>
        <input
          type="password"
          placeholder="管理员密码"
          value={pw}
          onChange={e => setPw(e.target.value)}
          autoFocus
        />
        <button type="submit" disabled={loading || !pw}>
          {loading ? '验证中…' : '登录'}
        </button>
        {err && <div className="admin-err">{err}</div>}
      </form>
    </div>
  )
}

// ── 统计卡片 ──
function StatCard({ icon, label, value, sub }) {
  return (
    <div className="stat-card">
      <div className="stat-icon">{icon}</div>
      <div className="stat-body">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </div>
  )
}

// ── 仪表盘 ──
function Dashboard() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await api('/dashboard'))
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  if (loading) return <div className="admin-loading">加载中…</div>
  if (!data) return <div className="admin-empty">加载失败</div>

  const { stats, system, recent_users } = data

  return (
    <div className="admin-page">
      <h2>📊 仪表盘</h2>

      <div className="stat-grid">
        <StatCard icon="👥" label="注册用户" value={stats.total_users} sub={`${stats.trial_users} 试用`} />
        <StatCard icon="💬" label="总会话" value={stats.total_sessions} />
        <StatCard icon="📝" label="总消息" value={stats.total_messages} />
        <StatCard icon="⏱️" label="运行时间" value={`${stats.uptime_hours}h`} />
        {system.cpu_percent !== undefined && (
          <>
            <StatCard icon="🖥️" label="CPU" value={`${system.cpu_percent}%`} />
            <StatCard icon="💾" label="内存" value={`${system.mem_used_mb}/${system.mem_total_mb}MB`} sub={`${system.mem_percent}%`} />
            <StatCard icon="💿" label="磁盘" value={`${system.disk_used_gb}/${system.disk_total_gb}GB`} sub={`${system.disk_percent}%`} />
          </>
        )}
      </div>

      <h3>最近活跃用户</h3>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>钱包地址</th>
              <th>类型</th>
              <th>会话</th>
              <th>消息</th>
              <th>最后活跃</th>
            </tr>
          </thead>
          <tbody>
            {recent_users.map(u => (
              <tr key={u.wallet}>
                <td className="mono">{u.wallet.length > 20 ? `${u.wallet.slice(0, 8)}…${u.wallet.slice(-6)}` : u.wallet}</td>
                <td><span className={`badge ${u.is_trial ? 'badge-trial' : 'badge-wallet'}`}>{u.is_trial ? '试用' : '钱包'}</span></td>
                <td>{u.sessions}</td>
                <td>{u.messages}</td>
                <td>{u.last_active ? new Date(u.last_active * 1000).toLocaleString('zh-CN') : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── 用户管理 ──
function Users() {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null)
  const [sessions, setSessions] = useState([])
  const [chatData, setChatData] = useState(null)

  useEffect(() => {
    api('/users').then(d => setUsers(d.users || [])).catch(() => {}).finally(() => setLoading(false))
  }, [])

  const viewSessions = async (wallet) => {
    setSelected(wallet)
    setChatData(null)
    try {
      const d = await api(`/users/${encodeURIComponent(wallet)}/sessions`)
      setSessions(d.sessions || [])
    } catch { setSessions([]) }
  }

  const viewChat = async (wallet, sid) => {
    try {
      setChatData(await api(`/sessions/${encodeURIComponent(wallet)}/${sid}`))
    } catch { setChatData(null) }
  }

  const deleteSession = async (wallet, sid) => {
    if (!confirm('确定删除？')) return
    await api(`/sessions/${encodeURIComponent(wallet)}/${sid}`, { method: 'DELETE' })
    setSessions(prev => prev.filter(s => s.session_id !== sid))
    if (chatData?.session_id === sid) setChatData(null)
  }

  if (loading) return <div className="admin-loading">加载中…</div>

  return (
    <div className="admin-page">
      <h2>👥 用户管理 <span className="count">{users.length}</span></h2>

      <div className="admin-cols">
        <div className="admin-col">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr><th>钱包</th><th>会话</th><th>消息</th><th>操作</th></tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.wallet} className={selected === u.wallet ? 'active' : ''}>
                    <td className="mono">{u.wallet.length > 16 ? `${u.wallet.slice(0, 6)}…${u.wallet.slice(-4)}` : u.wallet}</td>
                    <td>{u.sessions}</td>
                    <td>{u.messages}</td>
                    <td><button className="btn-sm" onClick={() => viewSessions(u.wallet)}>查看</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {selected && (
          <div className="admin-col">
            <h4>会话列表 — {selected.length > 16 ? `${selected.slice(0, 8)}…` : selected}</h4>
            {sessions.length === 0 ? <div className="admin-empty">无会话</div> : (
              <div className="session-list">
                {sessions.map(s => (
                  <div key={s.session_id} className={`session-item ${chatData?.session_id === s.session_id ? 'active' : ''}`}>
                    <div className="session-item-body" onClick={() => viewChat(selected, s.session_id)}>
                      <div className="session-title">{s.title || '新对话'}</div>
                      <div className="session-meta">{s.message_count} 条 · {s.updated_at ? new Date(s.updated_at * 1000).toLocaleString('zh-CN') : ''}</div>
                    </div>
                    <button className="btn-del" onClick={() => deleteSession(selected, s.session_id)}>×</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {chatData && (
          <div className="admin-col chat-preview">
            <h4>对话内容</h4>
            <div className="chat-messages">
              {(chatData.messages || []).map((m, i) => (
                <div key={i} className={`chat-msg ${m.role}`}>
                  <div className="chat-role">{m.role === 'user' ? '👤 用户' : '🤖 AI'}</div>
                  <div className="chat-content">{m.content?.slice(0, 500)}{m.content?.length > 500 ? '…' : ''}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── 知识库 ──
function Knowledge() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api('/knowledge').then(setData).catch(() => {}).finally(() => setLoading(false))
  }, [])

  const del = async (id) => {
    if (!confirm('删除此知识条目？')) return
    await api(`/knowledge/${id}`, { method: 'DELETE' })
    setData(prev => ({
      ...prev,
      entries: prev.entries.filter(e => e.id !== id),
    }))
  }

  if (loading) return <div className="admin-loading">加载中…</div>
  if (!data) return <div className="admin-empty">加载失败</div>

  const { stats, entries } = data

  return (
    <div className="admin-page">
      <h2>🧠 知识库 <span className="count">{stats?.total_entries || entries?.length || 0} 条</span></h2>

      {stats?.topic_counts && (
        <div className="tag-grid">
          {Object.entries(stats.topic_counts).map(([k, v]) => (
            <span key={k} className="tag">{k} <b>{v}</b></span>
          ))}
        </div>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th>主题</th><th>标题</th><th>时间</th><th>操作</th></tr>
          </thead>
          <tbody>
            {(entries || []).map(e => (
              <tr key={e.id}>
                <td><span className="tag">{e.topic}</span></td>
                <td>{e.title || e.content?.slice(0, 60)}</td>
                <td>{e.timestamp ? new Date(e.timestamp).toLocaleString('zh-CN') : '-'}</td>
                <td><button className="btn-del" onClick={() => del(e.id)}>删除</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── 主框架 ──
export default function AdminApp() {
  const { isDark, toggle: toggleTheme } = useTheme()
  const [loggedIn, setLoggedIn] = useState(!!localStorage.getItem('admin_token'))
  const [tab, setTab] = useState('dashboard')

  const logout = () => {
    localStorage.removeItem('admin_token')
    setLoggedIn(false)
  }

  if (!loggedIn) return <LoginPage onLogin={() => setLoggedIn(true)} />

  return (
    <div className="admin-root">
      <nav className="admin-nav">
        <div className="admin-nav-brand">
          <span className="admin-nav-logo">⚡</span>
          <span>管理后台</span>
        </div>
        <div className="admin-nav-tabs">
          {[
            ['dashboard', '📊 仪表盘'],
            ['users', '👥 用户'],
            ['knowledge', '🧠 知识库'],
          ].map(([k, label]) => (
            <button
              key={k}
              className={`admin-nav-tab ${tab === k ? 'active' : ''}`}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="admin-nav-right">
          <button className="admin-nav-btn" onClick={toggleTheme} title="切换主题">
            {isDark ? '☀️' : '🌙'}
          </button>
          <button className="admin-nav-btn" onClick={() => window.location.hash = '/'} title="返回前台">
            🏠
          </button>
          <button className="admin-nav-btn logout" onClick={logout}>退出</button>
        </div>
      </nav>

      <main className="admin-main">
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'users' && <Users />}
        {tab === 'knowledge' && <Knowledge />}
      </main>
    </div>
  )
}
