const API_BASE = '/api'

// ── Auth token 管理 ──
let _token = localStorage.getItem('web3_token') || null

export function setToken(t) {
  _token = t
  if (t) localStorage.setItem('web3_token', t)
  else localStorage.removeItem('web3_token')
}

export function getToken() { return _token }

function authHeaders() {
  const h = { 'Content-Type': 'application/json' }
  if (_token) h['Authorization'] = `Bearer ${_token}`
  return h
}

// ── 通用请求 ──
export async function fetchApi(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...authHeaders(), ...options.headers },
  })
  if (res.status === 401) {
    setToken(null)
    throw new Error('LOGIN_REQUIRED')
  }
  if (!res.ok) throw new Error(`API ${res.status}`)
  return res.json()
}

// ── 钱包认证 ──
export async function verifyWallet(address, signature, message) {
  const res = await fetch(`${API_BASE}/auth/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, signature, message }),
  })
  if (!res.ok) throw new Error('签名验证失败')
  const data = await res.json()
  setToken(data.token)
  return data
}

export async function logout() {
  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      headers: authHeaders(),
    })
  } catch {}
  setToken(null)
}

// ── 会话管理 ──
export async function listSessions() {
  return fetchApi('/sessions')
}

export async function getSession(sessionId) {
  return fetchApi(`/sessions/${sessionId}`)
}

export async function deleteSession(sessionId) {
  return fetchApi(`/sessions/${sessionId}`, { method: 'DELETE' })
}

// ── 流式聊天 ──
export async function* streamChat(message, sessionId) {
  const res = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ message, session_id: sessionId, stream: true }),
  })

  if (res.status === 401) {
    setToken(null)
    throw new Error('LOGIN_REQUIRED')
  }
  if (res.status === 403) {
    throw new Error('TRIAL_EXHAUSTED')
  }
  if (!res.ok) throw new Error(`聊天接口错误 ${res.status}`)
  if (!res.body) throw new Error('响应无正文流')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    const text = decoder.decode(value, { stream: true })
    for (const line of text.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data: ')) continue
      try {
        yield JSON.parse(trimmed.slice(6))
      } catch {}
    }
  }
}
