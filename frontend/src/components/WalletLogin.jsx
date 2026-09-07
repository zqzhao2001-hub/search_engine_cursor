import { useState } from 'react'
import styles from './WalletLogin.module.css'

const WALLETS = [
  {
    id: 'metamask',
    name: 'MetaMask',
    icon: '🦊',
    detect: () => window.ethereum?.isMetaMask,
  },
  {
    id: 'okx',
    name: 'OKX Wallet',
    icon: '⬡',
    detect: () => !!window.okxwallet,
  },
  {
    id: 'trust',
    name: 'Trust Wallet',
    icon: '🛡️',
    detect: () => window.ethereum?.isTrust || !!window.trustwallet,
  },
  {
    id: 'binance',
    name: 'Binance Web3',
    icon: '💛',
    detect: () => window.ethereum?.isBinance || !!window.BinanceChain,
  },
  {
    id: 'coinbase',
    name: 'Coinbase Wallet',
    icon: '🔵',
    detect: () => window.ethereum?.isCoinbaseWallet,
  },
  {
    id: 'tokenpocket',
    name: 'TokenPocket',
    icon: '🟣',
    detect: () => window.ethereum?.isTokenPocket,
  },
]

export default function WalletLogin({ onConnect, connecting, error, onClose, isModal }) {
  const [selected, setSelected] = useState(null)

  const handleConnect = (wallet) => {
    setSelected(wallet.id)
    onConnect(wallet.id)
  }

  return (
    <div className={`${styles.overlay} ${isModal ? styles.modal : ''}`}>
      {isModal && (
        <div className={styles.backdrop} onClick={onClose} />
      )}
      <div className={styles.card}>
        {isModal && (
          <button type="button" className={styles.closeBtn} onClick={onClose}>×</button>
        )}
        <div className={styles.logo}>⚡</div>
        <h1 className={styles.title}>Web3 Trading Agent</h1>
        <p className={styles.desc}>
          {isModal
            ? '免费体验已结束，连接钱包解锁无限对话'
            : 'AI 驱动的 Web3 交易助手，选择钱包连接开始使用'}
        </p>

        <div className={styles.chainBadge}>
          <span className={styles.chainDot} />
          BNB Smart Chain (BSC)
        </div>

        {connecting && selected && (
          <div className={styles.connectingStatus}>
            <span className={styles.spinnerSm} />
            <span>请在 {WALLETS.find(w => w.id === selected)?.name || '钱包'} 中确认连接并签名…</span>
          </div>
        )}

        <div className={styles.walletGrid}>
          {WALLETS.map((w) => {
            const installed = w.detect()
            const isActive = connecting && selected === w.id
            return (
              <button
                key={w.id}
                type="button"
                className={`${styles.walletItem} ${isActive ? styles.walletItemActive : ''}`}
                onClick={() => handleConnect(w)}
                disabled={connecting}
              >
                <span className={styles.walletIcon}>{w.icon}</span>
                <span className={styles.walletName}>{w.name}</span>
                {isActive ? (
                  <span className={styles.spinnerSm} />
                ) : installed ? (
                  <span className={styles.installedBadge}>已安装</span>
                ) : (
                  <span className={styles.notInstalled}>未检测到</span>
                )}
              </button>
            )
          })}
        </div>

        {error && <p className={styles.error}>{error}</p>}

        <div className={styles.steps}>
          <span className={styles.step}>① 选择钱包</span>
          <span className={styles.stepArrow}>→</span>
          <span className={styles.step}>② 确认连接</span>
          <span className={styles.stepArrow}>→</span>
          <span className={styles.step}>③ 签名验证</span>
        </div>

        <p className={styles.hint}>
          连接钱包仅用于身份验证，不会请求任何资产权限
        </p>
      </div>
    </div>
  )
}
