import { useState, useCallback } from 'react'
import { useWallet } from './hooks/useWallet'
import { useTheme } from './hooks/useTheme'
import { getSession } from './hooks/useApi'
import WalletLogin from './components/WalletLogin'
import Sidebar from './components/Sidebar'
import ChatPanel from './components/ChatPanel'
import DataPanel from './components/DataPanel'

export default function App() {
  const wallet = useWallet()
  const { isDark, toggle: toggleTheme } = useTheme()
  const [panelOpen, setPanelOpen] = useState(true)
  const [strategies, setStrategies] = useState([])
  const [isLive, setIsLive] = useState(false)
  const [showWalletModal, setShowWalletModal] = useState(false)

  const [activeSessionId, setActiveSessionId] = useState(null)
  const [loadedMessages, setLoadedMessages] = useState(null)

  const handleStrategies = useCallback((data, live) => {
    setStrategies(data || [])
    setIsLive(!!live)
  }, [])

  const handleNewChat = useCallback(() => {
    setActiveSessionId(null)
    setLoadedMessages(null)
  }, [])

  const handleSelectSession = useCallback(async (sessionId) => {
    try {
      const data = await getSession(sessionId)
      setActiveSessionId(sessionId)
      setLoadedMessages(data.messages || [])
    } catch {
      setActiveSessionId(null)
      setLoadedMessages(null)
    }
  }, [])

  const handleTrialExhausted = useCallback(() => {
    setShowWalletModal(true)
  }, [])

  const handleWalletConnected = useCallback(() => {
    setShowWalletModal(false)
  }, [])

  return (
    <>
      <div className="bg-grid" />
      <div className="bg-orb a" />
      <div className="bg-orb b" />

      {showWalletModal && !wallet.isLoggedIn && (
        <WalletLogin
          onConnect={async (walletId) => {
            await wallet.connect(walletId)
          }}
          connecting={wallet.connecting}
          error={wallet.error}
          onClose={() => setShowWalletModal(false)}
          isModal
        />
      )}

      <div className="app-layout">
        {wallet.isLoggedIn && (
          <Sidebar
            wallet={wallet.address}
            onNewChat={handleNewChat}
            onSelectSession={handleSelectSession}
            activeSessionId={activeSessionId}
            onDisconnect={wallet.disconnect}
          />
        )}

        <ChatPanel
          onTogglePanel={() => setPanelOpen(p => !p)}
          onStrategies={handleStrategies}
          activeSessionId={activeSessionId}
          loadedMessages={loadedMessages}
          onSessionCreated={setActiveSessionId}
          isLoggedIn={wallet.isLoggedIn}
          walletAddress={wallet.address}
          onTrialExhausted={handleTrialExhausted}
          onConnectWallet={() => setShowWalletModal(true)}
          isDark={isDark}
          onToggleTheme={toggleTheme}
        />
        {panelOpen && (
          <DataPanel strategies={strategies} isLive={isLive} />
        )}
      </div>
    </>
  )
}
