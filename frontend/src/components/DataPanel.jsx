/* eslint-disable react-refresh/only-export-components -- 同步导出格式化工具供复用与测试 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import styles from './DataPanel.module.css'

/** @param {number | string | null | undefined} p */
export function fmtPrice(p) {
  const n = Number(p)
  if (!Number.isFinite(n)) return '—'
  if (Math.abs(n) >= 1) {
    return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`
}

/** @param {number | string | null | undefined} n — 美元市值等 */
export function fmtBig(n) {
  const x = Number(n)
  if (!Number.isFinite(x) || x < 0) return '—'
  if (x >= 1e12) return `$${(x / 1e12).toFixed(2)}T`
  if (x >= 1e9) return `$${(x / 1e9).toFixed(1)}B`
  if (x >= 1e6) return `$${(x / 1e6).toFixed(1)}M`
  if (x >= 1e3) return `$${(x / 1e3).toFixed(1)}K`
  return `$${x.toFixed(0)}`
}

/** @param {number | string | null | undefined} v */
export function fmtChange(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return { text: '—', cls: styles.changeNeutral }
  const sign = n > 0 ? '+' : ''
  const text = `${sign}${n.toFixed(2)}%`
  if (n > 0) return { text, cls: styles.changeUp }
  if (n < 0) return { text, cls: styles.changeDown }
  return { text, cls: styles.changeNeutral }
}

/** @param {string | null | undefined} dateStr */
export function timeAgo(dateStr) {
  if (!dateStr) return '—'
  const t = new Date(dateStr).getTime()
  if (!Number.isFinite(t)) return '—'
  const sec = Math.floor((Date.now() - t) / 1000)
  if (sec < 60) return '刚刚'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}小时前`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day}天前`
  const mo = Math.floor(day / 30)
  if (mo < 12) return `${mo}个月前`
  return `${Math.floor(day / 365)}年前`
}

const TABS = [
  { id: 'market', label: '行情' },
  { id: 'sentiment', label: '情绪' },
  { id: 'social_intel', label: '🌙 社交' },
  { id: 'strategy', label: '策略' },
  { id: 'news', label: '资讯' },
  { id: 'airdrop', label: '🪂 空投' },
  { id: 'knowledge', label: '🧠 知识库' },
]

const NEWS_FILTERS = [
  { id: 'all', label: '全部' },
  { id: '综合', label: '综合' },
  { id: '深度', label: '深度' },
  { id: 'BTC', label: 'BTC' },
  { id: 'DeFi', label: 'DeFi' },
  { id: '亚洲', label: '亚洲' },
]

async function getJson(path) {
  const res = await fetch(path, { credentials: 'same-origin' })
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json()
}

/**
 * @param {{ strategies?: Array<Record<string, unknown>>; isLive?: boolean }} props
 */
export default function DataPanel({ strategies = [], isLive = false }) {
  const [tab, setTab] = useState('market')
  const [overview, setOverview] = useState(null)
  const [coins, setCoins] = useState([])
  const [sentiment, setSentiment] = useState(null)
  const [social, setSocial] = useState(null)
  const [newsFilter, setNewsFilter] = useState('all')
  const [knowledge, setKnowledge] = useState(null)
  const [kbFilter, setKbFilter] = useState('all')
  const [airdrops, setAirdrops] = useState(null)
  const [lunarcrush, setLunarcrush] = useState(null)
  const [err, setErr] = useState(null)

  const loadMarket = useCallback(async () => {
    try {
      const [ov, c] = await Promise.all([
        getJson('/api/market/overview'),
        getJson('/api/market/coins'),
      ])
      setOverview(ov)
      setCoins(Array.isArray(c?.coins) ? c.coins : [])
      setErr(null)
    } catch (e) {
      setErr(String(e?.message || e))
    }
  }, [])

  const loadSentiment = useCallback(async () => {
    try {
      const s = await getJson('/api/sentiment')
      setSentiment(s)
      setErr(null)
    } catch (e) {
      setErr(String(e?.message || e))
    }
  }, [])

  const loadSocial = useCallback(async () => {
    try {
      const soc = await getJson('/api/social/all')
      setSocial(soc)
      setErr(null)
    } catch (e) {
      setErr(String(e?.message || e))
    }
  }, [])

  const loadKnowledge = useCallback(async () => {
    try {
      const [latest, status] = await Promise.all([
        getJson('/api/knowledge/latest'),
        getJson('/api/knowledge/status'),
      ])
      setKnowledge({ ...latest, learner: status })
    } catch (e) {
      setErr(String(e?.message || e))
    }
  }, [])

  const loadAirdrops = useCallback(async () => {
    try {
      const data = await getJson('/api/airdrops')
      setAirdrops(data)
    } catch (e) {
      console.warn('airdrops load failed', e)
    }
  }, [])

  const loadLunarcrush = useCallback(async () => {
    try {
      const data = await getJson('/api/lunarcrush/summary')
      setLunarcrush(data)
    } catch (e) {
      console.warn('lunarcrush load failed', e)
    }
  }, [])

  useEffect(() => {
    const m = setInterval(loadMarket, 120_000)
    const s = setInterval(loadSentiment, 300_000)
    const n = setInterval(loadSocial, 300_000)
    const k = setInterval(loadKnowledge, 60_000)
    const a = setInterval(loadAirdrops, 3600_000)
    const lc = setInterval(loadLunarcrush, 300_000) // 5分钟刷新
    return () => {
      clearInterval(m)
      clearInterval(s)
      clearInterval(n)
      clearInterval(k)
      clearInterval(a)
      clearInterval(lc)
    }
  }, [loadMarket, loadSentiment, loadSocial, loadKnowledge, loadAirdrops, loadLunarcrush])

  useEffect(() => {
    const t = setTimeout(() => {
      void Promise.all([loadMarket(), loadSentiment(), loadSocial(), loadKnowledge(), loadAirdrops(), loadLunarcrush()])
    }, 0)
    return () => clearTimeout(t)
  }, [loadMarket, loadSentiment, loadSocial, loadKnowledge, loadAirdrops, loadLunarcrush])

  const gm = overview?.global_market ?? {}
  const totalMcap = gm.total_market_cap ?? gm.total_market_cap_usd
  const mcapCh24 =
    gm.market_cap_change_percentage_24h_usd ??
    gm.market_cap_change_24h ??
    gm.change_24h
  const btcDom = gm.btc_dominance ?? gm.btc_dominance_percentage
  const ethDom = gm.eth_dominance ?? gm.eth_dominance_percentage

  const topCoins = overview?.top_coins?.coins ?? []
  const trendingRaw = overview?.trending?.trending ?? []

  const filteredNews = useMemo(() => {
    const list = Array.isArray(social?.news) ? social.news : []
    if (newsFilter === 'all') return list
    return list.filter((item) => {
      const cat = String(item?.category ?? '').toLowerCase()
      const key = newsFilter.toLowerCase()
      return cat.includes(key) || String(item?.category ?? '') === newsFilter
    })
  }, [social, newsFilter])

  const newsSources = social?.news_sources
  const activeSourcesCount =
    newsSources && typeof newsSources === 'object'
      ? Object.keys(newsSources).length
      : 0
  const totalNews = Array.isArray(social?.news) ? social.news.length : 0

  const redditCrypto = Array.isArray(social?.reddit_crypto)
    ? social.reddit_crypto
    : []
  const redditDefi = Array.isArray(social?.reddit_defi)
    ? social.reddit_defi
    : []

  const score = Number(sentiment?.composite_score)
  const gaugePct = Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : 0

  return (
    <aside className={styles.panel} aria-label="实时数据面板">
      <header className={styles.header}>
        <div className={styles.headerTitle}>
          <span className={styles.headerDot} aria-hidden />
          <h2 className={styles.title}>数据面板</h2>
          {isLive && (
            <span className={styles.liveBadge} title="实时连接">
              实时
            </span>
          )}
        </div>
        {err && <p className={styles.errBanner}>加载异常：{err}</p>}
        <nav className={styles.tabs} role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? styles.tabActive : styles.tab}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <div className={styles.body}>
        {tab === 'market' && (
          <div className={styles.tabPane} role="tabpanel">
            <section className={styles.card}>
              <h3 className={styles.cardTitle}>全球市场</h3>
              <div className={styles.globalGrid}>
                <div>
                  <div className={styles.muted}>总市值</div>
                  <div className={`${styles.mono} ${styles.statLg}`}>
                    {fmtBig(totalMcap)}
                  </div>
                </div>
                <div>
                  <div className={styles.muted}>24 小时涨跌</div>
                  <div
                    className={`${styles.mono} ${styles.statLg} ${fmtChange(mcapCh24).cls}`}
                  >
                    {fmtChange(mcapCh24).text}
                  </div>
                </div>
                <div>
                  <div className={styles.muted}>BTC 占比</div>
                  <div className={`${styles.mono} ${styles.statMd}`}>
                    {btcDom != null && Number.isFinite(Number(btcDom))
                      ? `${Number(btcDom).toFixed(2)}%`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className={styles.muted}>ETH 占比</div>
                  <div className={`${styles.mono} ${styles.statMd}`}>
                    {ethDom != null && Number.isFinite(Number(ethDom))
                      ? `${Number(ethDom).toFixed(2)}%`
                      : '—'}
                  </div>
                </div>
              </div>
            </section>

            <section className={styles.card}>
              <h3 className={styles.cardTitle}>币种列表</h3>
              <div className={styles.tableHead}>
                <span>#</span>
                <span>交易对</span>
                <span className={styles.alignR}>价格</span>
                <span className={styles.alignR}>24h</span>
              </div>
              <ul className={styles.coinList}>
                {(coins.length ? coins : topCoins).map((c, i) => {
                  const sym = c.symbol ?? c.sym ?? '—'
                  const name = c.name ?? ''
                  const price = c.price
                  const ch = c.change_24h ?? c.change24h ?? c.price_change_24h
                  const chFmt = fmtChange(ch)
                  return (
                    <li key={`${sym}-${i}`} className={styles.coinRow}>
                      <span className={`${styles.mono} ${styles.rank}`}>
                        {i + 1}
                      </span>
                      <span className={styles.coinName}>
                        <span className={`${styles.mono} ${styles.sym}`}>
                          {sym}
                        </span>
                        <span className={styles.nameSub}>{name}</span>
                      </span>
                      <span className={`${styles.mono} ${styles.alignR}`}>
                        {fmtPrice(price)}
                      </span>
                      <span className={`${styles.mono} ${styles.alignR} ${chFmt.cls}`}>
                        {chFmt.text}
                      </span>
                    </li>
                  )
                })}
                {!coins.length && !topCoins.length && (
                  <li className={styles.empty}>暂无币种数据</li>
                )}
              </ul>
            </section>

            <section className={styles.card}>
              <h3 className={styles.cardTitle}>热门趋势</h3>
              <div className={styles.trending}>
                {trendingRaw.length === 0 && (
                  <span className={styles.emptyInline}>暂无趋势数据</span>
                )}
                {trendingRaw.map((item, i) => {
                  const label =
                    typeof item === 'string'
                      ? item
                      : item?.symbol ?? item?.name ?? JSON.stringify(item)
                  return (
                    <span key={`${label}-${i}`} className={styles.trendChip}>
                      <span className={styles.mono}>{label}</span>
                    </span>
                  )
                })}
              </div>
            </section>
          </div>
        )}

        {tab === 'sentiment' && (
          <div className={styles.tabPane} role="tabpanel">
            <section className={styles.card}>
              <h3 className={styles.cardTitle}>综合情绪指数</h3>
              <p className={styles.sentLabel}>
                {sentiment?.overall_sentiment ?? '加载中…'}
              </p>
              <div className={styles.gaugeWrap}>
                <div className={styles.gaugeBar}>
                  <div
                    className={styles.gaugeNeedle}
                    style={{ left: `${gaugePct}%` }}
                    title={`${gaugePct}`}
                  />
                </div>
                <div className={styles.gaugeScale}>
                  <span className={styles.mono}>0</span>
                  <span className={styles.mono}>50</span>
                  <span className={styles.mono}>100</span>
                </div>
                <div className={`${styles.mono} ${styles.gaugeScore}`}>
                  {Number.isFinite(score) ? score.toFixed(1) : '—'}
                </div>
              </div>
            </section>

            <section className={styles.card}>
              <h3 className={styles.cardTitle}>恐惧与贪婪</h3>
              <div className={styles.fgRow}>
                <div className={`${styles.mono} ${styles.fgValue}`}>
                  {sentiment?.components?.fear_greed?.current_value ?? '—'}
                </div>
                <div>
                  <div className={styles.fgClass}>
                    {sentiment?.components?.fear_greed?.classification ?? '—'}
                  </div>
                  <div className={styles.signal}>
                    信号：{sentiment?.components?.fear_greed?.signal ?? '—'}
                  </div>
                </div>
              </div>
            </section>

            <section className={styles.card}>
              <h3 className={styles.cardTitle}>多空比例</h3>
              <div className={styles.lsBar}>
                <div
                  className={styles.lsLong}
                  style={{
                    width: `${Math.min(100, Math.max(0, Number(sentiment?.components?.long_short?.long_pct) || 50))}%`,
                  }}
                />
              </div>
              <div className={styles.lsMeta}>
                <span>
                  多头{' '}
                  <strong className={styles.mono}>
                    {sentiment?.components?.long_short?.long_pct != null
                      ? `${Number(sentiment.components.long_short.long_pct).toFixed(1)}%`
                      : '—'}
                  </strong>
                </span>
                <span>
                  空头{' '}
                  <strong className={styles.mono}>
                    {sentiment?.components?.long_short?.short_pct != null
                      ? `${Number(sentiment.components.long_short.short_pct).toFixed(1)}%`
                      : '—'}
                  </strong>
                </span>
              </div>
              <div className={styles.signal}>
                多空比{' '}
                <span className={styles.mono}>
                  {sentiment?.components?.long_short?.long_short_ratio ?? '—'}
                </span>
                {' · '}
                信号：{sentiment?.components?.long_short?.signal ?? '—'}
              </div>
            </section>

            <section className={styles.card}>
              <h3 className={styles.cardTitle}>资金费率</h3>
              <div className={`${styles.mono} ${styles.funding}`}>
                {(() => {
                  const raw = sentiment?.components?.funding_rate?.rate_pct
                  if (raw == null) return '—'
                  if (typeof raw === 'string') return raw
                  const n = Number(raw)
                  return Number.isFinite(n) ? `${n.toFixed(4)}%` : '—'
                })()}
              </div>
              <div className={styles.signal}>
                信号：{sentiment?.components?.funding_rate?.signal ?? '—'}
              </div>
            </section>
          </div>
        )}

        {tab === 'social_intel' && (() => {
          const topSocial = lunarcrush?.top_social_coins?.coins ?? []
          const btcS = lunarcrush?.btc_social ?? {}
          const ethS = lunarcrush?.eth_social ?? {}
          const sentLabel = (v) => {
            if (!v && v !== 0) return { text: '中性', color: 'var(--text-muted)' }
            if (v > 60) return { text: '看涨 📈', color: 'var(--accent-green)' }
            if (v < 40) return { text: '看跌 📉', color: 'var(--accent-red)' }
            return { text: '中性 ➡️', color: 'var(--accent-yellow)' }
          }
          const fmtVol = (v) => {
            if (!v) return '—'
            if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`
            if (v >= 1e6) return `$${(v / 1e6).toFixed(0)}M`
            if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`
            return v.toLocaleString()
          }

          return (
            <div className={styles.tabPane} role="tabpanel">
              <section className={styles.card}>
                <h3 className={styles.cardTitle}>🌙 社交情报中心</h3>
                <div className={styles.muted} style={{ fontSize: '.7rem', marginBottom: 8 }}>
                  综合 CoinGecko 情绪 + Binance 交易活跃度 · 每5分钟更新
                </div>
              </section>

              {/* BTC & ETH 社交详情 */}
              {[{ label: 'BTC', data: btcS }, { label: 'ETH', data: ethS }].map(({ label, data: d }) => {
                if (!d || d.error) return null
                const sl = sentLabel(d.sentiment)
                return (
                  <section key={label} className={styles.card} style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: '.9rem' }}>{d.name || label}</span>
                      <span style={{ fontSize: '.75rem', fontWeight: 600, color: sl.color }}>{sl.text}</span>
                    </div>
                    <div className={styles.globalGrid}>
                      <div>
                        <div className={styles.muted}>综合评分</div>
                        <div className={`${styles.mono} ${styles.statLg}`}>{d.galaxy_score || '—'}<span style={{fontSize:'.6rem',color:'var(--text-muted)'}}>/100</span></div>
                      </div>
                      <div>
                        <div className={styles.muted}>看涨比例</div>
                        <div className={`${styles.mono} ${styles.statLg}`} style={{color:'var(--accent-green)'}}>{d.sentiment_up || '—'}%</div>
                      </div>
                      <div>
                        <div className={styles.muted}>24h交易量</div>
                        <div className={`${styles.mono} ${styles.statMd}`}>{fmtVol(d.volume_24h)}</div>
                      </div>
                      <div>
                        <div className={styles.muted}>24h成交笔数</div>
                        <div className={`${styles.mono} ${styles.statMd}`}>{(d.trades_24h || 0).toLocaleString()}</div>
                      </div>
                    </div>
                    {/* 情绪条 */}
                    {(d.sentiment_up > 0 || d.sentiment_down > 0) && (
                      <div style={{ marginTop: 10 }}>
                        <div className={styles.muted} style={{ fontSize: '.65rem', marginBottom: 4 }}>社区情绪投票</div>
                        <div className={styles.lsBar}>
                          <div className={styles.lsLong} style={{ width: `${d.sentiment_up || 50}%`, background: 'var(--accent-green)' }} />
                        </div>
                        <div className={styles.lsMeta}>
                          <span>看涨 <strong className={styles.mono}>{d.sentiment_up?.toFixed(1)}%</strong></span>
                          <span>看跌 <strong className={styles.mono}>{d.sentiment_down?.toFixed(1)}%</strong></span>
                        </div>
                      </div>
                    )}
                    {d.watchlist_users > 0 && (
                      <div className={styles.muted} style={{ fontSize: '.65rem', marginTop: 6 }}>
                        👀 {(d.watchlist_users).toLocaleString()} 人关注
                        {d.change_7d != null && <> · 7日涨跌 <span className={styles.mono} style={{color: d.change_7d > 0 ? 'var(--accent-green)' : 'var(--accent-red)'}}>{d.change_7d > 0 ? '+' : ''}{d.change_7d}%</span></>}
                      </div>
                    )}
                  </section>
                )
              })}

              {/* 社交热度排名 */}
              <section className={styles.card}>
                <h3 className={styles.cardTitle}>社交热度排名 Top {topSocial.length || 15}</h3>
                <div className={styles.tableHead}>
                  <span>#</span>
                  <span>币种</span>
                  <span className={styles.alignR}>评分</span>
                  <span className={styles.alignR}>情绪</span>
                </div>
                <ul className={styles.coinList}>
                  {topSocial.map((c, i) => {
                    const sl = sentLabel(c.sentiment)
                    const chFmt = fmtChange(c.change_24h)
                    return (
                      <li key={`${c.symbol}-${i}`} className={styles.coinRow}>
                        <span className={`${styles.mono} ${styles.rank}`}>{i + 1}</span>
                        <span className={styles.coinName}>
                          <span className={`${styles.mono} ${styles.sym}`}>
                            {c.symbol}{c.is_trending ? ' 🔥' : ''}
                          </span>
                          <span className={styles.nameSub}>
                            {chFmt.text} · {fmtVol(c.volume_24h)}
                          </span>
                        </span>
                        <span className={`${styles.mono} ${styles.alignR}`}>{c.galaxy_score}</span>
                        <span className={`${styles.mono} ${styles.alignR}`} style={{ color: sl.color, fontSize: '.7rem' }}>{sl.text}</span>
                      </li>
                    )
                  })}
                  {topSocial.length === 0 && (
                    <li className={styles.empty}>社交数据加载中…</li>
                  )}
                </ul>
              </section>
            </div>
          )
        })()}

        {tab === 'strategy' && (
          <div className={styles.tabPane} role="tabpanel">
            {!strategies.length && (
              <p className={styles.empty}>暂无策略卡片</p>
            )}
            <ul className={styles.strategyList}>
              {strategies.map((st, i) => (
                <li key={i} className={styles.strategyCard}>
                  <div className={styles.strategyTop}>
                    <span className={styles.strategyAuthor}>
                      {String(st.author ?? '匿名')}
                    </span>
                    {st.category != null && st.category !== '' && (
                      <span className={styles.badge}>
                        {String(st.category)}
                      </span>
                    )}
                  </div>
                  <p className={styles.strategyBody}>
                    {String(st.content ?? '')}
                  </p>
                  <div className={styles.strategyFoot}>
                    <span className={styles.muted}>
                      {st.date != null ? String(st.date) : ''}
                      {st.source != null && st.source !== '' && (
                        <> · {String(st.source)}</>
                      )}
                    </span>
                    <button type="button" className={styles.applyBtn}>
                      应用到对话
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === 'news' && (
          <div className={styles.tabPane} role="tabpanel">
            <section className={styles.card}>
              <h3 className={styles.cardTitle}>来源统计</h3>
              <div className={styles.sourceStats}>
                <div>
                  <div className={styles.muted}>活跃来源</div>
                  <div className={`${styles.mono} ${styles.statLg}`}>
                    {activeSourcesCount}
                  </div>
                </div>
                <div>
                  <div className={styles.muted}>资讯总数</div>
                  <div className={`${styles.mono} ${styles.statLg}`}>
                    {totalNews}
                  </div>
                </div>
              </div>
            </section>

            <div className={styles.filterRow}>
              {NEWS_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={
                    newsFilter === f.id ? styles.filterOn : styles.filterBtn
                  }
                  onClick={() => setNewsFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <section className={styles.newsSection}>
              <h3 className={styles.sectionHeading}>快讯</h3>
              <ul className={styles.newsList}>
                {filteredNews.map((n, i) => (
                  <li key={i} className={styles.newsItem}>
                    {n.url ? (
                      <a
                        href={n.url}
                        className={styles.newsLink}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <div className={styles.newsHead}>
                          {n.source_icon ? (
                            <img
                              src={n.source_icon}
                              alt=""
                              className={styles.newsIcon}
                            />
                          ) : (
                            <span className={styles.newsIconPh} aria-hidden />
                          )}
                          <span className={styles.newsTitle}>
                            {n.title ?? '无标题'}
                          </span>
                        </div>
                        {n.summary && (
                          <p className={styles.newsSummary}>{n.summary}</p>
                        )}
                        <div className={styles.newsMeta}>
                          <span>{n.source ?? '—'}</span>
                          {n.category != null && n.category !== '' && (
                            <span className={styles.catBadge}>
                              {String(n.category)}
                            </span>
                          )}
                          <span className={`${styles.mono} ${styles.timeAgo}`}>
                            {timeAgo(n.published_at)}
                          </span>
                        </div>
                      </a>
                    ) : (
                      <div className={styles.newsLink}>
                        <div className={styles.newsHead}>
                          <span className={styles.newsIconPh} aria-hidden />
                          <span className={styles.newsTitle}>
                            {n.title ?? '无标题'}
                          </span>
                        </div>
                        {n.summary && (
                          <p className={styles.newsSummary}>{n.summary}</p>
                        )}
                        <div className={styles.newsMeta}>
                          <span>{n.source ?? '—'}</span>
                          {n.category != null && n.category !== '' && (
                            <span className={styles.catBadge}>
                              {String(n.category)}
                            </span>
                          )}
                          <span className={`${styles.mono} ${styles.timeAgo}`}>
                            {timeAgo(n.published_at)}
                          </span>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
                {filteredNews.length === 0 && (
                  <li className={styles.empty}>暂无资讯</li>
                )}
              </ul>
            </section>

            <section className={styles.redditSection}>
              <h3 className={styles.sectionHeading}>社区热议 · 加密货币</h3>
              <ul className={styles.redditList}>
                {redditCrypto.map((r, i) => (
                  <li key={i} className={styles.redditItem}>
                    {r.url ? (
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.redditLink}
                      >
                        <span className={styles.redditTitle}>
                          {r.title ?? '—'}
                        </span>
                        <div className={styles.redditMeta}>
                          <span>{r.author ?? '—'}</span>
                          <span className={styles.mono}>
                            分数 {r.score ?? 0} · 评论 {r.num_comments ?? 0}
                          </span>
                          {r.flair ? (
                            <span className={styles.flair}>{r.flair}</span>
                          ) : null}
                        </div>
                      </a>
                    ) : (
                      <div className={styles.redditLink}>
                        <span className={styles.redditTitle}>
                          {r.title ?? '—'}
                        </span>
                        <div className={styles.redditMeta}>
                          <span>{r.author ?? '—'}</span>
                          <span className={styles.mono}>
                            分数 {r.score ?? 0} · 评论 {r.num_comments ?? 0}
                          </span>
                          {r.flair ? (
                            <span className={styles.flair}>{r.flair}</span>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </li>
                ))}
                {redditCrypto.length === 0 && (
                  <li className={styles.empty}>暂无帖子</li>
                )}
              </ul>
            </section>

            <section className={styles.redditSection}>
              <h3 className={styles.sectionHeading}>社区热议 · 去中心化金融</h3>
              <ul className={styles.redditList}>
                {redditDefi.map((r, i) => (
                  <li key={i} className={styles.redditItem}>
                    {r.url ? (
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.redditLink}
                      >
                        <span className={styles.redditTitle}>
                          {r.title ?? '—'}
                        </span>
                        <div className={styles.redditMeta}>
                          <span>{r.author ?? '—'}</span>
                          <span className={styles.mono}>
                            分数 {r.score ?? 0} · 评论 {r.num_comments ?? 0}
                          </span>
                          {r.flair ? (
                            <span className={styles.flair}>{r.flair}</span>
                          ) : null}
                        </div>
                      </a>
                    ) : (
                      <div className={styles.redditLink}>
                        <span className={styles.redditTitle}>
                          {r.title ?? '—'}
                        </span>
                        <div className={styles.redditMeta}>
                          <span>{r.author ?? '—'}</span>
                          <span className={styles.mono}>
                            分数 {r.score ?? 0} · 评论 {r.num_comments ?? 0}
                          </span>
                          {r.flair ? (
                            <span className={styles.flair}>{r.flair}</span>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </li>
                ))}
                {redditDefi.length === 0 && (
                  <li className={styles.empty}>暂无帖子</li>
                )}
              </ul>
            </section>
          </div>
        )}

        {tab === 'airdrop' && (() => {
          const drops = airdrops?.airdrops ?? []
          const lastScan = airdrops?.last_scan
          const riskColors = { low: 'var(--accent-green)', medium: 'var(--accent-yellow)', high: 'var(--accent-red)' }
          const riskLabels = { low: '🟢 低风险', medium: '🟡 中风险', high: '🔴 高风险' }
          const statusColors = { '未发币': 'var(--accent-purple)', '交互中': 'var(--accent-blue)', '测试网': 'var(--accent-cyan)', '进行中': 'var(--accent-green)', '第二季': 'var(--accent-yellow)', '主网上线': 'var(--accent-green)', '已上线': 'var(--accent-orange)' }

          return (
            <div className={styles.tabPane} role="tabpanel">
              <section className={styles.card}>
                <h3 className={styles.cardTitle}>🪂 空投雷达</h3>
                <div className={styles.muted} style={{ fontSize: '.7rem', marginBottom: 8 }}>
                  每日自动扫描 · 上次扫描：{lastScan ? new Date(lastScan * 1000).toLocaleString('zh-CN') : '加载中…'}
                  {' · '}{drops.length} 个机会
                </div>
              </section>

              {drops.length === 0 && (
                <section className={styles.card}>
                  <div className={styles.muted} style={{ textAlign: 'center', padding: '20px 0' }}>
                    空投数据加载中…
                  </div>
                </section>
              )}

              {drops.map(d => (
                <section key={d.id} className={styles.card} style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: '.85rem' }}>{d.title}</span>
                      <span style={{
                        fontSize: '.6rem', fontWeight: 600, padding: '2px 6px', borderRadius: 4,
                        background: `${statusColors[d.status] || 'var(--accent-blue)'}18`,
                        color: statusColors[d.status] || 'var(--accent-blue)',
                      }}>{d.status}</span>
                    </div>
                    <span style={{
                      fontSize: '.6rem', fontWeight: 600,
                      color: riskColors[d.risk] || 'var(--text-muted)',
                    }}>{riskLabels[d.risk] || d.risk}</span>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                    <span style={{
                      fontSize: '.6rem', padding: '1px 6px', borderRadius: 4,
                      background: 'var(--bg-tertiary)', color: 'var(--text-secondary)',
                    }}>{d.type}</span>
                    {d.category && (
                      <span style={{
                        fontSize: '.6rem', padding: '1px 6px', borderRadius: 4,
                        background: 'var(--bg-tertiary)', color: 'var(--text-secondary)',
                      }}>{d.category}</span>
                    )}
                    {(d.chains || []).slice(0, 3).map(c => (
                      <span key={c} style={{
                        fontSize: '.6rem', padding: '1px 6px', borderRadius: 4,
                        background: 'var(--accent-blue-glow)', color: 'var(--accent-blue)',
                      }}>{c}</span>
                    ))}
                    {d.tvl > 0 && (
                      <span style={{
                        fontSize: '.6rem', padding: '1px 6px', borderRadius: 4,
                        background: 'rgba(16,185,129,.1)', color: 'var(--accent-green)',
                      }}>TVL ${(d.tvl / 1e6).toFixed(0)}M</span>
                    )}
                  </div>

                  <div style={{ fontSize: '.72rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 6 }}>
                    💡 {d.reason}
                  </div>

                  <div style={{
                    fontSize: '.7rem', color: 'var(--accent-blue)', lineHeight: 1.5,
                    padding: '6px 8px', borderRadius: 6,
                    background: 'var(--accent-blue-glow)',
                  }}>
                    🎯 {d.action}
                  </div>

                  {d.url && (
                    <a href={d.url} target="_blank" rel="noopener noreferrer" style={{
                      display: 'inline-block', marginTop: 6, fontSize: '.65rem',
                      color: 'var(--accent-purple)', textDecoration: 'none',
                    }}>
                      🔗 {d.url.replace(/^https?:\/\//, '').split('/')[0]}
                    </a>
                  )}
                </section>
              ))}
            </div>
          )
        })()}

        {tab === 'knowledge' && (() => {
          const learner = knowledge?.learner ?? {}
          const byTopic = knowledge?.by_topic ?? {}
          const stats = knowledge?.stats ?? learner?.knowledge_stats ?? {}
          const topicLabels = {
            market_analysis: '行情趋势', defi_insights: 'DeFi 洞察',
            onchain_patterns: '链上规律', sentiment_signals: '情绪信号',
            news_digest: '新闻摘要', trading_strategies: '交易策略',
            risk_alerts: '风险预警', protocol_updates: '协议更新',
            macro_crypto: '宏观关联', emerging_narratives: '新兴叙事',
          }
          const allTopics = Object.keys(topicLabels)
          const filteredTopics = kbFilter === 'all'
            ? allTopics.filter(t => byTopic[t]?.length)
            : [kbFilter].filter(t => byTopic[t]?.length)

          return (
            <div className={styles.tabPane} role="tabpanel">
              <section className={styles.card}>
                <h3 className={styles.cardTitle}>学习引擎状态</h3>
                <div className={styles.kbStatusGrid}>
                  <div>
                    <div className={styles.muted}>状态</div>
                    <div className={styles.kbStatusBadge} data-status={learner.running ? 'on' : 'off'}>
                      {learner.running ? '🟢 运行中' : '⏸ 已停止'}
                    </div>
                  </div>
                  <div>
                    <div className={styles.muted}>当前任务</div>
                    <div className={`${styles.mono}`} style={{fontSize:'0.8rem'}}>
                      {learner.current_topic ?? learner.status ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className={styles.muted}>学习轮次</div>
                    <div className={`${styles.mono} ${styles.statLg}`}>
                      {learner.cycle_count ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className={styles.muted}>知识总量</div>
                    <div className={`${styles.mono} ${styles.statLg}`}>
                      {stats.total_entries ?? 0}
                    </div>
                  </div>
                </div>
              </section>

              <div className={styles.filterRow}>
                <button
                  type="button"
                  className={kbFilter === 'all' ? styles.filterOn : styles.filterBtn}
                  onClick={() => setKbFilter('all')}
                >全部</button>
                {allTopics.map(t => (
                  <button
                    key={t}
                    type="button"
                    className={kbFilter === t ? styles.filterOn : styles.filterBtn}
                    onClick={() => setKbFilter(t)}
                  >{topicLabels[t]}</button>
                ))}
              </div>

              {filteredTopics.length === 0 && (
                <p className={styles.empty}>
                  {stats.total_entries === 0
                    ? '知识库为空，学习引擎正在启动中…'
                    : '该分类暂无知识条目'}
                </p>
              )}

              {filteredTopics.map(topic => (
                <section key={topic} className={styles.kbTopicSection}>
                  <h3 className={styles.sectionHeading}>
                    {topicLabels[topic] ?? topic}
                    {stats.topic_counts?.[topic] != null && (
                      <span className={styles.kbCount}>{stats.topic_counts[topic]}</span>
                    )}
                  </h3>
                  <ul className={styles.kbList}>
                    {(byTopic[topic] ?? []).map((entry, i) => (
                      <li key={entry.id ?? i} className={styles.kbEntry}>
                        <div className={styles.kbEntryTitle}>{entry.title}</div>
                        {entry.key_points?.length > 0 && (
                          <ul className={styles.kbPoints}>
                            {entry.key_points.slice(0, 4).map((p, j) => (
                              <li key={j}>{p}</li>
                            ))}
                          </ul>
                        )}
                        <p className={styles.kbContent}>
                          {(entry.content ?? '').slice(0, 200)}
                          {(entry.content ?? '').length > 200 ? '…' : ''}
                        </p>
                        <div className={styles.kbMeta}>
                          <span className={styles.kbConfidence}>
                            置信度 {((entry.confidence ?? 0) * 100).toFixed(0)}%
                          </span>
                          {entry.data_sources?.length > 0 && (
                            <span className={styles.muted}>
                              {entry.data_sources.slice(0, 3).join(' · ')}
                            </span>
                          )}
                          <span className={`${styles.mono} ${styles.timeAgo}`}>
                            {timeAgo(entry.created_at)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )
        })()}
      </div>
    </aside>
  )
}
