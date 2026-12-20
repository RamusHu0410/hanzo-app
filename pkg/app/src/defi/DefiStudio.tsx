'use client'

/**
 * Hanzo Native Post-Quantum Wallet (`ML-DSA-65` / EIP-2718 `0x50`) & DeFi Studio.
 *
 * Mounted at `/wallet` and `/defi` across Hanzo Web (`hanzo.app`) and Hanzo Desktop (Tauri v2).
 * Single-header layout, pure `@hanzo/ui` + `@hanzo/gui` tokens, 100% live reads from:
 *  - `/v1/chain/hanzo/rpc` (Hanzo L1, chainID 36963, native `$AI` + `$SI` governance)
 *  - `/v1/graph/hanzo/amm/graphql` (live AMM pools & reserves)
 *  - `/v1/indexer/hanzo/...` (live balances, tx history, PoAI staking, `$SI` governance, `.hmem`)
 *  - `/v1/wallet` (native Post-Quantum `ML-DSA-65` custody & EIP-2718 `0x50` signing)
 *
 * Zero fake balances, TVL, APYs, or token prices.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import {
  Box,
  Button,
  Input,
  Separator,
  Text,
  XStack,
  YStack,
} from '@hanzo/ui'
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowUpRight,
  Check,
  Coins,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  Layers,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Vote,
  Wallet,
} from 'lucide-react'
import { api } from '../lib/api'
import { bearer, org as currentOrg } from '../lib/session'
import {
  buildHmemDepositMeteringCreditTx,
  buildHmemWithdrawTx,
  buildHmemWithdrawUnusedCreditTx,
  buildMarketDepositCreditTx,
  connectExternalWallet,
  createPqWallet,
  detectExternalEvmProvider,
  EIP2718_PQ_TX_TYPE,
  encodeAddLiquidity,
  encodeErc20Transfer,
  encodePoaiClaimRewards,
  encodePoaiStake,
  encodePoaiUnstake,
  encodeRemoveLiquidity,
  encodeSiDelegate,
  encodeSwapExactTokensForTokens,
  ethEstimateGas,
  ethGasPrice,
  ethGetBalance,
  fetchAddressTokenBalances,
  fetchAddressTransactions,
  fetchAmmPools,
  fetchHmemMeteringAccounts,
  fetchPoaiStakingSnapshot,
  fetchSiGovernanceSnapshot,
  formatAddressShort,
  formatUnits,
  HANZO_CHAIN_ID,
  HANZO_GOVERNANCE_CONTRACTS,
  HANZO_GOVERNANCE_DECIMALS,
  HANZO_GOVERNANCE_SYMBOL,
  HANZO_GOVERNANCE_URL,
  HANZO_NATIVE_DECIMALS,
  HANZO_NATIVE_SYMBOL,
  isValidAddress,
  listPqWallets,
  normalizeAddress,
  parseUnits,
  PQ_SCHEME_LABEL,
  quoteConstantProductSwap,
  readHmemClaimable,
  readHmemMeteringBalance,
  readMarketHasAccess,
  sendTxViaExternalProvider,
  signAndBroadcastPqTx,
  type AmmPool,
  type ChainTransactionRecord,
  type DefiRequestContext,
  type Eip1193ProviderLike,
  type HmemMeteringAccount,
  type PoaiStakingSnapshot,
  type PqWalletRecord,
  type SiGovernanceSnapshot,
  type TokenBalance,
  type UnsignedEvmTx,
} from './api'

export type DefiStudioTab = 'portfolio' | 'swap' | 'pools' | 'hmem'

const SLIPPAGE_OPTIONS_BPS = [10, 50, 100, 200] as const

/** Deterministic visual QR matrix for an address string (pure SVG using `currentColor`, zero raw colors). */
function AddressQrSvg({ address }: { readonly address: string }) {
  const size = 15
  const cells = useMemo(() => {
    const grid: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
    const drawFinder = (ox: number, oy: number) => {
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const border = r === 0 || r === 4 || c === 0 || c === 4
          const center = r === 2 && c === 2
          grid[oy + r]![ox + c] = border || center
        }
      }
    }
    drawFinder(0, 0)
    drawFinder(size - 5, 0)
    drawFinder(0, size - 5)

    let hash = 2166136261
    for (let i = 0; i < address.length; i++) {
      hash ^= address.charCodeAt(i)
      hash = Math.imul(hash, 16777619)
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inFinder = (r < 6 && c < 6) || (r < 6 && c >= size - 6) || (r >= size - 6 && c < 6)
        if (inFinder) continue
        hash ^= (r * 31 + c * 17 + (address.charCodeAt((r * size + c) % Math.max(1, address.length)) || 0))
        hash = Math.imul(hash, 16777619)
        grid[r]![c] = (hash & 1) === 1
      }
    }
    return grid
  }, [address])

  return (
    <Box
      p="$2"
      rounded="$3"
      bg="$background"
      borderWidth={1}
      borderColor="$edge"
      width={116}
      height={116}
      items="center"
      justify="center"
    >
      <svg
        width={96}
        height={96}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`Address QR ${formatAddressShort(address)}`}
      >
        {cells.map((row, r) =>
          row.map((on, c) =>
            on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="currentColor" /> : null,
          ),
        )}
      </svg>
    </Box>
  )
}

function emptyPoaiSnapshot(): PoaiStakingSnapshot {
  return {
    contractAddress: null,
    totalStakedWei: 0n,
    userStakedWei: 0n,
    claimableRewardsWei: 0n,
    positions: [],
  }
}

function emptySiSnapshot(): SiGovernanceSnapshot {
  return {
    tokenAddress: HANZO_GOVERNANCE_CONTRACTS.si,
    veSiAddress: HANZO_GOVERNANCE_CONTRACTS.veSI,
    xSiAddress: HANZO_GOVERNANCE_CONTRACTS.xSI,
    governorAddress: HANZO_GOVERNANCE_CONTRACTS.governor,
    timelockAddress: HANZO_GOVERNANCE_CONTRACTS.timelock,
    balanceWei: 0n,
    veSiBalanceWei: 0n,
    xSiBalanceWei: 0n,
    votingPowerWei: 0n,
    delegatee: null,
    activeProposals: 0,
    governanceUrl: HANZO_GOVERNANCE_URL,
  }
}

export function DefiStudio({
  initialTab = 'portfolio',
  onNavigate,
}: {
  readonly initialTab?: DefiStudioTab
  readonly onNavigate?: (path: string) => void
}) {
  const { t } = useI18n()
  const [tab, setTab] = useState<DefiStudioTab>(initialTab)

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  const selectTab = (next: DefiStudioTab) => {
    setTab(next)
    if (onNavigate) {
      onNavigate(next === 'portfolio' ? '/wallet' : `/defi/${next}`)
    }
  }

  const ctx = useCallback(
    (): DefiRequestContext => ({
      apiBase: api(),
      token: bearer(),
      org: currentOrg(),
    }),
    [],
  )

  // Wallet & identity state
  const [wallets, setWallets] = useState<PqWalletRecord[]>([])
  const [selectedWalletId, setSelectedWalletId] = useState<string>('')
  const [externalAddress, setExternalAddress] = useState<string | null>(null)
  const [externalProvider, setExternalProvider] = useState<Eip1193ProviderLike | null>(null)
  const [loadingWallets, setLoadingWallets] = useState(false)
  const [creatingWallet, setCreatingWallet] = useState(false)
  const [newWalletName, setNewWalletName] = useState('')
  const [newWalletScheme, setNewWalletScheme] = useState<'pulsar' | 'hybrid'>('pulsar')
  const [showPublicKey, setShowPublicKey] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  // Live chain balances, governance, tx history, AMM, staking, HmemMarket
  const [nativeBalanceWei, setNativeBalanceWei] = useState<bigint | null>(null)
  const [tokenBalances, setTokenBalances] = useState<TokenBalance[]>([])
  const [transactions, setTransactions] = useState<ChainTransactionRecord[]>([])
  const [pools, setPools] = useState<AmmPool[]>([])
  const [poaiSnapshot, setPoaiSnapshot] = useState<PoaiStakingSnapshot>(emptyPoaiSnapshot)
  const [siSnapshot, setSiSnapshot] = useState<SiGovernanceSnapshot>(emptySiSnapshot)
  const [gasPriceWei, setGasPriceWei] = useState<bigint | null>(null)

  // Contract addresses (live-discovered or canonical HIP-1480 defaults, user-overridable)
  const [stakingContract, setStakingContract] = useState('')
  const [siTokenContract, setSiTokenContract] = useState<string>(HANZO_GOVERNANCE_CONTRACTS.si)
  const [hmemMarketAddress, setHmemMarketAddress] = useState('')
  const [hmemClaimableWei, setHmemClaimableWei] = useState<bigint | null>(null)
  const [hmemAccounts, setHmemAccounts] = useState<HmemMeteringAccount[]>([])
  const [hmemLookupBankId, setHmemLookupBankId] = useState('')
  const [hmemLookupBalanceWei, setHmemLookupBalanceWei] = useState<bigint | null>(null)
  const [hmemDepositAmount, setHmemDepositAmount] = useState('')
  const [hmemWithdrawAmount, setHmemWithdrawAmount] = useState('')
  const [marketAssetId, setMarketAssetId] = useState('')
  const [marketHasAccess, setMarketHasAccess] = useState<boolean | null>(null)
  const [marketCreditAmount, setMarketCreditAmount] = useState('')

  // Send form
  const [sendTo, setSendTo] = useState('')
  const [sendAsset, setSendAsset] = useState<string>('NATIVE')
  const [sendAmount, setSendAmount] = useState('')
  const [sendGasEstimate, setSendGasEstimate] = useState<bigint | null>(null)

  // Swap form
  const [selectedPoolId, setSelectedPoolId] = useState('')
  const [swapZeroForOne, setSwapZeroForOne] = useState(true)
  const [swapAmountIn, setSwapAmountIn] = useState('')
  const [slippageBps, setSlippageBps] = useState<number>(50)

  // Liquidity & Staking / Governance forms
  const [lpAmountA, setLpAmountA] = useState('')
  const [lpAmountB, setLpAmountB] = useState('')
  const [lpRemoveAmount, setLpRemoveAmount] = useState('')
  const [validatorInput, setValidatorInput] = useState('')
  const [stakeAmountInput, setStakeAmountInput] = useState('')
  const [unstakeAmountInput, setUnstakeAmountInput] = useState('')
  const [delegateInput, setDelegateInput] = useState('')

  // Status & errors
  const [refreshing, setRefreshing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [banner, setBanner] = useState<{ readonly kind: 'ok' | 'err'; readonly text: string } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const activePqWallet = useMemo(
    () => wallets.find((w) => w.id === selectedWalletId) ?? wallets[0] ?? null,
    [wallets, selectedWalletId],
  )
  const activeAddress = externalAddress ?? activePqWallet?.address ?? null
  const activeSignerMode: 'pq' | 'external' | 'none' = externalAddress
    ? 'external'
    : activePqWallet
      ? 'pq'
      : 'none'

  const copyText = (key: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text)
    }
    setCopiedKey(key)
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800)
  }

  const refreshWallets = useCallback(async () => {
    setLoadingWallets(true)
    try {
      const list = await listPqWallets(ctx())
      setWallets(list)
      if (list.length > 0 && !selectedWalletId) {
        setSelectedWalletId(list[0]!.id)
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('Unable to load Post-Quantum wallets.'))
    } finally {
      setLoadingWallets(false)
    }
  }, [ctx, selectedWalletId, t])

  const refreshOnChain = useCallback(async () => {
    setRefreshing(true)
    setLoadError(null)
    const requestCtx = ctx()
    try {
      const [livePools, liveGas] = await Promise.all([
        fetchAmmPools(requestCtx).catch(() => []),
        ethGasPrice(requestCtx).catch(() => null),
      ])
      setPools(livePools)
      setGasPriceWei(liveGas)
      if (livePools.length > 0 && !selectedPoolId) {
        setSelectedPoolId(livePools[0]!.id)
      }

      if (activeAddress && isValidAddress(activeAddress)) {
        const [bal, tokens, txs, poai, si] = await Promise.all([
          ethGetBalance(activeAddress, requestCtx).catch(() => null),
          fetchAddressTokenBalances(activeAddress, requestCtx).catch(() => []),
          fetchAddressTransactions(activeAddress, 20, requestCtx).catch(() => []),
          fetchPoaiStakingSnapshot(activeAddress, stakingContract || null, requestCtx).catch(emptyPoaiSnapshot),
          fetchSiGovernanceSnapshot(activeAddress, siTokenContract || null, requestCtx).catch(emptySiSnapshot),
        ])
        setNativeBalanceWei(bal)
        setTokenBalances(tokens)
        setTransactions(txs)
        setPoaiSnapshot(poai)
        setSiSnapshot(si)

        if (hmemMarketAddress && isValidAddress(hmemMarketAddress)) {
          const [claimable, metering] = await Promise.all([
            readHmemClaimable(hmemMarketAddress, activeAddress, requestCtx).catch(() => null),
            fetchHmemMeteringAccounts(activeAddress, hmemMarketAddress, requestCtx).catch(() => []),
          ])
          setHmemClaimableWei(claimable)
          setHmemAccounts(metering)
        } else {
          const metering = await fetchHmemMeteringAccounts(activeAddress, null, requestCtx).catch(() => [])
          setHmemClaimableWei(null)
          setHmemAccounts(metering)
        }
      } else {
        setNativeBalanceWei(null)
        setTokenBalances([])
        setTransactions([])
        setPoaiSnapshot(emptyPoaiSnapshot())
        setSiSnapshot(emptySiSnapshot())
        setHmemClaimableWei(null)
        setHmemAccounts([])
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('Unable to refresh Hanzo L1 chain state.'))
    } finally {
      setRefreshing(false)
    }
  }, [activeAddress, ctx, hmemMarketAddress, selectedPoolId, siTokenContract, stakingContract, t])

  useEffect(() => {
    void refreshWallets()
  }, [refreshWallets])

  useEffect(() => {
    void refreshOnChain()
  }, [refreshOnChain])

  // Broadcast helper: prefers connected external wallet if explicitly connected, otherwise native EIP-2718 0x50 PQ wallet
  const signAndSend = useCallback(
    async (tx: UnsignedEvmTx) => {
      setSubmitting(true)
      setBanner(null)
      try {
        if (externalAddress && externalProvider) {
          const res = await sendTxViaExternalProvider(externalProvider, { ...tx, from: externalAddress })
          setBanner({ kind: 'ok', text: t('Broadcast via external wallet: {hash}', { hash: res.txHash }) })
          void refreshOnChain()
          return res
        }
        if (!activePqWallet) {
          throw new Error(t('Provision a Post-Quantum ML-DSA-65 wallet or connect an external wallet first.'))
        }
        const res = await signAndBroadcastPqTx(
          activePqWallet.id,
          { ...tx, from: activePqWallet.address, chainId: HANZO_CHAIN_ID, txType: EIP2718_PQ_TX_TYPE },
          ctx(),
        )
        setBanner({
          kind: 'ok',
          text: t('Signed with ML-DSA-65 (0x50) and broadcast: {hash}', { hash: res.txHash }),
        })
        void refreshOnChain()
        return res
      } catch (err) {
        setBanner({
          kind: 'err',
          text: err instanceof Error ? err.message : t('Transaction failed.'),
        })
        return null
      } finally {
        setSubmitting(false)
      }
    },
    [activePqWallet, ctx, externalAddress, externalProvider, refreshOnChain, t],
  )

  const handleConnectExternal = async () => {
    setBanner(null)
    const provider = detectExternalEvmProvider()
    if (!provider) {
      setBanner({
        kind: 'err',
        text: t('No injected EVM wallet detected in this browser. Use your native PQ ML-DSA-65 wallet instead.'),
      })
      return
    }
    try {
      const connected = await connectExternalWallet(provider, api())
      setExternalProvider(provider)
      setExternalAddress(connected.address)
      setBanner({
        kind: 'ok',
        text: t('Connected external wallet {addr} on chain {chain}.', {
          addr: formatAddressShort(connected.address),
          chain: String(connected.chainId),
        }),
      })
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : t('Failed to connect external wallet.'),
      })
    }
  }

  const handleCreatePqWallet = async () => {
    setCreatingWallet(true)
    setBanner(null)
    try {
      const created = await createPqWallet(
        {
          name: newWalletName.trim() || 'Hanzo PQ Wallet',
          scheme: newWalletScheme,
          chain: 'hanzo',
          custody: 'mpc',
          tier: 'hot',
        },
        ctx(),
      )
      setWallets((prev) => [created, ...prev])
      setSelectedWalletId(created.id)
      setNewWalletName('')
      setBanner({
        kind: 'ok',
        text: t('Provisioned Post-Quantum wallet {addr}.', { addr: formatAddressShort(created.address) }),
      })
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : t('Failed to create Post-Quantum wallet.'),
      })
    } finally {
      setCreatingWallet(false)
    }
  }

  // Send transaction builder + gas estimate
  const selectedSendToken = useMemo(
    () => (sendAsset === 'NATIVE' ? null : tokenBalances.find((tk) => tk.address === sendAsset) ?? null),
    [sendAsset, tokenBalances],
  )

  const buildSendTx = useCallback((): UnsignedEvmTx | null => {
    if (!isValidAddress(sendTo) || !sendAmount.trim()) return null
    try {
      if (!selectedSendToken) {
        const valueWei = parseUnits(sendAmount, HANZO_NATIVE_DECIMALS)
        if (valueWei <= 0n) return null
        return {
          from: activeAddress ?? undefined,
          to: normalizeAddress(sendTo),
          valueWei,
          data: '0x',
          chainId: HANZO_CHAIN_ID,
          txType: EIP2718_PQ_TX_TYPE,
        }
      }
      const amtWei = parseUnits(sendAmount, selectedSendToken.decimals)
      if (amtWei <= 0n) return null
      return {
        from: activeAddress ?? undefined,
        to: normalizeAddress(selectedSendToken.address),
        valueWei: 0n,
        data: encodeErc20Transfer(sendTo, amtWei),
        chainId: HANZO_CHAIN_ID,
        txType: EIP2718_PQ_TX_TYPE,
      }
    } catch {
      return null
    }
  }, [activeAddress, selectedSendToken, sendAmount, sendTo])

  const handleEstimateSendGas = async () => {
    const tx = buildSendTx()
    if (!tx) {
      setSendGasEstimate(null)
      return
    }
    const est = await ethEstimateGas(tx, ctx()).catch(() => null)
    setSendGasEstimate(est)
  }

  const handleSendSubmit = async () => {
    const tx = buildSendTx()
    if (!tx) {
      setBanner({ kind: 'err', text: t('Enter a valid recipient address and positive amount.') })
      return
    }
    const res = await signAndSend(tx)
    if (res) {
      setSendAmount('')
      setSendGasEstimate(null)
    }
  }

  // Swap quote from live AMM reserves
  const activePool = useMemo(
    () => pools.find((p) => p.id === selectedPoolId) ?? pools[0] ?? null,
    [pools, selectedPoolId],
  )
  const swapTokenIn = activePool ? (swapZeroForOne ? activePool.token0 : activePool.token1) : null
  const swapTokenOut = activePool ? (swapZeroForOne ? activePool.token1 : activePool.token0) : null
  const swapReserveIn = activePool ? (swapZeroForOne ? activePool.reserve0Wei : activePool.reserve1Wei) : 0n
  const swapReserveOut = activePool ? (swapZeroForOne ? activePool.reserve1Wei : activePool.reserve0Wei) : 0n

  const swapQuote = useMemo(() => {
    if (!activePool || !swapTokenIn || !swapAmountIn.trim()) return null
    try {
      const amountInWei = parseUnits(swapAmountIn, swapTokenIn.decimals)
      if (amountInWei <= 0n) return null
      return quoteConstantProductSwap({
        amountInWei,
        reserveInWei: swapReserveIn,
        reserveOutWei: swapReserveOut,
        feeBps: activePool.feeBps,
        slippageBps,
      })
    } catch {
      return null
    }
  }, [activePool, slippageBps, swapAmountIn, swapReserveIn, swapReserveOut, swapTokenIn])

  const handleSwapSubmit = async () => {
    if (!activePool || !swapTokenIn || !swapTokenOut || !swapQuote || !activeAddress) {
      setBanner({ kind: 'err', text: t('Select a live pool, enter an amount, and ensure a wallet is active.') })
      return
    }
    const routerTarget = activePool.routerAddress ?? activePool.id
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200)
    const data = encodeSwapExactTokensForTokens({
      amountInWei: swapQuote.amountInWei,
      amountOutMinWei: swapQuote.minAmountOutWei,
      path: [swapTokenIn.address, swapTokenOut.address],
      to: activeAddress,
      deadline,
    })
    const res = await signAndSend({
      to: routerTarget,
      valueWei: 0n,
      data,
    })
    if (res) setSwapAmountIn('')
  }

  const handleAddLiquidity = async () => {
    if (!activePool || !activeAddress || !lpAmountA.trim() || !lpAmountB.trim()) {
      setBanner({ kind: 'err', text: t('Enter amounts for both pool tokens to add liquidity.') })
      return
    }
    try {
      const amountADesiredWei = parseUnits(lpAmountA, activePool.token0.decimals)
      const amountBDesiredWei = parseUnits(lpAmountB, activePool.token1.decimals)
      const amountAMinWei = (amountADesiredWei * BigInt(10_000 - slippageBps)) / 10_000n
      const amountBMinWei = (amountBDesiredWei * BigInt(10_000 - slippageBps)) / 10_000n
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200)
      const data = encodeAddLiquidity({
        tokenA: activePool.token0.address,
        tokenB: activePool.token1.address,
        amountADesiredWei,
        amountBDesiredWei,
        amountAMinWei,
        amountBMinWei,
        to: activeAddress,
        deadline,
      })
      const res = await signAndSend({ to: activePool.routerAddress ?? activePool.id, valueWei: 0n, data })
      if (res) {
        setLpAmountA('')
        setLpAmountB('')
      }
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : t('Invalid liquidity amounts.') })
    }
  }

  const handleRemoveLiquidity = async () => {
    if (!activePool || !activeAddress || !lpRemoveAmount.trim()) {
      setBanner({ kind: 'err', text: t('Enter an LP token amount to remove liquidity.') })
      return
    }
    try {
      const liquidityWei = parseUnits(lpRemoveAmount, 18)
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200)
      const data = encodeRemoveLiquidity({
        tokenA: activePool.token0.address,
        tokenB: activePool.token1.address,
        liquidityWei,
        amountAMinWei: 0n,
        amountBMinWei: 0n,
        to: activeAddress,
        deadline,
      })
      const res = await signAndSend({ to: activePool.routerAddress ?? activePool.id, valueWei: 0n, data })
      if (res) setLpRemoveAmount('')
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : t('Invalid LP token amount.') })
    }
  }

  const handlePoaiStake = async () => {
    const contract = poaiSnapshot.contractAddress ?? stakingContract
    if (!isValidAddress(contract) || !isValidAddress(validatorInput) || !stakeAmountInput.trim()) {
      setBanner({ kind: 'err', text: t('Enter a valid staking contract, validator address, and $AI amount.') })
      return
    }
    try {
      const valueWei = parseUnits(stakeAmountInput, HANZO_NATIVE_DECIMALS)
      const res = await signAndSend({
        to: contract,
        valueWei,
        data: encodePoaiStake(validatorInput),
      })
      if (res) setStakeAmountInput('')
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : t('Invalid stake amount.') })
    }
  }

  const handlePoaiUnstake = async () => {
    const contract = poaiSnapshot.contractAddress ?? stakingContract
    if (!isValidAddress(contract) || !unstakeAmountInput.trim()) {
      setBanner({ kind: 'err', text: t('Enter a valid staking contract and unstake amount.') })
      return
    }
    try {
      const amountWei = parseUnits(unstakeAmountInput, HANZO_NATIVE_DECIMALS)
      const res = await signAndSend({
        to: contract,
        valueWei: 0n,
        data: encodePoaiUnstake(amountWei),
      })
      if (res) setUnstakeAmountInput('')
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : t('Invalid unstake amount.') })
    }
  }

  const handlePoaiClaim = async () => {
    const contract = poaiSnapshot.contractAddress ?? stakingContract
    if (!isValidAddress(contract)) {
      setBanner({ kind: 'err', text: t('Configure the PoAI staking contract address first.') })
      return
    }
    await signAndSend({
      to: contract,
      valueWei: 0n,
      data: encodePoaiClaimRewards(),
    })
  }

  const handleSiDelegate = async (target: string) => {
    const contract = siSnapshot.tokenAddress ?? siTokenContract
    if (!isValidAddress(contract) || !isValidAddress(target)) {
      setBanner({ kind: 'err', text: t('Enter a valid $SI governance token contract and delegate address.') })
      return
    }
    await signAndSend({
      to: contract,
      valueWei: 0n,
      data: encodeSiDelegate(target),
    })
  }

  const handleLookupMetering = async () => {
    if (!isValidAddress(hmemMarketAddress) || !activeAddress || !hmemLookupBankId.trim()) {
      setBanner({ kind: 'err', text: t('Enter a valid HmemMarket contract address and bank ID.') })
      return
    }
    try {
      const bal = await readHmemMeteringBalance(hmemMarketAddress, hmemLookupBankId, activeAddress, ctx())
      setHmemLookupBalanceWei(bal)
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : t('Failed to read metering balance.') })
    }
  }

  const handleHmemWithdrawRoyalties = async () => {
    if (!isValidAddress(hmemMarketAddress)) {
      setBanner({ kind: 'err', text: t('Enter a valid HmemMarket contract address.') })
      return
    }
    await signAndSend(buildHmemWithdrawTx(hmemMarketAddress, activeAddress ?? undefined))
  }

  const handleHmemDepositCredit = async () => {
    if (!isValidAddress(hmemMarketAddress) || !hmemLookupBankId.trim() || !hmemDepositAmount.trim()) {
      setBanner({ kind: 'err', text: t('Enter HmemMarket contract, bank ID, and $AI deposit amount.') })
      return
    }
    try {
      const valueWei = parseUnits(hmemDepositAmount, HANZO_NATIVE_DECIMALS)
      const res = await signAndSend(
        buildHmemDepositMeteringCreditTx(hmemMarketAddress, hmemLookupBankId, valueWei, activeAddress ?? undefined),
      )
      if (res) setHmemDepositAmount('')
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : t('Invalid deposit input.') })
    }
  }

  const handleHmemWithdrawUnused = async () => {
    if (!isValidAddress(hmemMarketAddress) || !hmemLookupBankId.trim() || !hmemWithdrawAmount.trim()) {
      setBanner({ kind: 'err', text: t('Enter HmemMarket contract, bank ID, and withdraw amount.') })
      return
    }
    try {
      const amountWei = parseUnits(hmemWithdrawAmount, HANZO_NATIVE_DECIMALS)
      const res = await signAndSend(
        buildHmemWithdrawUnusedCreditTx(hmemMarketAddress, hmemLookupBankId, amountWei, activeAddress ?? undefined),
      )
      if (res) setHmemWithdrawAmount('')
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : t('Invalid withdraw input.') })
    }
  }

  const handleCheckMarketAccess = async () => {
    if (!isValidAddress(hmemMarketAddress) || !activeAddress || !/^\d+$/.test(marketAssetId.trim())) {
      setBanner({ kind: 'err', text: t('Enter a valid Market.sol contract address and numeric asset ID.') })
      return
    }
    try {
      const ok = await readMarketHasAccess(hmemMarketAddress, BigInt(marketAssetId.trim()), activeAddress, ctx())
      setMarketHasAccess(ok)
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : t('Failed to read hasAccess.') })
    }
  }

  const handleMarketDepositCredit = async () => {
    if (!isValidAddress(hmemMarketAddress) || !/^\d+$/.test(marketAssetId.trim()) || !marketCreditAmount.trim()) {
      setBanner({ kind: 'err', text: t('Enter Market.sol contract, numeric asset ID, and $AI credit amount.') })
      return
    }
    try {
      const valueWei = parseUnits(marketCreditAmount, HANZO_NATIVE_DECIMALS)
      const res = await signAndSend(
        buildMarketDepositCreditTx(hmemMarketAddress, BigInt(marketAssetId.trim()), valueWei, activeAddress ?? undefined),
      )
      if (res) setMarketCreditAmount('')
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : t('Invalid credit deposit.') })
    }
  }

  // Also resolve $SI from indexed tokens if not already reported by /governance
  const resolvedSiBalanceWei = useMemo(() => {
    if (siSnapshot.balanceWei > 0n) return siSnapshot.balanceWei
    const fromTokens = tokenBalances.find((tk) => tk.symbol.toUpperCase() === HANZO_GOVERNANCE_SYMBOL)
    return fromTokens?.balanceWei ?? 0n
  }, [siSnapshot.balanceWei, tokenBalances])

  const TABS: readonly { readonly id: DefiStudioTab; readonly label: string }[] = [
    { id: 'portfolio', label: t('Portfolio & PQ Wallet') },
    { id: 'swap', label: t('Swap') },
    { id: 'pools', label: t('Pools & Staking') },
    { id: 'hmem', label: t('.hmem Royalties & Escrow') },
  ]

  return (
    <YStack data-slot="defi-studio" flex={1} minW={0} minH={0} bg="$background" overflow="hidden">
      {/* Single unified header bar (zero double headers) */}
      <XStack
        data-slot="defi-header"
        items="center"
        justify="space-between"
        gap="$3"
        px="$5"
        py="$3"
        borderBottomWidth={1}
        borderColor="$edge"
        bg="$panel"
        flexWrap="wrap"
      >
        <XStack items="center" gap="$2.5" flexWrap="wrap">
          <Wallet size={18} color="var(--foreground)" aria-hidden />
          <Text fontSize="$4" fontWeight="600" color="$ink">
            {t('Wallet & DeFi')}
          </Text>
          <Box px="$2" py="$0.5" rounded="$2" bg="$raised" borderWidth={1} borderColor="$edge">
            <Text fontSize="$1" color="$soft" fontVariant={['tabular-nums']}>
              {`Hanzo L1 · ${HANZO_CHAIN_ID}`}
            </Text>
          </Box>
          {activePqWallet?.pqProtected && !externalAddress ? (
            <XStack items="center" gap="$1" px="$2" py="$0.5" rounded="$2" bg="$raised" borderWidth={1} borderColor="$edge">
              <ShieldCheck size={12} color="var(--foreground)" aria-hidden />
              <Text fontSize="$1" fontWeight="600" color="$ink">
                {PQ_SCHEME_LABEL}
              </Text>
            </XStack>
          ) : null}
        </XStack>

        <XStack items="center" gap="$2" flexWrap="wrap">
          <Button
            size="sm"
            variant="ghost"
            disabled={refreshing}
            data-slot="defi-refresh"
            onClick={() => void refreshOnChain()}
          >
            <RefreshCw size={13} aria-hidden />
            {refreshing ? t('Refreshing…') : t('Refresh')}
          </Button>
          {externalAddress ? (
            <Button
              size="sm"
              variant="outline"
              data-slot="defi-disconnect-external"
              onClick={() => {
                setExternalAddress(null)
                setExternalProvider(null)
              }}
            >
              {t('Disconnect {addr}', { addr: formatAddressShort(externalAddress) })}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              data-slot="defi-connect-external"
              onClick={() => void handleConnectExternal()}
            >
              {t('Connect external wallet')}
            </Button>
          )}
        </XStack>
      </XStack>

      {/* Inline tab bar */}
      <XStack
        data-slot="defi-tabs"
        role="tablist"
        items="center"
        gap="$1.5"
        px="$5"
        py="$2.5"
        borderBottomWidth={1}
        borderColor="$edge"
        bg="$background"
        flexWrap="wrap"
      >
        {TABS.map((item) => {
          const active = tab === item.id
          return (
            <Button
              key={item.id}
              role="tab"
              aria-selected={active}
              size="sm"
              variant={active ? 'outline' : 'ghost'}
              data-slot={`defi-tab-${item.id}`}
              onClick={() => selectTab(item.id)}
            >
              {item.label}
            </Button>
          )
        })}
      </XStack>

      {/* Scrollable workspace body */}
      <YStack flex={1} minH={0} overflowY="auto" overflowX="hidden">
        <YStack width="100%" maxW={1040} mx="auto" px="$5" py="$5" gap="$5">
          {banner ? (
            <XStack
              role={banner.kind === 'err' ? 'alert' : 'status'}
              data-slot="defi-banner"
              items="center"
              justify="space-between"
              gap="$3"
              p="$3"
              rounded="$3"
              bg="$panel"
              borderWidth={1}
              borderColor={banner.kind === 'err' ? '$bad' : '$edge'}
            >
              <Text fontSize="$2" color={banner.kind === 'err' ? '$bad' : '$ink'} flex={1}>
                {banner.text}
              </Text>
              <Button size="xs" variant="ghost" onClick={() => setBanner(null)}>
                {t('Dismiss')}
              </Button>
            </XStack>
          ) : null}

          {loadError ? (
            <XStack
              role="alert"
              data-slot="defi-load-error"
              items="center"
              justify="space-between"
              gap="$3"
              p="$3"
              rounded="$3"
              bg="$panel"
              borderWidth={1}
              borderColor="$bad"
            >
              <Text fontSize="$2" color="$bad" flex={1}>
                {loadError}
              </Text>
              <Button size="xs" variant="outline" onClick={() => void refreshOnChain()}>
                {t('Retry')}
              </Button>
            </XStack>
          ) : null}

          {/* ── TAB 1: PORTFOLIO & PQ WALLET ── */}
          {tab === 'portfolio' ? (
            <YStack gap="$5" data-slot="defi-panel-portfolio">
              {/* Active Post-Quantum ML-DSA-65 Wallet Card */}
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3">
                <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
                  <YStack gap="$1">
                    <XStack items="center" gap="$2" flexWrap="wrap">
                      <ShieldCheck size={16} color="var(--foreground)" aria-hidden />
                      <Text fontSize="$3" fontWeight="600" color="$ink">
                        {externalAddress
                          ? t('Connected External Wallet')
                          : activePqWallet
                            ? activePqWallet.name
                            : t('Post-Quantum Wallet (ML-DSA-65)')}
                      </Text>
                      <Box px="$2" py="$0.5" rounded="$2" bg="$raised" borderWidth={1} borderColor="$edge">
                        <Text fontSize="$1" fontWeight="600" color="$ink">
                          {externalAddress ? t('External EIP-1193') : `${PQ_SCHEME_LABEL} · 0x50`}
                        </Text>
                      </Box>
                    </XStack>
                    <Text fontSize="$2" color="$soft">
                      {t('Native Hanzo L1 (chainID 36963) signing via FIPS 204 ML-DSA-65 and EIP-2718 0x50 envelopes.')}
                    </Text>
                  </YStack>

                  {activeAddress ? (
                    <XStack items="center" gap="$2" flexWrap="wrap">
                      <Button
                        size="sm"
                        variant="outline"
                        data-slot="defi-copy-address"
                        onClick={() => copyText('address', activeAddress)}
                      >
                        {copiedKey === 'address' ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
                        {copiedKey === 'address' ? t('Copied') : formatAddressShort(activeAddress, 8, 6)}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setShowQr((v) => !v)}>
                        <QrCode size={13} aria-hidden />
                        {showQr ? t('Hide QR') : t('Receive QR')}
                      </Button>
                      {activePqWallet?.pqPublicKey && !externalAddress ? (
                        <Button size="sm" variant="ghost" onClick={() => setShowPublicKey((v) => !v)}>
                          <KeyRound size={13} aria-hidden />
                          {showPublicKey ? t('Hide key') : t('Public key')}
                        </Button>
                      ) : null}
                    </XStack>
                  ) : null}
                </XStack>

                {wallets.length > 1 && !externalAddress ? (
                  <XStack items="center" gap="$2" flexWrap="wrap">
                    <Text fontSize="$1" color="$soft">
                      {t('Active PQ wallet:')}
                    </Text>
                    {wallets.map((w) => (
                      <Button
                        key={w.id}
                        size="xs"
                        variant={w.id === activePqWallet?.id ? 'outline' : 'ghost'}
                        onClick={() => setSelectedWalletId(w.id)}
                      >
                        {`${w.name} (${formatAddressShort(w.address)})`}
                      </Button>
                    ))}
                  </XStack>
                ) : null}

                {showQr && activeAddress ? (
                  <XStack items="center" gap="$4" pt="$2" flexWrap="wrap">
                    <AddressQrSvg address={activeAddress} />
                    <YStack gap="$1.5" flex={1} minW={200}>
                      <Text fontSize="$2" fontWeight="500" color="$ink">
                        {t('Receive $AI, $SI, or Hanzo L1 tokens')}
                      </Text>
                      <Text fontSize="$1" color="$soft" selectable>
                        {activeAddress}
                      </Text>
                    </YStack>
                  </XStack>
                ) : null}

                {showPublicKey && activePqWallet?.pqPublicKey ? (
                  <YStack p="$3" rounded="$3" bg="$background" borderWidth={1} borderColor="$edge" gap="$2">
                    <XStack items="center" justify="space-between" gap="$2">
                      <Text fontSize="$1" fontWeight="600" color="$ink">
                        {t('FIPS 204 ML-DSA-65 Public Key')}
                      </Text>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => copyText('pubkey', activePqWallet.pqPublicKey)}
                      >
                        {copiedKey === 'pubkey' ? t('Copied') : t('Export / Copy')}
                      </Button>
                    </XStack>
                    <Text fontSize="$1" color="$soft" selectable numberOfLines={4}>
                      {activePqWallet.pqPublicKey}
                    </Text>
                  </YStack>
                ) : null}

                {!activePqWallet && !loadingWallets ? (
                  <YStack pt="$2" gap="$2.5" borderTopWidth={1} borderColor="$edge">
                    <Text fontSize="$2" color="$soft">
                      {t('No Post-Quantum ML-DSA-65 wallet provisioned yet for this organization.')}
                    </Text>
                    <XStack items="center" gap="$2" flexWrap="wrap">
                      <Input
                        width={220}
                        size="sm"
                        aria-label={t('Wallet name')}
                        placeholder={t('Treasury PQ Wallet')}
                        value={newWalletName}
                        onChangeText={setNewWalletName}
                      />
                      <Button
                        size="sm"
                        variant={newWalletScheme === 'pulsar' ? 'outline' : 'ghost'}
                        onClick={() => setNewWalletScheme('pulsar')}
                      >
                        {t('Pure PQ ML-DSA-65')}
                      </Button>
                      <Button
                        size="sm"
                        variant={newWalletScheme === 'hybrid' ? 'outline' : 'ghost'}
                        onClick={() => setNewWalletScheme('hybrid')}
                      >
                        {t('Hybrid EVM + ML-DSA-65')}
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={creatingWallet}
                        data-slot="defi-create-pq-wallet"
                        onClick={() => void handleCreatePqWallet()}
                      >
                        <Plus size={13} aria-hidden />
                        {creatingWallet ? t('Creating…') : t('Create PQ Wallet')}
                      </Button>
                    </XStack>
                  </YStack>
                ) : null}
              </YStack>

              {/* Live $AI (Settlement/PoAI) + $SI (Governance) Summary Row */}
              <XStack gap="$4" flexWrap="wrap">
                <YStack flex={1} minW={240} p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$1.5">
                  <XStack items="center" justify="space-between">
                    <Text fontSize="$2" color="$soft">
                      {t('Native settlement & PoAI balance')}
                    </Text>
                    <Coins size={15} color="var(--muted-foreground)" aria-hidden />
                  </XStack>
                  <Text fontSize="$6" fontWeight="600" color="$ink" fontVariant={['tabular-nums']} data-slot="defi-ai-balance">
                    {nativeBalanceWei !== null
                      ? `${formatUnits(nativeBalanceWei, HANZO_NATIVE_DECIMALS)} $${HANZO_NATIVE_SYMBOL}`
                      : activeAddress
                        ? '—'
                        : `0 $${HANZO_NATIVE_SYMBOL}`}
                  </Text>
                  <Text fontSize="$1" color="$soft" fontVariant={['tabular-nums']}>
                    {gasPriceWei !== null
                      ? t('Live gas price: {gwei} Gwei', { gwei: formatUnits(gasPriceWei, 9, 3) })
                      : t('RPC: /v1/chain/hanzo/rpc')}
                  </Text>
                </YStack>

                <YStack flex={1} minW={240} p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$1.5">
                  <XStack items="center" justify="space-between">
                    <Text fontSize="$2" color="$soft">
                      {t('On-chain governance token ($SI)')}
                    </Text>
                    <Vote size={15} color="var(--muted-foreground)" aria-hidden />
                  </XStack>
                  <Text fontSize="$6" fontWeight="600" color="$ink" fontVariant={['tabular-nums']} data-slot="defi-si-balance">
                    {`${formatUnits(resolvedSiBalanceWei, HANZO_GOVERNANCE_DECIMALS)} $${HANZO_GOVERNANCE_SYMBOL}`}
                  </Text>
                  <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                    <Text fontSize="$1" color="$soft" fontVariant={['tabular-nums']}>
                      {t('veSI: {ve} · xSI: {xsi} · Votes: {votes}', {
                        ve: formatUnits(siSnapshot.veSiBalanceWei, HANZO_GOVERNANCE_DECIMALS, 4),
                        xsi: formatUnits(siSnapshot.xSiBalanceWei, HANZO_GOVERNANCE_DECIMALS, 4),
                        votes: formatUnits(siSnapshot.votingPowerWei, HANZO_GOVERNANCE_DECIMALS, 4),
                      })}
                    </Text>
                    <Button size="xs" variant="ghost" onClick={() => selectTab('pools')}>
                      {t('Governance')}
                      <ArrowUpRight size={12} aria-hidden />
                    </Button>
                  </XStack>
                </YStack>
              </XStack>

              {/* Live Indexed ERC-20 Token Balances */}
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3">
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {t('Indexed token balances')}
                </Text>
                {tokenBalances.length === 0 ? (
                  <Text fontSize="$2" color="$soft">
                    {activeAddress
                      ? t('No ERC-20 token balances indexed for this address on Hanzo L1 yet.')
                      : t('Activate a PQ wallet or connect an external wallet to load live token balances.')}
                  </Text>
                ) : (
                  <YStack gap="$2">
                    {tokenBalances.map((tk) => (
                      <XStack
                        key={`${tk.address}-${tk.symbol}`}
                        items="center"
                        justify="space-between"
                        py="$2"
                        borderTopWidth={1}
                        borderColor="$edge"
                      >
                        <YStack gap="$0.5">
                          <Text fontSize="$2" fontWeight="600" color="$ink">
                            {`${tk.symbol} · ${tk.name}`}
                          </Text>
                          <Text fontSize="$1" color="$soft">
                            {formatAddressShort(tk.address, 8, 6)}
                          </Text>
                        </YStack>
                        <Text fontSize="$3" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                          {`${formatUnits(tk.balanceWei, tk.decimals)} ${tk.symbol}`}
                        </Text>
                      </XStack>
                    ))}
                  </YStack>
                )}
              </YStack>

              {/* Send $AI / Token Form */}
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3" data-slot="defi-send-form">
                <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
                  <XStack items="center" gap="$2">
                    <Send size={15} color="var(--foreground)" aria-hidden />
                    <Text fontSize="$3" fontWeight="600" color="$ink">
                      {t('Send $AI or token')}
                    </Text>
                  </XStack>
                  <Text fontSize="$1" color="$soft">
                    {activeSignerMode === 'pq'
                      ? t('Signs via EIP-2718 0x50 (ML-DSA-65)')
                      : activeSignerMode === 'external'
                        ? t('Signs via connected external wallet')
                        : t('No active signer')}
                  </Text>
                </XStack>

                <XStack gap="$2" flexWrap="wrap">
                  <Button
                    size="xs"
                    variant={sendAsset === 'NATIVE' ? 'outline' : 'ghost'}
                    onClick={() => setSendAsset('NATIVE')}
                  >
                    {`$${HANZO_NATIVE_SYMBOL} (Native)`}
                  </Button>
                  {tokenBalances.map((tk) => (
                    <Button
                      key={tk.address}
                      size="xs"
                      variant={sendAsset === tk.address ? 'outline' : 'ghost'}
                      onClick={() => setSendAsset(tk.address)}
                    >
                      {tk.symbol}
                    </Button>
                  ))}
                </XStack>

                <XStack gap="$3" flexWrap="wrap">
                  <YStack flex={2} minW={240} gap="$1">
                    <Text fontSize="$1" color="$soft">
                      {t('Recipient address (0x…)')}
                    </Text>
                    <Input
                      size="sm"
                      aria-label={t('Recipient address')}
                      placeholder="0x0000000000000000000000000000000000000000"
                      value={sendTo}
                      onChangeText={setSendTo}
                    />
                  </YStack>
                  <YStack flex={1} minW={160} gap="$1">
                    <Text fontSize="$1" color="$soft">
                      {t('Amount ({symbol})', { symbol: selectedSendToken?.symbol ?? `$${HANZO_NATIVE_SYMBOL}` })}
                    </Text>
                    <Input
                      size="sm"
                      aria-label={t('Send amount')}
                      placeholder="0.0"
                      value={sendAmount}
                      onChangeText={setSendAmount}
                    />
                  </YStack>
                </XStack>

                <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
                  <Text fontSize="$1" color="$soft" fontVariant={['tabular-nums']}>
                    {sendGasEstimate !== null && gasPriceWei !== null
                      ? t('Estimated fee: {fee} $AI ({gas} gas)', {
                          fee: formatUnits(sendGasEstimate * gasPriceWei, HANZO_NATIVE_DECIMALS, 8),
                          gas: sendGasEstimate.toString(),
                        })
                      : t('Click Estimate gas for a live RPC quote before signing.')}
                  </Text>
                  <XStack gap="$2">
                    <Button size="sm" variant="outline" onClick={() => void handleEstimateSendGas()}>
                      {t('Estimate gas')}
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={submitting || activeSignerMode === 'none'}
                      data-slot="defi-send-submit"
                      onClick={() => void handleSendSubmit()}
                    >
                      {submitting ? t('Signing…') : t('Sign & send')}
                    </Button>
                  </XStack>
                </XStack>
              </YStack>

              {/* Live Recent Transactions */}
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3">
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {t('Recent transactions')}
                </Text>
                {transactions.length === 0 ? (
                  <Text fontSize="$2" color="$soft">
                    {t('No recent transactions returned by /v1/indexer/hanzo for this address.')}
                  </Text>
                ) : (
                  <YStack gap="$2">
                    {transactions.map((tx) => (
                      <XStack
                        key={tx.hash}
                        items="center"
                        justify="space-between"
                        gap="$3"
                        py="$2"
                        borderTopWidth={1}
                        borderColor="$edge"
                        flexWrap="wrap"
                      >
                        <YStack gap="$0.5">
                          <Text fontSize="$2" fontWeight="500" color="$ink">
                            {`${tx.method || t('Transfer')} · ${formatAddressShort(tx.hash, 10, 8)}`}
                          </Text>
                          <Text fontSize="$1" color="$soft">
                            {tx.to ? `${t('To')} ${formatAddressShort(tx.to)}` : t('Contract deployment')}
                            {tx.txType ? ` · type ${tx.txType}` : ''}
                          </Text>
                        </YStack>
                        <YStack items="flex-end" gap="$0.5">
                          <Text fontSize="$2" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                            {`${formatUnits(tx.valueWei, HANZO_NATIVE_DECIMALS)} $${HANZO_NATIVE_SYMBOL}`}
                          </Text>
                          <Text fontSize="$1" color={tx.status === 'failed' ? '$bad' : '$soft'}>
                            {tx.status}
                          </Text>
                        </YStack>
                      </XStack>
                    ))}
                  </YStack>
                )}
              </YStack>
            </YStack>
          ) : null}

          {/* ── TAB 2: LIVE AMM SWAP ── */}
          {tab === 'swap' ? (
            <YStack gap="$4" data-slot="defi-panel-swap">
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$4">
                <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                  <XStack items="center" gap="$2">
                    <ArrowDownUp size={16} color="var(--foreground)" aria-hidden />
                    <Text fontSize="$3" fontWeight="600" color="$ink">
                      {t('Hanzo AMM Swap')}
                    </Text>
                  </XStack>
                  <Text fontSize="$1" color="$soft">
                    {t('Live reserves from /v1/graph/hanzo/amm/graphql')}
                  </Text>
                </XStack>

                {pools.length === 0 ? (
                  <YStack py="$4" gap="$2">
                    <Text fontSize="$2" fontWeight="500" color="$ink">
                      {t('No live AMM pools available')}
                    </Text>
                    <Text fontSize="$2" color="$soft">
                      {t('The Hanzo AMM GraphQL subgraph returned zero active liquidity pools on chain 36963. Pools appear here automatically once deployed and indexed.')}
                    </Text>
                  </YStack>
                ) : (
                  <>
                    <XStack gap="$2" flexWrap="wrap">
                      {pools.map((p) => (
                        <Button
                          key={p.id}
                          size="xs"
                          variant={p.id === activePool?.id ? 'outline' : 'ghost'}
                          onClick={() => setSelectedPoolId(p.id)}
                        >
                          {`${p.token0.symbol} / ${p.token1.symbol}`}
                        </Button>
                      ))}
                    </XStack>

                    {activePool && swapTokenIn && swapTokenOut ? (
                      <YStack gap="$3">
                        <YStack p="$3" rounded="$3" bg="$background" borderWidth={1} borderColor="$edge" gap="$2">
                          <XStack items="center" justify="space-between">
                            <Text fontSize="$1" color="$soft">
                              {t('Pay ({symbol})', { symbol: swapTokenIn.symbol })}
                            </Text>
                            <Text fontSize="$1" color="$soft" fontVariant={['tabular-nums']}>
                              {t('Pool reserve: {amt} {sym}', {
                                amt: formatUnits(swapReserveIn, swapTokenIn.decimals, 4),
                                sym: swapTokenIn.symbol,
                              })}
                            </Text>
                          </XStack>
                          <Input
                            aria-label={t('Swap input amount')}
                            placeholder="0.0"
                            value={swapAmountIn}
                            onChangeText={setSwapAmountIn}
                          />
                        </YStack>

                        <XStack justify="center">
                          <Button size="xs" variant="outline" onClick={() => setSwapZeroForOne((v) => !v)}>
                            <ArrowDownUp size={13} aria-hidden />
                            {t('Flip direction')}
                          </Button>
                        </XStack>

                        <YStack p="$3" rounded="$3" bg="$background" borderWidth={1} borderColor="$edge" gap="$1.5">
                          <XStack items="center" justify="space-between">
                            <Text fontSize="$1" color="$soft">
                              {t('Receive ({symbol})', { symbol: swapTokenOut.symbol })}
                            </Text>
                            <Text fontSize="$1" color="$soft" fontVariant={['tabular-nums']}>
                              {t('Pool reserve: {amt} {sym}', {
                                amt: formatUnits(swapReserveOut, swapTokenOut.decimals, 4),
                                sym: swapTokenOut.symbol,
                              })}
                            </Text>
                          </XStack>
                          <Text fontSize="$5" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                            {swapQuote
                              ? `${formatUnits(swapQuote.amountOutWei, swapTokenOut.decimals, 6)} ${swapTokenOut.symbol}`
                              : `0 ${swapTokenOut.symbol}`}
                          </Text>
                        </YStack>

                        {/* Slippage selector */}
                        <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                          <Text fontSize="$2" color="$soft">
                            {t('Slippage tolerance')}
                          </Text>
                          <XStack gap="$1.5">
                            {SLIPPAGE_OPTIONS_BPS.map((bps) => (
                              <Button
                                key={bps}
                                size="xs"
                                variant={slippageBps === bps ? 'outline' : 'ghost'}
                                onClick={() => setSlippageBps(bps)}
                              >
                                {`${(bps / 100).toFixed(1)}%`}
                              </Button>
                            ))}
                          </XStack>
                        </XStack>

                        {swapQuote ? (
                          <YStack p="$3" rounded="$3" bg="$background" borderWidth={1} borderColor="$edge" gap="$1.5">
                            <XStack items="center" justify="space-between">
                              <Text fontSize="$1" color="$soft">
                                {t('Minimum received')}
                              </Text>
                              <Text fontSize="$1" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                                {`${formatUnits(swapQuote.minAmountOutWei, swapTokenOut.decimals, 6)} ${swapTokenOut.symbol}`}
                              </Text>
                            </XStack>
                            <XStack items="center" justify="space-between">
                              <Text fontSize="$1" color="$soft">
                                {t('Pool fee / Price impact')}
                              </Text>
                              <Text
                                fontSize="$1"
                                fontWeight="600"
                                color={swapQuote.highPriceImpact ? '$bad' : '$ink'}
                                fontVariant={['tabular-nums']}
                              >
                                {`${(swapQuote.feeBps / 100).toFixed(2)}% / ${(swapQuote.priceImpactBps / 100).toFixed(2)}%`}
                              </Text>
                            </XStack>
                            {swapQuote.highPriceImpact ? (
                              <XStack items="center" gap="$1.5" pt="$1">
                                <AlertTriangle size={13} color="var(--destructive, var(--foreground))" aria-hidden />
                                <Text fontSize="$1" color="$bad">
                                  {t('High price impact (>3%). Consider reducing order size.')}
                                </Text>
                              </XStack>
                            ) : null}
                          </YStack>
                        ) : null}

                        <Button
                          variant="primary"
                          disabled={submitting || !swapQuote || swapQuote.amountOutWei <= 0n || activeSignerMode === 'none'}
                          data-slot="defi-swap-submit"
                          onClick={() => void handleSwapSubmit()}
                        >
                          {submitting ? t('Broadcasting swap…') : t('Sign & swap on Hanzo L1')}
                        </Button>
                      </YStack>
                    ) : null}
                  </>
                )}
              </YStack>
            </YStack>
          ) : null}

          {/* ── TAB 3: POOLS, PoAI STAKING & $SI GOVERNANCE ── */}
          {tab === 'pools' ? (
            <YStack gap="$5" data-slot="defi-panel-pools">
              {/* Live AMM Liquidity Pools */}
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3">
                <XStack items="center" gap="$2">
                  <Layers size={16} color="var(--foreground)" aria-hidden />
                  <Text fontSize="$3" fontWeight="600" color="$ink">
                    {t('AMM liquidity pools')}
                  </Text>
                </XStack>
                {pools.length === 0 ? (
                  <Text fontSize="$2" color="$soft">
                    {t('No live AMM pools indexed at /v1/graph/hanzo/amm/graphql yet.')}
                  </Text>
                ) : (
                  <YStack gap="$3">
                    {pools.map((p) => (
                      <XStack
                        key={p.id}
                        items="center"
                        justify="space-between"
                        gap="$3"
                        py="$2.5"
                        borderTopWidth={1}
                        borderColor="$edge"
                        flexWrap="wrap"
                      >
                        <YStack gap="$0.5">
                          <Text fontSize="$2" fontWeight="600" color="$ink">
                            {`${p.token0.symbol} / ${p.token1.symbol} (${(p.feeBps / 100).toFixed(2)}% fee)`}
                          </Text>
                          <Text fontSize="$1" color="$soft" fontVariant={['tabular-nums']}>
                            {`${formatUnits(p.reserve0Wei, p.token0.decimals, 4)} ${p.token0.symbol} · ${formatUnits(p.reserve1Wei, p.token1.decimals, 4)} ${p.token1.symbol}`}
                          </Text>
                        </YStack>
                        <Button
                          size="xs"
                          variant={p.id === activePool?.id ? 'outline' : 'ghost'}
                          onClick={() => setSelectedPoolId(p.id)}
                        >
                          {t('Manage LP')}
                        </Button>
                      </XStack>
                    ))}

                    {activePool ? (
                      <YStack p="$3" rounded="$3" bg="$background" borderWidth={1} borderColor="$edge" gap="$3">
                        <Text fontSize="$2" fontWeight="600" color="$ink">
                          {t('Manage liquidity: {pair}', {
                            pair: `${activePool.token0.symbol} / ${activePool.token1.symbol}`,
                          })}
                        </Text>
                        <XStack gap="$2" flexWrap="wrap">
                          <Input
                            flex={1}
                            minW={140}
                            size="sm"
                            placeholder={t('{sym} amount', { sym: activePool.token0.symbol })}
                            value={lpAmountA}
                            onChangeText={setLpAmountA}
                          />
                          <Input
                            flex={1}
                            minW={140}
                            size="sm"
                            placeholder={t('{sym} amount', { sym: activePool.token1.symbol })}
                            value={lpAmountB}
                            onChangeText={setLpAmountB}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={submitting || activeSignerMode === 'none'}
                            onClick={() => void handleAddLiquidity()}
                          >
                            {t('Add liquidity')}
                          </Button>
                        </XStack>
                        <XStack gap="$2" flexWrap="wrap">
                          <Input
                            flex={1}
                            minW={180}
                            size="sm"
                            placeholder={t('LP tokens to burn')}
                            value={lpRemoveAmount}
                            onChangeText={setLpRemoveAmount}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={submitting || activeSignerMode === 'none'}
                            onClick={() => void handleRemoveLiquidity()}
                          >
                            {t('Remove liquidity')}
                          </Button>
                        </XStack>
                      </YStack>
                    ) : null}
                  </YStack>
                )}
              </YStack>

              {/* Hanzo L1 (36963) PoAI Staking ($AI) */}
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3">
                <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                  <YStack gap="$0.5">
                    <Text fontSize="$3" fontWeight="600" color="$ink">
                      {t('PoAI staking & validator delegation ($AI)')}
                    </Text>
                    <Text fontSize="$1" color="$soft">
                      {t('Hanzo L1 (chainID 36963) Proof-of-AI staking positions read directly from chain and indexer.')}
                    </Text>
                  </YStack>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={submitting || poaiSnapshot.claimableRewardsWei <= 0n}
                    onClick={() => void handlePoaiClaim()}
                  >
                    {t('Claim {amt} $AI', {
                      amt: formatUnits(poaiSnapshot.claimableRewardsWei, HANZO_NATIVE_DECIMALS, 4),
                    })}
                  </Button>
                </XStack>

                <XStack gap="$4" flexWrap="wrap">
                  <YStack gap="$0.5">
                    <Text fontSize="$1" color="$soft">
                      {t('Your staked $AI')}
                    </Text>
                    <Text fontSize="$4" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                      {`${formatUnits(poaiSnapshot.userStakedWei, HANZO_NATIVE_DECIMALS)} $${HANZO_NATIVE_SYMBOL}`}
                    </Text>
                  </YStack>
                  <YStack gap="$0.5">
                    <Text fontSize="$1" color="$soft">
                      {t('Total network staked')}
                    </Text>
                    <Text fontSize="$4" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                      {`${formatUnits(poaiSnapshot.totalStakedWei, HANZO_NATIVE_DECIMALS)} $${HANZO_NATIVE_SYMBOL}`}
                    </Text>
                  </YStack>
                  <YStack gap="$0.5">
                    <Text fontSize="$1" color="$soft">
                      {t('Claimable PoAI rewards')}
                    </Text>
                    <Text fontSize="$4" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                      {`${formatUnits(poaiSnapshot.claimableRewardsWei, HANZO_NATIVE_DECIMALS)} $${HANZO_NATIVE_SYMBOL}`}
                    </Text>
                  </YStack>
                </XStack>

                {poaiSnapshot.positions.length === 0 ? (
                  <Text fontSize="$2" color="$soft">
                    {t('No active PoAI staking delegations found for this address.')}
                  </Text>
                ) : (
                  <YStack gap="$2">
                    {poaiSnapshot.positions.map((pos) => (
                      <XStack
                        key={pos.validator}
                        items="center"
                        justify="space-between"
                        py="$2"
                        borderTopWidth={1}
                        borderColor="$edge"
                      >
                        <Text fontSize="$2" color="$ink">
                          {pos.validatorName ? `${pos.validatorName} (${formatAddressShort(pos.validator)})` : formatAddressShort(pos.validator)}
                        </Text>
                        <Text fontSize="$2" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                          {`${formatUnits(pos.stakedWei, HANZO_NATIVE_DECIMALS)} $${HANZO_NATIVE_SYMBOL}`}
                        </Text>
                      </XStack>
                    ))}
                  </YStack>
                )}

                <Separator />

                <XStack gap="$2" flexWrap="wrap">
                  <Input
                    flex={1}
                    minW={220}
                    size="sm"
                    placeholder={t('PoAI staking contract (0x…)')}
                    value={stakingContract}
                    onChangeText={setStakingContract}
                  />
                  <Input
                    flex={1}
                    minW={220}
                    size="sm"
                    placeholder={t('Validator address (0x…)')}
                    value={validatorInput}
                    onChangeText={setValidatorInput}
                  />
                </XStack>
                <XStack gap="$2" flexWrap="wrap">
                  <Input
                    flex={1}
                    minW={150}
                    size="sm"
                    placeholder={t('Stake amount ($AI)')}
                    value={stakeAmountInput}
                    onChangeText={setStakeAmountInput}
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={submitting || activeSignerMode === 'none'}
                    onClick={() => void handlePoaiStake()}
                  >
                    {t('Stake $AI')}
                  </Button>
                  <Input
                    flex={1}
                    minW={150}
                    size="sm"
                    placeholder={t('Unstake amount ($AI)')}
                    value={unstakeAmountInput}
                    onChangeText={setUnstakeAmountInput}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={submitting || activeSignerMode === 'none'}
                    onClick={() => void handlePoaiUnstake()}
                  >
                    {t('Unstake')}
                  </Button>
                </XStack>
              </YStack>

              {/* $SI On-Chain Governance Panel */}
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3" data-slot="defi-si-governance">
                <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                  <XStack items="center" gap="$2">
                    <Vote size={16} color="var(--foreground)" aria-hidden />
                    <Text fontSize="$3" fontWeight="600" color="$ink">
                      {t('$SI On-Chain Governance')}
                    </Text>
                  </XStack>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        window.open(siSnapshot.governanceUrl, '_blank', 'noopener,noreferrer')
                      }
                    }}
                  >
                    {t('Open governance portal')}
                    <ExternalLink size={12} aria-hidden />
                  </Button>
                </XStack>

                <XStack gap="$4" flexWrap="wrap">
                  <YStack gap="$0.5">
                    <Text fontSize="$1" color="$soft">
                      {t('$SI balance')}
                    </Text>
                    <Text fontSize="$4" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                      {`${formatUnits(resolvedSiBalanceWei, HANZO_GOVERNANCE_DECIMALS)} $${HANZO_GOVERNANCE_SYMBOL}`}
                    </Text>
                  </YStack>
                  <YStack gap="$0.5">
                    <Text fontSize="$1" color="$soft">
                      {t('veSI locked')}
                    </Text>
                    <Text fontSize="$4" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                      {`${formatUnits(siSnapshot.veSiBalanceWei, HANZO_GOVERNANCE_DECIMALS)} veSI`}
                    </Text>
                  </YStack>
                  <YStack gap="$0.5">
                    <Text fontSize="$1" color="$soft">
                      {t('xSI fee vault')}
                    </Text>
                    <Text fontSize="$4" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                      {`${formatUnits(siSnapshot.xSiBalanceWei, HANZO_GOVERNANCE_DECIMALS)} xSI`}
                    </Text>
                  </YStack>
                  <YStack gap="$0.5">
                    <Text fontSize="$1" color="$soft">
                      {t('Live voting power')}
                    </Text>
                    <Text fontSize="$4" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                      {`${formatUnits(siSnapshot.votingPowerWei, HANZO_GOVERNANCE_DECIMALS)} $${HANZO_GOVERNANCE_SYMBOL}`}
                    </Text>
                  </YStack>
                  <YStack gap="$0.5">
                    <Text fontSize="$1" color="$soft">
                      {t('Current delegate')}
                    </Text>
                    <Text fontSize="$3" fontWeight="500" color="$ink">
                      {siSnapshot.delegatee ? formatAddressShort(siSnapshot.delegatee, 8, 6) : t('Not delegated')}
                    </Text>
                  </YStack>
                  <YStack gap="$0.5">
                    <Text fontSize="$1" color="$soft">
                      {t('Active proposals')}
                    </Text>
                    <Text fontSize="$4" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                      {String(siSnapshot.activeProposals)}
                    </Text>
                  </YStack>
                </XStack>

                <XStack gap="$2" flexWrap="wrap">
                  <Input
                    flex={1}
                    minW={220}
                    size="sm"
                    placeholder={t('$SI token contract (0x…)')}
                    value={siTokenContract}
                    onChangeText={setSiTokenContract}
                  />
                  <Input
                    flex={1}
                    minW={220}
                    size="sm"
                    placeholder={t('Delegatee address (0x…)')}
                    value={delegateInput}
                    onChangeText={setDelegateInput}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={submitting || activeSignerMode === 'none' || !activeAddress}
                    onClick={() => activeAddress && void handleSiDelegate(activeAddress)}
                  >
                    {t('Self-delegate')}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={submitting || activeSignerMode === 'none' || !delegateInput.trim()}
                    onClick={() => void handleSiDelegate(delegateInput)}
                  >
                    {t('Delegate $SI')}
                  </Button>
                </XStack>
              </YStack>
            </YStack>
          ) : null}

          {/* ── TAB 4: .hmem ON-CHAIN ROYALTIES & ESCROW ── */}
          {tab === 'hmem' ? (
            <YStack gap="$5" data-slot="defi-panel-hmem">
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3">
                <XStack items="center" gap="$2">
                  <Database size={16} color="var(--foreground)" aria-hidden />
                  <Text fontSize="$3" fontWeight="600" color="$ink">
                    {t('HmemMarket.sol On-Chain Royalties & Escrow')}
                  </Text>
                </XStack>
                <Text fontSize="$2" color="$soft">
                  {t('Reads claimable(addr) (0x402914f5), withdraw() (0x3ccfd60b), Market.sol hasAccess/depositCredit (0xced14198 / 0x61f5151d), and meteringBalance(bankId, addr) (0x19b862ca) live via /v1/chain/hanzo/rpc.')}
                </Text>

                <XStack gap="$2" flexWrap="wrap">
                  <Input
                    flex={1}
                    minW={280}
                    size="sm"
                    aria-label={t('HmemMarket contract address')}
                    placeholder={t('HmemMarket contract address (0x…)')}
                    value={hmemMarketAddress}
                    onChangeText={setHmemMarketAddress}
                  />
                  <Button size="sm" variant="outline" onClick={() => void refreshOnChain()}>
                    {t('Read on-chain')}
                  </Button>
                </XStack>

                <Separator />

                {/* Claimable Royalties */}
                <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
                  <YStack gap="$0.5">
                    <Text fontSize="$2" color="$soft">
                      {t('Claimable .hmem royalties')}
                    </Text>
                    <Text fontSize="$6" fontWeight="600" color="$ink" fontVariant={['tabular-nums']} data-slot="defi-hmem-claimable">
                      {hmemClaimableWei !== null
                        ? `${formatUnits(hmemClaimableWei, HANZO_NATIVE_DECIMALS)} $${HANZO_NATIVE_SYMBOL}`
                        : '—'}
                    </Text>
                  </YStack>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={submitting || !isValidAddress(hmemMarketAddress) || activeSignerMode === 'none'}
                    data-slot="defi-hmem-withdraw"
                    onClick={() => void handleHmemWithdrawRoyalties()}
                  >
                    {t('Withdraw royalties (0x3ccfd60b)')}
                  </Button>
                </XStack>
              </YStack>

              {/* Metering Credit Escrow */}
              <YStack p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3">
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {t('Active .hmem metering credit balances')}
                </Text>

                {hmemAccounts.length === 0 ? (
                  <Text fontSize="$2" color="$soft">
                    {t('No indexed .hmem metering credit accounts yet. Query any bank ID below to inspect or top up escrow directly on-chain.')}
                  </Text>
                ) : (
                  <YStack gap="$2">
                    {hmemAccounts.map((acct) => (
                      <XStack
                        key={acct.bankId}
                        items="center"
                        justify="space-between"
                        py="$2"
                        borderTopWidth={1}
                        borderColor="$edge"
                      >
                        <YStack gap="$0.5">
                          <Text fontSize="$2" fontWeight="600" color="$ink">
                            {acct.label || acct.bankId}
                          </Text>
                          <Text fontSize="$1" color="$soft">
                            {acct.bankId}
                          </Text>
                        </YStack>
                        <XStack items="center" gap="$2">
                          <Text fontSize="$2" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                            {`${formatUnits(acct.balanceWei, HANZO_NATIVE_DECIMALS)} $${HANZO_NATIVE_SYMBOL}`}
                          </Text>
                          <Button size="xs" variant="ghost" onClick={() => setHmemLookupBankId(acct.bankId)}>
                            {t('Select')}
                          </Button>
                        </XStack>
                      </XStack>
                    ))}
                  </YStack>
                )}

                <Separator />

                <XStack gap="$2" flexWrap="wrap" items="center">
                  <Input
                    flex={1}
                    minW={240}
                    size="sm"
                    aria-label={t('.hmem bank ID')}
                    placeholder={t('Memory bank ID (UTF-8 or 0x bytes32)')}
                    value={hmemLookupBankId}
                    onChangeText={setHmemLookupBankId}
                  />
                  <Button size="sm" variant="outline" onClick={() => void handleLookupMetering()}>
                    {t('Check balance')}
                  </Button>
                </XStack>

                {hmemLookupBalanceWei !== null ? (
                  <Text fontSize="$2" fontWeight="600" color="$ink" fontVariant={['tabular-nums']}>
                    {t('Escrow balance for {bank}: {amt} $AI', {
                      bank: hmemLookupBankId,
                      amt: formatUnits(hmemLookupBalanceWei, HANZO_NATIVE_DECIMALS),
                    })}
                  </Text>
                ) : null}

                <XStack gap="$2" flexWrap="wrap">
                  <Input
                    flex={1}
                    minW={160}
                    size="sm"
                    placeholder={t('Top-up credit ($AI)')}
                    value={hmemDepositAmount}
                    onChangeText={setHmemDepositAmount}
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={submitting || !isValidAddress(hmemMarketAddress) || activeSignerMode === 'none'}
                    data-slot="defi-hmem-deposit"
                    onClick={() => void handleHmemDepositCredit()}
                  >
                    {t('Deposit credit')}
                  </Button>
                  <Input
                    flex={1}
                    minW={160}
                    size="sm"
                    placeholder={t('Withdraw unused ($AI)')}
                    value={hmemWithdrawAmount}
                    onChangeText={setHmemWithdrawAmount}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={submitting || !isValidAddress(hmemMarketAddress) || activeSignerMode === 'none'}
                    data-slot="defi-hmem-withdraw-unused"
                    onClick={() => void handleHmemWithdrawUnused()}
                  >
                    {t('Withdraw unused')}
                  </Button>
                </XStack>

                <Separator />

                <Text fontSize="$2" fontWeight="600" color="$ink">
                  {t('Unified Market.sol Asset Access & Credit (0xced14198 / 0x61f5151d)')}
                </Text>
                <XStack gap="$2" flexWrap="wrap" items="center">
                  <Input
                    flex={1}
                    minW={150}
                    size="sm"
                    placeholder={t('Numeric asset ID')}
                    value={marketAssetId}
                    onChangeText={setMarketAssetId}
                  />
                  <Button size="sm" variant="outline" onClick={() => void handleCheckMarketAccess()}>
                    {t('Check access')}
                  </Button>
                  <Input
                    flex={1}
                    minW={150}
                    size="sm"
                    placeholder={t('Deposit credit ($AI)')}
                    value={marketCreditAmount}
                    onChangeText={setMarketCreditAmount}
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={submitting || !isValidAddress(hmemMarketAddress) || activeSignerMode === 'none'}
                    onClick={() => void handleMarketDepositCredit()}
                  >
                    {t('Deposit asset credit')}
                  </Button>
                </XStack>
                {marketHasAccess !== null ? (
                  <Text fontSize="$2" color="$ink">
                    {marketHasAccess
                      ? t('Asset #{id}: active on-chain license/access confirmed.', { id: marketAssetId })
                      : t('Asset #{id}: no on-chain access for this wallet.', { id: marketAssetId })}
                  </Text>
                ) : null}
              </YStack>
            </YStack>
          ) : null}
        </YStack>
      </YStack>
    </YStack>
  )
}

export default DefiStudio
