import { useState, useEffect, useCallback } from 'react'
import { listSessions, deleteSession } from '../hooks/useApi'
import styles from './Sidebar.module.css'

export default function Sidebar({ wallet, onNewChat, onSelectSession, activeSessionId, onDisconnect }) {
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(false)

  const loadSessions = useCallback(async () => {
    if (!wallet) return
    setLoading(true)
    try {
      const data = await listSessions()
      setSessions(data.sessions || [])
    } catch {
      setSessions([])
    } finally {
      setLoading(false)
    }
  }, [wallet])

  useEffect(() => { loadSessions() }, [loadSessions])

  const handleDelete = async (e, sid) => {
    e.stopPropagation()
    if (!confirm('删除这个对话？')) return
    try {
      await deleteSession(sid)
      setSessions(prev => prev.filter(s => s.session_id !== sid))
      if (activeSessionId === sid) onNewChat?.()
    } catch {}
  }

  const shortAddr = wallet
    ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}`
    : ''

  const timeAgo = (ts) => {
    if (!ts) return ''
    const diff = Date.now() / 1000 - ts
    if (diff < 60) return '刚刚'
    if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`
    if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`
    return `${Math.floor(diff / 86400)}天前`
  }

  return (
    <aside className={styles.sidebar}>
      <div className={styles.top}>
        <button
          type="button"
          className={styles.newChatBtn}
          onClick={() => { onNewChat?.(); loadSessions() }}
        >
          <span>＋</span> 新建对话
        </button>
      </div>

      <div className={styles.sessionList}>
        <div className={styles.sectionLabel}>历史对话</div>
        {loading && <div className={styles.loading}>加载中…</div>}
        {!loading && sessions.length === 0 && (
          <div className={styles.empty}>暂无历史对话</div>
        )}
        {sessions.map(s => (
          <div
            key={s.session_id}
            className={`${styles.sessionItem} ${s.session_id === activeSessionId ? styles.active : ''}`}
            onClick={() => onSelectSession?.(s.session_id)}
          >
            <div className={styles.sessionTitle}>{s.title || '新对话'}</div>
            <div className={styles.sessionMeta}>
              <span>{s.message_count || 0} 条消息</span>
              <span>{timeAgo(s.updated_at)}</span>
            </div>
            <button
              type="button"
              className={styles.deleteBtn}
              onClick={(e) => handleDelete(e, s.session_id)}
              title="删除"
            >×</button>
          </div>
        ))}
      </div>

      <div className={styles.bottom}>
        <div className={styles.walletInfo}>
          <span className={styles.walletDot} />
          <span className={styles.walletAddr}>{shortAddr}</span>
        </div>
        <button
          type="button"
          className={styles.logoutBtn}
          onClick={onDisconnect}
        >
          断开钱包
        </button>
      </div>
    </aside>
  )
}
