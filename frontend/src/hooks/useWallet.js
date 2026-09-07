import { useState, useCallback, useEffect } from 'react'
import { BrowserProvider } from 'ethers'
import { verifyWallet, logout as apiLogout, getToken, setToken } from './useApi'

const BSC_CHAIN_ID = '0x38' // 56
const BSC_CHAIN = {
  chainId: BSC_CHAIN_ID,
  chainName: 'BNB Smart Chain',
  nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
  rpcUrls: ['https://bsc-dataseed.binance.org/'],
  blockExplorerUrls: ['https://bscscan.com/'],
}

export function useWallet() {
  const [address, setAddress] = useState(() => localStorage.getItem('web3_address') || null)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState(null)

  const isLoggedIn = !!address && !!getToken()

  // 检查已有 token 是否有效
  useEffect(() => {
    const saved = localStorage.getItem('web3_address')
    const token = getToken()
    if (saved && token) {
      setAddress(saved)
    } else {
      setAddress(null)
      setToken(null)
    }
  }, [])

  // 监听账户切换
  useEffect(() => {
    const eth = window.ethereum
    if (!eth) return
    const handleChange = (accounts) => {
      if (!accounts.length) {
        disconnect()
      } else if (accounts[0].toLowerCase() !== address?.toLowerCase()) {
        disconnect()
      }
    }
    eth.on('accountsChanged', handleChange)
    return () => eth.removeListener('accountsChanged', handleChange)
  }, [address])

  const connect = useCallback(async (walletId) => {
    setError(null)
    setConnecting(true)
    try {
      // 获取原始 EIP-1193 provider
      let rawProvider
      if (walletId === 'okx' && window.okxwallet) {
        rawProvider = window.okxwallet
      } else if (walletId === 'trust' && window.trustwallet) {
        rawProvider = window.trustwallet
      } else if (walletId === 'binance' && window.BinanceChain) {
        rawProvider = window.BinanceChain
      } else if (window.ethereum) {
        rawProvider = window.ethereum
      } else {
        throw new Error('未检测到钱包插件，请先安装对应钱包')
      }

      // 切换到 BSC
      try {
        await rawProvider.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: BSC_CHAIN_ID }],
        })
      } catch (switchErr) {
        if (switchErr.code === 4902) {
          await rawProvider.request({
            method: 'wallet_addEthereumChain',
            params: [BSC_CHAIN],
          })
        } else {
          throw switchErr
        }
      }

      const provider = new BrowserProvider(rawProvider)

      const signer = await provider.getSigner()
      const addr = await signer.getAddress()

      // 签名验证
      const message = `Web3 Trading Agent 登录验证\n\n钱包: ${addr}\n时间: ${new Date().toISOString()}`
      const signature = await signer.signMessage(message)

      const result = await verifyWallet(addr, signature, message)

      setAddress(result.address)
      localStorage.setItem('web3_address', result.address)
    } catch (e) {
      const msg = e?.message || '连接失败'
      if (msg.includes('user rejected') || msg.includes('User denied')) {
        setError('用户取消了签名')
      } else {
        setError(msg)
      }
    } finally {
      setConnecting(false)
    }
  }, [])

  const disconnect = useCallback(async () => {
    await apiLogout()
    setAddress(null)
    localStorage.removeItem('web3_address')
  }, [])

  return { address, isLoggedIn, connecting, error, connect, disconnect }
}
