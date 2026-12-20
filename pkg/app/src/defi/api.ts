/**
 * Native Post-Quantum Wallet (`ML-DSA-65` / EIP-2718 `0x50`) & Hanzo L1 DeFi client.
 *
 * 100% Node / Web / Desktop / Mobile-safe (zero DOM-only or React Native assumptions).
 *
 * Canonical endpoints (NEVER `/ext/` or per-app hosts):
 *  - Chain RPC:    `${apiBase}/v1/chain/hanzo/rpc` (Hanzo L1, chainID 36963, native `$AI`)
 *  - AMM GraphQL:  `${apiBase}/v1/graph/hanzo/amm/graphql`
 *  - Indexer:      `${apiBase}/v1/indexer/hanzo/...`
 *  - PQ Wallets:   `${apiBase}/v1/wallet` (with `/v1/wallets` discovery fallback)
 *
 * Zero hardcoded balances, TVL, APYs, or token prices.
 */

export const HANZO_CHAIN_ID = 36963
export const HANZO_CHAIN_ID_HEX = '0x9063'
export const HANZO_NATIVE_SYMBOL = 'AI'
export const HANZO_NATIVE_NAME = 'Hanzo AI'
export const HANZO_NATIVE_DECIMALS = 18
export const HANZO_GOVERNANCE_SYMBOL = 'SI'
export const HANZO_GOVERNANCE_NAME = 'Hanzo Governance'
export const HANZO_GOVERNANCE_DECIMALS = 18
export const HANZO_GOVERNANCE_URL = 'https://hanzo.network/governance'

/** Canonical Hanzo L1 (`36963`, HIP-1480) `$SI` governance contracts (overridable per call). */
export const HANZO_GOVERNANCE_CONTRACTS = {
  si: '0xEeC3Aa8Ab4656E06E1bd0824C2E2D33929973709',
  veSI: '0xDbcb89907934670b3f88EFC815Bc51ae0A132E1b',
  xSI: '0x2fF919BeF0B21DB5F727c8B3689b3ef4a1B9a7A3',
  governor: '0x97a6462572afbe1EfB95E1Ba45475b7417301621',
  timelock: '0x940fDFaEF5707529f868C777352917850A5F7339',
} as const

export interface GovernanceContractOverrides {
  readonly si?: string | null
  readonly veSI?: string | null
  readonly xSI?: string | null
  readonly governor?: string | null
  readonly timelock?: string | null
}
export const EIP2718_PQ_TX_TYPE = '0x50'
export const PQ_SCHEME_LABEL = 'PQ · ML-DSA-65'
export const PQ_IDENTITY_SCHEME = 'ML-DSA-65'
export const DEFAULT_DEFI_API_BASE = 'https://api.hanzo.ai'

/** Canonical HmemMarket.sol ABI function selectors (HIP / on-chain royalty & metering escrow). */
export const HMEM_MARKET_SELECTORS = {
  /** claimable(address) -> uint256 */
  claimable: '0x402914f5',
  /** withdraw() */
  withdraw: '0x3ccfd60b',
  /** meteringBalance(bytes32,address) -> uint256 */
  meteringBalance: '0x19b862ca',
  /** depositMeteringCredit(bytes32) payable */
  depositMeteringCredit: '0x6597c522',
  /** withdrawUnusedCredit(bytes32,uint256) */
  withdrawUnusedCredit: '0x0804da9c',
} as const

/** Unified `src/Market.sol` ABI function selectors (`hanzoai/contracts` `b0840e70`). */
export const HANZO_MARKET_SELECTORS = {
  /** claimable(address) -> uint256 */
  claimable: '0x402914f5',
  /** withdraw() */
  withdraw: '0x3ccfd60b',
  /** buyAsset(uint256) payable */
  buyAsset: '0x110d35b8',
  /** purchaseLicense(uint256) payable */
  purchaseLicense: '0xc8a028a8',
  /** depositCredit(uint256) payable */
  depositCredit: '0x61f5151d',
  /** hasAccess(uint256,address) -> bool */
  hasAccess: '0xced14198',
} as const

/** Standard ERC-20, Hanzo AMM Router, and PoAI Staking ABI function selectors. */
export const DEFI_SELECTORS = {
  // ERC-20
  erc20BalanceOf: '0x70a08231',
  erc20Allowance: '0xdd62ed3e',
  erc20Approve: '0x095ea7b3',
  erc20Transfer: '0xa9059cbb',
  // Hanzo AMM Router (UniswapV2-compatible)
  swapExactTokensForTokens: '0x38ed1739',
  swapExactNativeForTokens: '0x7ff36ab5',
  swapExactTokensForNative: '0x18cbafe5',
  addLiquidity: '0xe8e33700',
  removeLiquidity: '0xbaa2abde',
  // Hanzo L1 (36963) PoAI Staking Contract
  poaiStake: '0x5c19a95c',
  poaiUnstake: '0x2e17de78',
  poaiClaimRewards: '0x372500ab',
  poaiEarned: '0x008cc262',
  poaiStakedBalance: '0x60217268',
  poaiTotalStaked: '0x817b1cd2',
  // Hanzo L1 ($SI) ERC20Votes Governance Token
  siGetVotes: '0x9ab24eb0',
  siDelegates: '0x587cde1e',
  siDelegate: '0x5c19a95c',
} as const

export type PqWalletScheme = 'hybrid' | 'pulsar' | 'frost' | 'secp256k1'
export type PqWalletCustody = 'mpc' | 'kms' | 'treasury' | 'safe'
export type PqWalletTier = 'hot' | 'warm' | 'cold'

const FORBIDDEN_WALLET_SCHEMES = new Set([
  'p256',
  'p-256',
  'secp256r1',
  'nistp256',
  'prime256v1',
  'es256',
  'ecdsa-p256',
  'x-wing',
  'xwing',
  'x25519-mlkem768',
  'mlkem768-x25519',
  'ringtail',
])

export interface DefiRequestContext {
  readonly apiBase?: string
  readonly token?: string | null
  readonly org?: string | null
  readonly fetcher?: typeof fetch
  readonly signal?: AbortSignal
}

export class DefiApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status = 0, code?: string) {
    super(message)
    this.name = 'DefiApiError'
    this.status = status
    this.code = code
  }
}

export interface PqWalletRecord {
  readonly id: string
  readonly org: string
  readonly accountId: string
  readonly name: string
  readonly custody: PqWalletCustody
  readonly tier: PqWalletTier
  readonly chain: string
  readonly scheme: PqWalletScheme
  readonly pqProtected: boolean
  readonly pqPublicKey: string
  readonly accountId48?: string
  readonly address: string
  readonly createdAt: number
  readonly source: 'iam' | 'external'
}

export interface CreatePqWalletInput {
  readonly accountId?: string
  readonly name: string
  readonly custody?: PqWalletCustody
  readonly tier?: PqWalletTier
  readonly chain?: string
  readonly scheme?: PqWalletScheme
}

export interface TokenBalance {
  readonly address: string
  readonly symbol: string
  readonly name: string
  readonly decimals: number
  readonly balanceWei: bigint
  readonly isNative?: boolean
}

export interface ChainTransactionRecord {
  readonly hash: string
  readonly from: string
  readonly to: string | null
  readonly valueWei: bigint
  readonly nonce?: number
  readonly blockNumber?: number
  readonly timestamp?: number
  readonly status: 'confirmed' | 'pending' | 'failed'
  readonly txType?: string
  readonly method?: string
}

export interface AmmToken {
  readonly address: string
  readonly symbol: string
  readonly name: string
  readonly decimals: number
}

export interface AmmPool {
  readonly id: string
  readonly routerAddress?: string
  readonly token0: AmmToken
  readonly token1: AmmToken
  readonly reserve0Wei: bigint
  readonly reserve1Wei: bigint
  readonly totalSupplyWei: bigint
  readonly feeBps: number
  readonly volumeUsd?: number | null
  readonly reserveUsd?: number | null
}

export interface SwapQuoteInput {
  readonly amountInWei: bigint
  readonly reserveInWei: bigint
  readonly reserveOutWei: bigint
  readonly feeBps?: number
  readonly slippageBps?: number
}

export interface SwapQuote {
  readonly amountInWei: bigint
  readonly amountOutWei: bigint
  readonly minAmountOutWei: bigint
  readonly feeBps: number
  readonly slippageBps: number
  /** Integer basis points (100 = 1.00%). */
  readonly priceImpactBps: number
  readonly highPriceImpact: boolean
}

export interface PoaiStakingPosition {
  readonly validator: string
  readonly validatorName?: string
  readonly stakedWei: bigint
  readonly earnedRewardsWei: bigint
  readonly status?: string
}

export interface PoaiStakingSnapshot {
  readonly contractAddress: string | null
  readonly totalStakedWei: bigint
  readonly userStakedWei: bigint
  readonly claimableRewardsWei: bigint
  readonly positions: readonly PoaiStakingPosition[]
}

export interface SiGovernanceSnapshot {
  readonly tokenAddress: string
  readonly veSiAddress: string
  readonly xSiAddress: string
  readonly governorAddress: string
  readonly timelockAddress: string
  readonly balanceWei: bigint
  readonly veSiBalanceWei: bigint
  readonly xSiBalanceWei: bigint
  readonly votingPowerWei: bigint
  readonly delegatee: string | null
  readonly activeProposals: number
  readonly governanceUrl: string
}

export interface HmemMeteringAccount {
  readonly bankId: string
  readonly label?: string
  readonly balanceWei: bigint
}

export interface UnsignedEvmTx {
  readonly from?: string
  readonly to: string
  readonly valueWei?: bigint
  readonly data?: string
  readonly nonce?: bigint
  readonly gasLimit?: bigint
  readonly gasPriceWei?: bigint
  readonly chainId?: number
  readonly txType?: string
}

export interface BroadcastResult {
  readonly txHash: string
  readonly txType: string
  readonly signer: 'pq-ml-dsa-65' | 'external-eip1193'
}

export interface Eip1193ProviderLike {
  request(args: { method: string; params?: unknown[] | Record<string, unknown> }): Promise<unknown>
  isMetaMask?: boolean
  isRabby?: boolean
  isPhantom?: boolean
  providers?: readonly Eip1193ProviderLike[]
}

// ── Endpoint builders (strictly /v1/...) ────────────────────────────────────

export function resolveApiBase(apiBase?: string): string {
  const raw = (apiBase ?? '').trim().replace(/\/+$/, '')
  return raw || DEFAULT_DEFI_API_BASE
}

export function hanzoChainRpcUrl(apiBase?: string): string {
  return `${resolveApiBase(apiBase)}/v1/chain/hanzo/rpc`
}

export function hanzoAmmGraphqlUrl(apiBase?: string): string {
  return `${resolveApiBase(apiBase)}/v1/graph/hanzo/amm/graphql`
}

export function hanzoIndexerUrl(path: string, apiBase?: string): string {
  const clean = path.replace(/^\/+/, '')
  return `${resolveApiBase(apiBase)}/v1/indexer/hanzo/${clean}`
}

// ── Scheme validation (strict PQ, zero P-256 / X-Wing / ringtail) ───────────

export function isForbiddenWalletScheme(raw: string): boolean {
  return FORBIDDEN_WALLET_SCHEMES.has(raw.trim().toLowerCase())
}

export function normalizePqWalletScheme(raw?: string | null): PqWalletScheme {
  const s = (raw ?? '').trim().toLowerCase()
  if (!s) return 'pulsar'
  if (FORBIDDEN_WALLET_SCHEMES.has(s)) {
    throw new DefiApiError(`Unsupported wallet scheme "${raw}": P-256, X-Wing, and ringtail are forbidden.`, 400, 'FORBIDDEN_SCHEME')
  }
  switch (s) {
    case 'hybrid':
    case 'secp256k1+ml-dsa-65':
    case 'evm+pulsar':
    case 'hybrid-pq':
      return 'hybrid'
    case 'pulsar':
    case 'pulsar-m-65':
    case 'pulsar-65':
    case 'ml-dsa-65':
    case 'mldsa':
    case 'mldsa65':
    case 'pq':
      return 'pulsar'
    case 'frost':
    case 'ed25519':
    case 'eddsa':
      return 'frost'
    case 'secp256k1':
    case 'ecdsa':
    case 'cggmp21':
    case 'evm':
      return 'secp256k1'
    default:
      throw new DefiApiError(`Unknown wallet scheme "${raw}".`, 400, 'UNKNOWN_SCHEME')
  }
}

export function isPqScheme(scheme: PqWalletScheme): boolean {
  return scheme === 'pulsar' || scheme === 'hybrid'
}

// ── Address, hex & BigInt unit helpers (zero external crypto deps) ──────────

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/
const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/
const HEX_RE = /^0x[0-9a-fA-F]*$/

export function isValidAddress(addr: string | null | undefined): addr is string {
  return typeof addr === 'string' && ADDRESS_RE.test(addr.trim())
}

export function normalizeAddress(addr: string): string {
  const trimmed = addr.trim()
  if (!ADDRESS_RE.test(trimmed)) {
    throw new DefiApiError(`Invalid EVM address: "${addr}"`, 400, 'INVALID_ADDRESS')
  }
  return `0x${trimmed.slice(2).toLowerCase()}`
}

export function formatAddressShort(addr: string, head = 6, tail = 4): string {
  const trimmed = addr.trim()
  if (trimmed.length <= head + tail + 2) return trimmed
  return `${trimmed.slice(0, head + 2)}…${trimmed.slice(-tail)}`
}

export function toHexQuantity(value: bigint): string {
  if (value < 0n) throw new DefiApiError('Hex quantity cannot be negative.', 400, 'NEGATIVE_QUANTITY')
  return `0x${value.toString(16)}`
}

export function fromHexQuantity(raw: string | number | bigint | null | undefined): bigint {
  if (typeof raw === 'bigint') return raw >= 0n ? raw : 0n
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? BigInt(Math.trunc(raw)) : 0n
  if (typeof raw !== 'string') return 0n
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '0x') return 0n
  if (HEX_RE.test(trimmed)) return BigInt(trimmed)
  if (/^\d+$/.test(trimmed)) return BigInt(trimmed)
  return 0n
}

export function padAddress32(addr: string): string {
  const clean = normalizeAddress(addr).slice(2)
  return clean.padStart(64, '0')
}

export function padUint256(value: bigint): string {
  if (value < 0n) throw new DefiApiError('uint256 value cannot be negative.', 400, 'NEGATIVE_UINT256')
  const hex = value.toString(16)
  if (hex.length > 64) throw new DefiApiError('uint256 value overflows 256 bits.', 400, 'UINT256_OVERFLOW')
  return hex.padStart(64, '0')
}

/**
 * Encode a `.hmem` bank identifier as a 32-byte ABI word (`bytes32`).
 * - Accepts an existing `0x`-prefixed 32-byte hex string verbatim.
 * - Accepts shorter `0x` hex strings (right-padded to 32 bytes).
 * - Encodes UTF-8 strings (up to 32 bytes) right-padded with zero bytes (Solidity `bytes32` convention).
 */
export function padBytes32(bankId: string): string {
  const trimmed = bankId.trim()
  if (!trimmed) {
    throw new DefiApiError('bankId cannot be empty.', 400, 'INVALID_BANK_ID')
  }
  if (BYTES32_RE.test(trimmed)) {
    return trimmed.slice(2).toLowerCase()
  }
  if (trimmed.startsWith('0x') && HEX_RE.test(trimmed)) {
    const rawHex = trimmed.slice(2).toLowerCase()
    if (rawHex.length > 64) {
      throw new DefiApiError('bytes32 hex exceeds 32 bytes.', 400, 'BYTES32_OVERFLOW')
    }
    return rawHex.padEnd(64, '0')
  }
  const encoder = new TextEncoder()
  const bytes = encoder.encode(trimmed)
  if (bytes.length > 32) {
    throw new DefiApiError('UTF-8 bankId exceeds 32 bytes; pass a 0x-prefixed 32-byte hash.', 400, 'BYTES32_OVERFLOW')
  }
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0')
  }
  return hex.padEnd(64, '0')
}

export function parseUnits(amount: string, decimals = HANZO_NATIVE_DECIMALS): bigint {
  const cleaned = amount.trim().replace(/,/g, '')
  if (!cleaned) return 0n
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
    throw new DefiApiError(`Invalid token amount: "${amount}"`, 400, 'INVALID_AMOUNT')
  }
  const [wholePart, fracPart = ''] = cleaned.split('.')
  const fracTrimmed = fracPart.slice(0, decimals).padEnd(decimals, '0')
  const factor = 10n ** BigInt(decimals)
  return BigInt(wholePart || '0') * factor + BigInt(fracTrimmed || '0')
}

export function formatUnits(value: bigint, decimals = HANZO_NATIVE_DECIMALS, maxFractionDigits = 6): string {
  const negative = value < 0n
  const abs = negative ? -value : value
  const factor = 10n ** BigInt(decimals)
  const whole = abs / factor
  const remainder = abs % factor
  if (decimals === 0 || maxFractionDigits <= 0 || remainder === 0n) {
    return `${negative ? '-' : ''}${whole.toString()}`
  }
  const padded = remainder.toString().padStart(decimals, '0')
  const sliced = padded.slice(0, maxFractionDigits).replace(/0+$/, '')
  if (!sliced) return `${negative ? '-' : ''}${whole.toString()}`
  return `${negative ? '-' : ''}${whole.toString()}.${sliced}`
}

// ── ABI Calldata Builders ───────────────────────────────────────────────────

export function encodeErc20BalanceOf(owner: string): string {
  return `${DEFI_SELECTORS.erc20BalanceOf}${padAddress32(owner)}`
}

export function encodeErc20Transfer(to: string, amountWei: bigint): string {
  return `${DEFI_SELECTORS.erc20Transfer}${padAddress32(to)}${padUint256(amountWei)}`
}

export function encodeErc20Approve(spender: string, amountWei: bigint): string {
  return `${DEFI_SELECTORS.erc20Approve}${padAddress32(spender)}${padUint256(amountWei)}`
}

function encodeAddressArrayTail(addresses: readonly string[]): string {
  const len = padUint256(BigInt(addresses.length))
  return `${len}${addresses.map((a) => padAddress32(a)).join('')}`
}

export function encodeSwapExactTokensForTokens(params: {
  readonly amountInWei: bigint
  readonly amountOutMinWei: bigint
  readonly path: readonly string[]
  readonly to: string
  readonly deadline: bigint
}): string {
  if (params.path.length < 2) {
    throw new DefiApiError('Swap path requires at least 2 token addresses.', 400, 'INVALID_PATH')
  }
  // 5 static head words (5 * 32 = 160 = 0xa0)
  const pathOffset = padUint256(160n)
  return (
    DEFI_SELECTORS.swapExactTokensForTokens +
    padUint256(params.amountInWei) +
    padUint256(params.amountOutMinWei) +
    pathOffset +
    padAddress32(params.to) +
    padUint256(params.deadline) +
    encodeAddressArrayTail(params.path)
  )
}

export function encodeSwapExactNativeForTokens(params: {
  readonly amountOutMinWei: bigint
  readonly path: readonly string[]
  readonly to: string
  readonly deadline: bigint
}): string {
  if (params.path.length < 2) {
    throw new DefiApiError('Swap path requires at least 2 token addresses.', 400, 'INVALID_PATH')
  }
  // 4 static head words (4 * 32 = 128 = 0x80)
  const pathOffset = padUint256(128n)
  return (
    DEFI_SELECTORS.swapExactNativeForTokens +
    padUint256(params.amountOutMinWei) +
    pathOffset +
    padAddress32(params.to) +
    padUint256(params.deadline) +
    encodeAddressArrayTail(params.path)
  )
}

export function encodeSwapExactTokensForNative(params: {
  readonly amountInWei: bigint
  readonly amountOutMinWei: bigint
  readonly path: readonly string[]
  readonly to: string
  readonly deadline: bigint
}): string {
  if (params.path.length < 2) {
    throw new DefiApiError('Swap path requires at least 2 token addresses.', 400, 'INVALID_PATH')
  }
  const pathOffset = padUint256(160n)
  return (
    DEFI_SELECTORS.swapExactTokensForNative +
    padUint256(params.amountInWei) +
    padUint256(params.amountOutMinWei) +
    pathOffset +
    padAddress32(params.to) +
    padUint256(params.deadline) +
    encodeAddressArrayTail(params.path)
  )
}

export function encodeAddLiquidity(params: {
  readonly tokenA: string
  readonly tokenB: string
  readonly amountADesiredWei: bigint
  readonly amountBDesiredWei: bigint
  readonly amountAMinWei: bigint
  readonly amountBMinWei: bigint
  readonly to: string
  readonly deadline: bigint
}): string {
  return (
    DEFI_SELECTORS.addLiquidity +
    padAddress32(params.tokenA) +
    padAddress32(params.tokenB) +
    padUint256(params.amountADesiredWei) +
    padUint256(params.amountBDesiredWei) +
    padUint256(params.amountAMinWei) +
    padUint256(params.amountBMinWei) +
    padAddress32(params.to) +
    padUint256(params.deadline)
  )
}

export function encodeRemoveLiquidity(params: {
  readonly tokenA: string
  readonly tokenB: string
  readonly liquidityWei: bigint
  readonly amountAMinWei: bigint
  readonly amountBMinWei: bigint
  readonly to: string
  readonly deadline: bigint
}): string {
  return (
    DEFI_SELECTORS.removeLiquidity +
    padAddress32(params.tokenA) +
    padAddress32(params.tokenB) +
    padUint256(params.liquidityWei) +
    padUint256(params.amountAMinWei) +
    padUint256(params.amountBMinWei) +
    padAddress32(params.to) +
    padUint256(params.deadline)
  )
}

export function encodePoaiStake(validatorAddress: string): string {
  return `${DEFI_SELECTORS.poaiStake}${padAddress32(validatorAddress)}`
}

export function encodePoaiUnstake(amountWei: bigint): string {
  return `${DEFI_SELECTORS.poaiUnstake}${padUint256(amountWei)}`
}

export function encodePoaiClaimRewards(): string {
  return DEFI_SELECTORS.poaiClaimRewards
}

export function encodePoaiStakedBalance(owner: string): string {
  return `${DEFI_SELECTORS.poaiStakedBalance}${padAddress32(owner)}`
}

export function encodePoaiEarned(owner: string): string {
  return `${DEFI_SELECTORS.poaiEarned}${padAddress32(owner)}`
}

export function encodeSiGetVotes(owner: string): string {
  return `${DEFI_SELECTORS.siGetVotes}${padAddress32(owner)}`
}

export function encodeSiDelegates(owner: string): string {
  return `${DEFI_SELECTORS.siDelegates}${padAddress32(owner)}`
}

export function encodeSiDelegate(delegatee: string): string {
  return `${DEFI_SELECTORS.siDelegate}${padAddress32(delegatee)}`
}

// ── HmemMarket.sol ABI Calldata Builders ────────────────────────────────────

export function encodeHmemClaimable(addr: string): string {
  return `${HMEM_MARKET_SELECTORS.claimable}${padAddress32(addr)}`
}

export function encodeHmemWithdraw(): string {
  return HMEM_MARKET_SELECTORS.withdraw
}

export function encodeHmemMeteringBalance(bankId: string, addr: string): string {
  return `${HMEM_MARKET_SELECTORS.meteringBalance}${padBytes32(bankId)}${padAddress32(addr)}`
}

export function encodeHmemDepositMeteringCredit(bankId: string): string {
  return `${HMEM_MARKET_SELECTORS.depositMeteringCredit}${padBytes32(bankId)}`
}

export function encodeHmemWithdrawUnusedCredit(bankId: string, amountWei: bigint): string {
  return `${HMEM_MARKET_SELECTORS.withdrawUnusedCredit}${padBytes32(bankId)}${padUint256(amountWei)}`
}

// ── Unified Market.sol ABI Calldata Builders & Helpers ──────────────────────

export function encodeMarketBuyAsset(assetId: bigint): string {
  return `${HANZO_MARKET_SELECTORS.buyAsset}${padUint256(assetId)}`
}

export function encodeMarketPurchaseLicense(assetId: bigint): string {
  return `${HANZO_MARKET_SELECTORS.purchaseLicense}${padUint256(assetId)}`
}

export function encodeMarketDepositCredit(assetId: bigint): string {
  return `${HANZO_MARKET_SELECTORS.depositCredit}${padUint256(assetId)}`
}

export function encodeMarketHasAccess(assetId: bigint, user: string): string {
  return `${HANZO_MARKET_SELECTORS.hasAccess}${padUint256(assetId)}${padAddress32(user)}`
}

export async function readMarketHasAccess(
  marketAddress: string,
  assetId: bigint,
  userAddress: string,
  ctx: DefiRequestContext = {},
): Promise<boolean> {
  const hex = await ethCall(marketAddress, encodeMarketHasAccess(assetId, userAddress), ctx)
  return fromHexQuantity(hex) !== 0n
}

export function buildMarketDepositCreditTx(
  marketAddress: string,
  assetId: bigint,
  valueWei: bigint,
  from?: string,
): UnsignedEvmTx {
  if (valueWei <= 0n) {
    throw new DefiApiError('Market credit deposit must be greater than zero.', 400, 'INVALID_AMOUNT')
  }
  return {
    from: from && isValidAddress(from) ? normalizeAddress(from) : undefined,
    to: normalizeAddress(marketAddress),
    valueWei,
    data: encodeMarketDepositCredit(assetId),
    chainId: HANZO_CHAIN_ID,
    txType: EIP2718_PQ_TX_TYPE,
  }
}

// ── Constant-product AMM math (exact BigInt) ────────────────────────────────

export function quoteConstantProductSwap(input: SwapQuoteInput): SwapQuote {
  const feeBps = input.feeBps ?? 30
  const slippageBps = input.slippageBps ?? 50
  if (feeBps < 0 || feeBps >= 10_000) {
    throw new DefiApiError(`Invalid feeBps: ${feeBps}`, 400, 'INVALID_FEE')
  }
  if (slippageBps < 0 || slippageBps >= 10_000) {
    throw new DefiApiError(`Invalid slippageBps: ${slippageBps}`, 400, 'INVALID_SLIPPAGE')
  }
  if (input.amountInWei <= 0n || input.reserveInWei <= 0n || input.reserveOutWei <= 0n) {
    return {
      amountInWei: input.amountInWei > 0n ? input.amountInWei : 0n,
      amountOutWei: 0n,
      minAmountOutWei: 0n,
      feeBps,
      slippageBps,
      priceImpactBps: 0,
      highPriceImpact: false,
    }
  }
  const bpsDenom = 10_000n
  const feeFactor = bpsDenom - BigInt(feeBps)
  const amountInWithFee = input.amountInWei * feeFactor
  const numerator = amountInWithFee * input.reserveOutWei
  const denominator = input.reserveInWei * bpsDenom + amountInWithFee
  const amountOutWei = denominator > 0n ? numerator / denominator : 0n
  const minAmountOutWei = (amountOutWei * (bpsDenom - BigInt(slippageBps))) / bpsDenom

  // Exact spot output without curve impact (after protocol fee):
  // spotOut = (amountInWithFee * reserveOutWei) / (reserveInWei * 10000)
  // priceImpact = 1 - amountOut / spotOut = amountInWithFee / (reserveInWei * 10000 + amountInWithFee)
  const priceImpactBpsBig = denominator > 0n ? (amountInWithFee * bpsDenom) / denominator : 0n
  const priceImpactBps = Number(priceImpactBpsBig > 10_000n ? 10_000n : priceImpactBpsBig)

  return {
    amountInWei: input.amountInWei,
    amountOutWei,
    minAmountOutWei,
    feeBps,
    slippageBps,
    priceImpactBps,
    highPriceImpact: priceImpactBps >= 300,
  }
}

// ── Internal HTTP & RPC helpers ─────────────────────────────────────────────

function buildHeaders(ctx: DefiRequestContext, json = false): Record<string, string> {
  const headers: Record<string, string> = {}
  if (json) headers['Content-Type'] = 'application/json'
  if (ctx.token) headers.Authorization = `Bearer ${ctx.token}`
  if (ctx.org) headers['X-Org-Id'] = ctx.org
  return headers
}

function getFetcher(ctx: DefiRequestContext): typeof fetch {
  if (ctx.fetcher) return ctx.fetcher
  if (typeof fetch !== 'function') {
    throw new DefiApiError('Fetch API unavailable in this runtime.', 0, 'NO_FETCH')
  }
  return fetch
}

async function readHttpError(res: Response, fallback: string): Promise<DefiApiError> {
  const body = (await res.json().catch(() => null)) as
    | { detail?: string; error?: string | { message?: string }; message?: string; code?: string }
    | null
  const errMsg =
    body?.detail ||
    (typeof body?.error === 'string' ? body.error : body?.error?.message) ||
    body?.message ||
    `${fallback} (HTTP ${res.status})`
  return new DefiApiError(errMsg, res.status, body?.code)
}

let rpcSeq = 1

export async function hanzoRpcCall<T = string>(
  method: string,
  params: readonly unknown[],
  ctx: DefiRequestContext = {},
): Promise<T> {
  const fetcher = getFetcher(ctx)
  const id = rpcSeq++
  const res = await fetcher(hanzoChainRpcUrl(ctx.apiBase), {
    method: 'POST',
    headers: buildHeaders(ctx, true),
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    signal: ctx.signal,
  })
  if (!res.ok) {
    throw await readHttpError(res, `RPC ${method} failed`)
  }
  const payload = (await res.json()) as {
    result?: T
    error?: { code?: number; message?: string }
  }
  if (payload.error) {
    throw new DefiApiError(
      payload.error.message || `RPC ${method} error`,
      payload.error.code ?? 500,
      'RPC_ERROR',
    )
  }
  return payload.result as T
}

export async function ethGetBalance(address: string, ctx: DefiRequestContext = {}): Promise<bigint> {
  const hex = await hanzoRpcCall<string>('eth_getBalance', [normalizeAddress(address), 'latest'], ctx)
  return fromHexQuantity(hex)
}

export async function ethGetTransactionCount(address: string, ctx: DefiRequestContext = {}): Promise<bigint> {
  const hex = await hanzoRpcCall<string>('eth_getTransactionCount', [normalizeAddress(address), 'pending'], ctx)
  return fromHexQuantity(hex)
}

export async function ethGasPrice(ctx: DefiRequestContext = {}): Promise<bigint> {
  const hex = await hanzoRpcCall<string>('eth_gasPrice', [], ctx)
  return fromHexQuantity(hex)
}

export async function ethEstimateGas(tx: UnsignedEvmTx, ctx: DefiRequestContext = {}): Promise<bigint> {
  const callObj: Record<string, string> = {
    to: normalizeAddress(tx.to),
  }
  if (tx.from && isValidAddress(tx.from)) callObj.from = normalizeAddress(tx.from)
  if (tx.valueWei && tx.valueWei > 0n) callObj.value = toHexQuantity(tx.valueWei)
  if (tx.data) callObj.data = tx.data
  const hex = await hanzoRpcCall<string>('eth_estimateGas', [callObj], ctx)
  return fromHexQuantity(hex)
}

export async function ethCall(to: string, data: string, ctx: DefiRequestContext = {}): Promise<string> {
  return hanzoRpcCall<string>('eth_call', [{ to: normalizeAddress(to), data }, 'latest'], ctx)
}

export async function ethSendRawTransaction(signedRawTx: string, ctx: DefiRequestContext = {}): Promise<string> {
  return hanzoRpcCall<string>('eth_sendRawTransaction', [signedRawTx], ctx)
}

// ── PQ Wallet Discovery, Creation & EIP-2718 0x50 Signing ───────────────────

export function parsePqWalletRecord(raw: Record<string, unknown>): PqWalletRecord {
  const rawScheme = typeof raw.scheme === 'string' ? raw.scheme : typeof raw.algorithm === 'string' ? raw.algorithm : ''
  let scheme: PqWalletScheme = 'pulsar'
  if (rawScheme) {
    try {
      scheme = normalizePqWalletScheme(rawScheme)
    } catch {
      scheme = 'secp256k1'
    }
  }
  const pqPublicKey =
    typeof raw.pq_public_key === 'string'
      ? raw.pq_public_key
      : typeof raw.pqPublicKey === 'string'
        ? raw.pqPublicKey
        : typeof raw.publicKey === 'string'
          ? raw.publicKey
          : ''
  const pqProtected =
    typeof raw.pq_protected === 'boolean'
      ? raw.pq_protected
      : typeof raw.pqProtected === 'boolean'
        ? raw.pqProtected
        : isPqScheme(scheme) || pqPublicKey.length > 0

  return {
    id: String(raw.id ?? ''),
    org: String(raw.org ?? ''),
    accountId: String(raw.accountId ?? raw.account_id ?? ''),
    name: String(raw.name ?? 'Hanzo PQ Wallet'),
    custody: (String(raw.custody ?? 'kms') as PqWalletCustody),
    tier: (String(raw.tier ?? 'hot') as PqWalletTier),
    chain: String(raw.chain ?? 'hanzo'),
    scheme,
    pqProtected,
    pqPublicKey,
    accountId48: typeof raw.account_id_48 === 'string' ? raw.account_id_48 : typeof raw.accountId48 === 'string' ? raw.accountId48 : undefined,
    address: String(raw.address ?? ''),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
    source: 'iam',
  }
}

export async function listPqWallets(ctx: DefiRequestContext = {}): Promise<PqWalletRecord[]> {
  if (!ctx.token) return []
  const fetcher = getFetcher(ctx)
  const base = resolveApiBase(ctx.apiBase)
  const headers = buildHeaders(ctx)

  // Canonical `/v1/wallet` (shipped in PR 887), with `/v1/wallets` fallback for gateway aliases.
  let res = await fetcher(`${base}/v1/wallet`, { headers, signal: ctx.signal })
  if (res.status === 404) {
    res = await fetcher(`${base}/v1/wallets`, { headers, signal: ctx.signal })
  }
  if (!res.ok) {
    throw await readHttpError(res, 'Failed to load PQ wallets')
  }
  const data = (await res.json()) as { wallets?: Record<string, unknown>[]; data?: Record<string, unknown>[] }
  const rows = Array.isArray(data.wallets) ? data.wallets : Array.isArray(data.data) ? data.data : []
  return rows.map(parsePqWalletRecord).filter((w) => w.address.length > 0)
}

export async function createPqWallet(
  input: CreatePqWalletInput,
  ctx: DefiRequestContext = {},
): Promise<PqWalletRecord> {
  if (!ctx.token) {
    throw new DefiApiError('Sign in to provision a Post-Quantum ML-DSA-65 wallet.', 401, 'UNAUTHORIZED')
  }
  const scheme = normalizePqWalletScheme(input.scheme ?? 'pulsar')
  const fetcher = getFetcher(ctx)
  const base = resolveApiBase(ctx.apiBase)

  let accountId = input.accountId?.trim() ?? ''
  if (!accountId) {
    const acctRes = await fetcher(`${base}/v1/wallet/accounts`, {
      headers: buildHeaders(ctx),
      signal: ctx.signal,
    })
    if (acctRes.ok) {
      const acctData = (await acctRes.json()) as { accounts?: Array<{ id?: string }> }
      if (Array.isArray(acctData.accounts) && acctData.accounts[0]?.id) {
        accountId = acctData.accounts[0].id
      }
    }
    if (!accountId) {
      const createAcctRes = await fetcher(`${base}/v1/wallet/accounts`, {
        method: 'POST',
        headers: buildHeaders(ctx, true),
        body: JSON.stringify({ name: 'Primary' }),
        signal: ctx.signal,
      })
      if (!createAcctRes.ok) {
        throw await readHttpError(createAcctRes, 'Failed to create wallet account')
      }
      const created = (await createAcctRes.json()) as { id?: string }
      accountId = String(created.id ?? '')
    }
  }

  const res = await fetcher(`${base}/v1/wallet`, {
    method: 'POST',
    headers: buildHeaders(ctx, true),
    body: JSON.stringify({
      accountId,
      name: input.name.trim() || 'Hanzo PQ Wallet',
      custody: input.custody ?? 'mpc',
      tier: input.tier ?? 'hot',
      chain: (input.chain ?? 'hanzo').trim(),
      scheme,
    }),
    signal: ctx.signal,
  })
  if (!res.ok) {
    throw await readHttpError(res, 'Failed to create Post-Quantum wallet')
  }
  const body = (await res.json()) as Record<string, unknown>
  return parsePqWalletRecord(body)
}

/**
 * Sign an EVM transaction with the native IAM/KMS Post-Quantum `ML-DSA-65` wallet
 * (EIP-2718 `0x50` envelope on Hanzo L1 chainID `36963`) and broadcast via `/v1/chain/hanzo/rpc`.
 */
export async function signAndBroadcastPqTx(
  walletId: string,
  tx: UnsignedEvmTx,
  ctx: DefiRequestContext = {},
): Promise<BroadcastResult> {
  if (!ctx.token) {
    throw new DefiApiError('Sign in required to sign with your Post-Quantum wallet.', 401, 'UNAUTHORIZED')
  }
  const fetcher = getFetcher(ctx)
  const base = resolveApiBase(ctx.apiBase)
  const nonce = tx.nonce ?? (tx.from && isValidAddress(tx.from) ? await ethGetTransactionCount(tx.from, ctx) : 0n)
  const gasPriceWei = tx.gasPriceWei ?? (await ethGasPrice(ctx))
  const gasLimit = tx.gasLimit ?? (await ethEstimateGas(tx, ctx).catch(() => 210_000n))

  const payload = {
    chainId: tx.chainId ?? HANZO_CHAIN_ID,
    txType: tx.txType ?? EIP2718_PQ_TX_TYPE,
    scheme: PQ_IDENTITY_SCHEME,
    to: normalizeAddress(tx.to),
    value: toHexQuantity(tx.valueWei ?? 0n),
    data: tx.data ?? '0x',
    nonce: toHexQuantity(nonce),
    gasLimit: toHexQuantity(gasLimit),
    gasPrice: toHexQuantity(gasPriceWei),
  }

  let res = await fetcher(`${base}/v1/wallet/${encodeURIComponent(walletId)}/sign`, {
    method: 'POST',
    headers: buildHeaders(ctx, true),
    body: JSON.stringify(payload),
    signal: ctx.signal,
  })
  if (res.status === 404) {
    res = await fetcher(`${base}/v1/wallets/${encodeURIComponent(walletId)}/sign`, {
      method: 'POST',
      headers: buildHeaders(ctx, true),
      body: JSON.stringify(payload),
      signal: ctx.signal,
    })
  }
  if (!res.ok) {
    throw await readHttpError(res, 'Failed to sign EIP-2718 0x50 PQ transaction')
  }
  const signed = (await res.json()) as {
    txHash?: string
    hash?: string
    rawTransaction?: string
    signedTx?: string
  }
  if (signed.txHash || signed.hash) {
    return {
      txHash: String(signed.txHash ?? signed.hash),
      txType: payload.txType,
      signer: 'pq-ml-dsa-65',
    }
  }
  const rawTx = signed.rawTransaction ?? signed.signedTx
  if (!rawTx || !rawTx.startsWith('0x')) {
    throw new DefiApiError('Wallet signer returned neither txHash nor rawTransaction.', 502, 'INVALID_SIGN_RESPONSE')
  }
  const txHash = await ethSendRawTransaction(rawTx, ctx)
  return {
    txHash,
    txType: payload.txType,
    signer: 'pq-ml-dsa-65',
  }
}

// ── External EIP-1193 Wallet Fallback (DOM-safe) ────────────────────────────

export function detectExternalEvmProvider(
  hostGlobal: unknown = typeof globalThis !== 'undefined' ? globalThis : undefined,
): Eip1193ProviderLike | null {
  if (!hostGlobal || typeof hostGlobal !== 'object') return null
  const g = hostGlobal as {
    ethereum?: Eip1193ProviderLike
    phantom?: { ethereum?: Eip1193ProviderLike }
  }
  const eth = g.ethereum
  if (eth) {
    if (Array.isArray(eth.providers) && eth.providers.length > 0) {
      const mm = eth.providers.find((p) => p.isMetaMask && !p.isPhantom && !p.isRabby)
      return mm ?? eth.providers[0] ?? null
    }
    return eth
  }
  return g.phantom?.ethereum ?? null
}

export async function connectExternalWallet(
  provider: Eip1193ProviderLike,
  apiBase?: string,
): Promise<{ readonly address: string; readonly chainId: number }> {
  const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[]
  const first = Array.isArray(accounts) ? accounts[0] : ''
  if (!isValidAddress(first)) {
    throw new DefiApiError('External wallet returned no valid EVM account.', 400, 'NO_ACCOUNT')
  }
  const chainHex = (await provider.request({ method: 'eth_chainId' })) as string
  let chainId = Number(fromHexQuantity(chainHex))
  if (chainId !== HANZO_CHAIN_ID) {
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: HANZO_CHAIN_ID_HEX }],
      })
      chainId = HANZO_CHAIN_ID
    } catch (err) {
      const code = (err as { code?: number } | null)?.code
      if (code === 4902) {
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: HANZO_CHAIN_ID_HEX,
              chainName: 'Hanzo Network',
              nativeCurrency: {
                name: HANZO_NATIVE_NAME,
                symbol: HANZO_NATIVE_SYMBOL,
                decimals: HANZO_NATIVE_DECIMALS,
              },
              rpcUrls: [hanzoChainRpcUrl(apiBase)],
            },
          ],
        })
        chainId = HANZO_CHAIN_ID
      }
    }
  }
  return { address: normalizeAddress(first), chainId }
}

export async function sendTxViaExternalProvider(
  provider: Eip1193ProviderLike,
  tx: UnsignedEvmTx,
): Promise<BroadcastResult> {
  const params: Record<string, string> = {
    to: normalizeAddress(tx.to),
  }
  if (tx.from && isValidAddress(tx.from)) params.from = normalizeAddress(tx.from)
  if (tx.valueWei && tx.valueWei > 0n) params.value = toHexQuantity(tx.valueWei)
  if (tx.data) params.data = tx.data
  if (tx.gasLimit && tx.gasLimit > 0n) params.gas = toHexQuantity(tx.gasLimit)
  const txHash = (await provider.request({
    method: 'eth_sendTransaction',
    params: [params],
  })) as string
  return {
    txHash: String(txHash),
    txType: 'eip1193',
    signer: 'external-eip1193',
  }
}

// ── Live Indexer Reads (/v1/indexer/hanzo/...) ──────────────────────────────

function parseTokenBalanceRow(raw: Record<string, unknown>): TokenBalance | null {
  const tokenObj = (raw.token && typeof raw.token === 'object' ? raw.token : raw) as Record<string, unknown>
  const address = String(tokenObj.address ?? tokenObj.contract_address ?? tokenObj.id ?? '')
  const symbol = String(tokenObj.symbol ?? '').trim()
  if (!symbol) return null
  const decimalsNum = Number(tokenObj.decimals ?? 18)
  const decimals = Number.isFinite(decimalsNum) && decimalsNum >= 0 && decimalsNum <= 36 ? decimalsNum : 18
  const rawVal = raw.value ?? raw.balance ?? raw.amount ?? '0'
  const balanceWei = typeof rawVal === 'string' && rawVal.includes('.')
    ? parseUnits(rawVal, decimals)
    : fromHexQuantity(rawVal as string | number | bigint)
  return {
    address: isValidAddress(address) ? normalizeAddress(address) : address,
    symbol,
    name: String(tokenObj.name ?? symbol),
    decimals,
    balanceWei,
  }
}

export async function fetchAddressTokenBalances(
  address: string,
  ctx: DefiRequestContext = {},
): Promise<TokenBalance[]> {
  const addr = normalizeAddress(address)
  const fetcher = getFetcher(ctx)
  const res = await fetcher(hanzoIndexerUrl(`addresses/${addr}/token-balances`, ctx.apiBase), {
    headers: buildHeaders(ctx),
    signal: ctx.signal,
  })
  if (res.status === 404) return []
  if (!res.ok) {
    throw await readHttpError(res, 'Failed to read token balances from Hanzo indexer')
  }
  const body = (await res.json()) as
    | Record<string, unknown>[]
    | { items?: Record<string, unknown>[]; tokens?: Record<string, unknown>[]; balances?: Record<string, unknown>[] }
  const rows = Array.isArray(body)
    ? body
    : Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.tokens)
        ? body.tokens
        : Array.isArray(body.balances)
          ? body.balances
          : []
  return rows.map(parseTokenBalanceRow).filter((item): item is TokenBalance => item !== null)
}

export async function fetchAddressTransactions(
  address: string,
  limit = 20,
  ctx: DefiRequestContext = {},
): Promise<ChainTransactionRecord[]> {
  const addr = normalizeAddress(address)
  const fetcher = getFetcher(ctx)
  const res = await fetcher(hanzoIndexerUrl(`addresses/${addr}/transactions?limit=${Math.max(1, Math.min(100, limit))}`, ctx.apiBase), {
    headers: buildHeaders(ctx),
    signal: ctx.signal,
  })
  if (res.status === 404) return []
  if (!res.ok) {
    throw await readHttpError(res, 'Failed to read transactions from Hanzo indexer')
  }
  const body = (await res.json()) as
    | Record<string, unknown>[]
    | { items?: Record<string, unknown>[]; transactions?: Record<string, unknown>[] }
  const rows = Array.isArray(body)
    ? body
    : Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.transactions)
        ? body.transactions
        : []
  return rows
    .map((row): ChainTransactionRecord | null => {
      const hash = String(row.hash ?? row.tx_hash ?? '')
      if (!hash) return null
      const fromField = row.from && typeof row.from === 'object' ? (row.from as { hash?: string }).hash : row.from
      const toField = row.to && typeof row.to === 'object' ? (row.to as { hash?: string }).hash : row.to
      const statusRaw = String(row.status ?? row.result ?? 'confirmed').toLowerCase()
      const status: ChainTransactionRecord['status'] =
        statusRaw === 'error' || statusRaw === 'failed' || statusRaw === 'reverted'
          ? 'failed'
          : statusRaw === 'pending'
            ? 'pending'
            : 'confirmed'
      const tsRaw = row.timestamp
      const timestamp =
        typeof tsRaw === 'number'
          ? tsRaw
          : typeof tsRaw === 'string' && !Number.isNaN(Date.parse(tsRaw))
            ? Math.floor(Date.parse(tsRaw) / 1000)
            : undefined
      return {
        hash,
        from: String(fromField ?? ''),
        to: toField ? String(toField) : null,
        valueWei: fromHexQuantity(row.value as string | number | bigint),
        nonce: typeof row.nonce === 'number' ? row.nonce : undefined,
        blockNumber: typeof row.block === 'number' ? row.block : typeof row.block_number === 'number' ? row.block_number : undefined,
        timestamp,
        status,
        txType: row.type !== undefined ? String(row.type) : undefined,
        method: typeof row.method === 'string' ? row.method : undefined,
      }
    })
    .filter((tx): tx is ChainTransactionRecord => tx !== null)
}

// ── Live AMM GraphQL Client (/v1/graph/hanzo/amm/graphql) ───────────────────

const AMM_POOLS_QUERY = `
query HanzoAmmPools($first: Int!) {
  pairs(first: $first, orderBy: reserveUSD, orderDirection: desc) {
    id
    token0 { id symbol name decimals }
    token1 { id symbol name decimals }
    reserve0
    reserve1
    totalSupply
    feeBps
    volumeUSD
    reserveUSD
  }
}
`.trim()

function parseAmmToken(raw: Record<string, unknown>): AmmToken | null {
  const address = String(raw.id ?? raw.address ?? '')
  const symbol = String(raw.symbol ?? '').trim()
  if (!isValidAddress(address) || !symbol) return null
  const decimalsNum = Number(raw.decimals ?? 18)
  return {
    address: normalizeAddress(address),
    symbol,
    name: String(raw.name ?? symbol),
    decimals: Number.isFinite(decimalsNum) && decimalsNum >= 0 && decimalsNum <= 36 ? decimalsNum : 18,
  }
}

function parseReserveToWei(raw: unknown, decimals: number): bigint {
  if (typeof raw === 'bigint') return raw
  if (typeof raw === 'number' && Number.isFinite(raw)) return parseUnits(String(raw), decimals)
  if (typeof raw !== 'string') return 0n
  const trimmed = raw.trim()
  if (!trimmed) return 0n
  if (trimmed.startsWith('0x')) return fromHexQuantity(trimmed)
  if (trimmed.includes('.')) return parseUnits(trimmed, decimals)
  // Subgraph decimal strings for reserves can be integer token units (e.g. "1000") or raw wei;
  // when parsed via GraphQL reserve0 is human decimal units unless >= 10^15.
  if (trimmed.length >= 16) return BigInt(trimmed)
  return parseUnits(trimmed, decimals)
}

export async function fetchAmmPools(ctx: DefiRequestContext = {}, first = 25): Promise<AmmPool[]> {
  const fetcher = getFetcher(ctx)
  const res = await fetcher(hanzoAmmGraphqlUrl(ctx.apiBase), {
    method: 'POST',
    headers: buildHeaders(ctx, true),
    body: JSON.stringify({
      query: AMM_POOLS_QUERY,
      variables: { first: Math.max(1, Math.min(100, first)) },
    }),
    signal: ctx.signal,
  })
  if (res.status === 404) return []
  if (!res.ok) {
    throw await readHttpError(res, 'Failed to query Hanzo AMM GraphQL')
  }
  const payload = (await res.json()) as {
    data?: { pairs?: Record<string, unknown>[]; pools?: Record<string, unknown>[] }
    errors?: Array<{ message?: string }>
  }
  if (Array.isArray(payload.errors) && payload.errors.length > 0 && !payload.data) {
    throw new DefiApiError(payload.errors[0]?.message || 'AMM GraphQL query error', 502, 'GRAPHQL_ERROR')
  }
  const rows = Array.isArray(payload.data?.pairs)
    ? payload.data.pairs
    : Array.isArray(payload.data?.pools)
      ? payload.data.pools
      : []

  return rows
    .map((row): AmmPool | null => {
      const id = String(row.id ?? '')
      if (!isValidAddress(id)) return null
      const t0 = row.token0 && typeof row.token0 === 'object' ? parseAmmToken(row.token0 as Record<string, unknown>) : null
      const t1 = row.token1 && typeof row.token1 === 'object' ? parseAmmToken(row.token1 as Record<string, unknown>) : null
      if (!t0 || !t1) return null
      const feeBpsNum = Number(row.feeBps ?? 30)
      const volumeUsdNum = row.volumeUSD !== undefined && row.volumeUSD !== null ? Number(row.volumeUSD) : null
      const reserveUsdNum = row.reserveUSD !== undefined && row.reserveUSD !== null ? Number(row.reserveUSD) : null
      return {
        id: normalizeAddress(id),
        routerAddress: isValidAddress(String(row.router ?? '')) ? normalizeAddress(String(row.router)) : undefined,
        token0: t0,
        token1: t1,
        reserve0Wei: parseReserveToWei(row.reserve0, t0.decimals),
        reserve1Wei: parseReserveToWei(row.reserve1, t1.decimals),
        totalSupplyWei: parseReserveToWei(row.totalSupply, 18),
        feeBps: Number.isFinite(feeBpsNum) && feeBpsNum >= 0 && feeBpsNum < 10_000 ? feeBpsNum : 30,
        volumeUsd: volumeUsdNum !== null && Number.isFinite(volumeUsdNum) ? volumeUsdNum : null,
        reserveUsd: reserveUsdNum !== null && Number.isFinite(reserveUsdNum) ? reserveUsdNum : null,
      }
    })
    .filter((p): p is AmmPool => p !== null)
}

// ── Live PoAI Staking Reads (/v1/indexer/hanzo/staking + RPC) ───────────────

export async function fetchPoaiStakingSnapshot(
  address: string,
  stakingContract?: string | null,
  ctx: DefiRequestContext = {},
): Promise<PoaiStakingSnapshot> {
  const addr = normalizeAddress(address)
  const contract = stakingContract && isValidAddress(stakingContract) ? normalizeAddress(stakingContract) : null
  let totalStakedWei = 0n
  let userStakedWei = 0n
  let claimableRewardsWei = 0n
  const positions: PoaiStakingPosition[] = []

  if (contract) {
    const [totalHex, stakedHex, earnedHex] = await Promise.all([
      ethCall(contract, DEFI_SELECTORS.poaiTotalStaked, ctx).catch(() => '0x0'),
      ethCall(contract, encodePoaiStakedBalance(addr), ctx).catch(() => '0x0'),
      ethCall(contract, encodePoaiEarned(addr), ctx).catch(() => '0x0'),
    ])
    totalStakedWei = fromHexQuantity(totalHex)
    userStakedWei = fromHexQuantity(stakedHex)
    claimableRewardsWei = fromHexQuantity(earnedHex)
  }

  const fetcher = getFetcher(ctx)
  const res = await fetcher(hanzoIndexerUrl(`staking/${addr}`, ctx.apiBase), {
    headers: buildHeaders(ctx),
    signal: ctx.signal,
  }).catch(() => null)

  if (res?.ok) {
    const data = (await res.json().catch(() => null)) as {
      contractAddress?: string
      totalStaked?: string
      positions?: Array<Record<string, unknown>>
    } | null
    if (data?.totalStaked && totalStakedWei === 0n) {
      totalStakedWei = fromHexQuantity(data.totalStaked)
    }
    if (Array.isArray(data?.positions)) {
      for (const row of data.positions) {
        const validator = String(row.validator ?? row.address ?? '')
        if (!validator) continue
        const stakedWei = fromHexQuantity((row.staked ?? row.amount) as string | number | bigint)
        const earnedRewardsWei = fromHexQuantity((row.rewards ?? row.earned) as string | number | bigint)
        positions.push({
          validator,
          validatorName: typeof row.name === 'string' ? row.name : undefined,
          stakedWei,
          earnedRewardsWei,
          status: typeof row.status === 'string' ? row.status : undefined,
        })
      }
      if (userStakedWei === 0n) {
        userStakedWei = positions.reduce((acc, p) => acc + p.stakedWei, 0n)
      }
      if (claimableRewardsWei === 0n) {
        claimableRewardsWei = positions.reduce((acc, p) => acc + p.earnedRewardsWei, 0n)
      }
    }
  }

  return {
    contractAddress: contract,
    totalStakedWei,
    userStakedWei,
    claimableRewardsWei,
    positions,
  }
}

// ── Live $SI On-Chain Governance Reads (/v1/chain/hanzo/rpc + /v1/indexer/hanzo) ─

function decodeAbiAddressWord(hex: string): string | null {
  const clean = hex.trim().toLowerCase()
  if (!clean.startsWith('0x') || clean.length < 42) return null
  const addr = `0x${clean.slice(-40)}`
  if (addr === '0x0000000000000000000000000000000000000000') return null
  return isValidAddress(addr) ? addr : null
}

export async function fetchSiGovernanceSnapshot(
  address: string,
  contracts?: string | GovernanceContractOverrides | null,
  ctx: DefiRequestContext = {},
): Promise<SiGovernanceSnapshot> {
  const addr = normalizeAddress(address)
  const overrides: GovernanceContractOverrides =
    typeof contracts === 'string' ? { si: contracts } : (contracts ?? {})

  let tokenAddress =
    overrides.si && isValidAddress(overrides.si)
      ? normalizeAddress(overrides.si)
      : normalizeAddress(HANZO_GOVERNANCE_CONTRACTS.si)
  const veSiAddress =
    overrides.veSI && isValidAddress(overrides.veSI)
      ? normalizeAddress(overrides.veSI)
      : normalizeAddress(HANZO_GOVERNANCE_CONTRACTS.veSI)
  const xSiAddress =
    overrides.xSI && isValidAddress(overrides.xSI)
      ? normalizeAddress(overrides.xSI)
      : normalizeAddress(HANZO_GOVERNANCE_CONTRACTS.xSI)
  const governorAddress =
    overrides.governor && isValidAddress(overrides.governor)
      ? normalizeAddress(overrides.governor)
      : normalizeAddress(HANZO_GOVERNANCE_CONTRACTS.governor)
  const timelockAddress =
    overrides.timelock && isValidAddress(overrides.timelock)
      ? normalizeAddress(overrides.timelock)
      : normalizeAddress(HANZO_GOVERNANCE_CONTRACTS.timelock)

  let balanceWei = 0n
  let veSiBalanceWei = 0n
  let xSiBalanceWei = 0n
  let votingPowerWei = 0n
  let delegatee: string | null = null
  let activeProposals = 0
  let governanceUrl = HANZO_GOVERNANCE_URL

  const fetcher = getFetcher(ctx)
  const res = await fetcher(hanzoIndexerUrl(`governance/${addr}`, ctx.apiBase), {
    headers: buildHeaders(ctx),
    signal: ctx.signal,
  }).catch(() => null)

  if (res?.ok) {
    const data = (await res.json().catch(() => null)) as {
      tokenAddress?: string
      token_address?: string
      balance?: string | number
      veSiBalance?: string | number
      xSiBalance?: string | number
      votingPower?: string | number
      voting_power?: string | number
      delegatee?: string | null
      activeProposals?: number
      active_proposals?: number
      governanceUrl?: string
    } | null
    const discoveredToken = data?.tokenAddress ?? data?.token_address
    if (!overrides.si && discoveredToken && isValidAddress(discoveredToken)) {
      tokenAddress = normalizeAddress(discoveredToken)
    }
    if (data?.balance !== undefined) balanceWei = fromHexQuantity(data.balance)
    if (data?.veSiBalance !== undefined) veSiBalanceWei = fromHexQuantity(data.veSiBalance)
    if (data?.xSiBalance !== undefined) xSiBalanceWei = fromHexQuantity(data.xSiBalance)
    const rawVotes = data?.votingPower ?? data?.voting_power
    if (rawVotes !== undefined) votingPowerWei = fromHexQuantity(rawVotes)
    if (typeof data?.delegatee === 'string' && isValidAddress(data.delegatee)) {
      const norm = normalizeAddress(data.delegatee)
      if (norm !== '0x0000000000000000000000000000000000000000') delegatee = norm
    }
    const rawProposals = data?.activeProposals ?? data?.active_proposals
    if (typeof rawProposals === 'number' && Number.isFinite(rawProposals) && rawProposals >= 0) {
      activeProposals = Math.trunc(rawProposals)
    }
    if (typeof data?.governanceUrl === 'string' && /^https?:\/\//i.test(data.governanceUrl)) {
      governanceUrl = data.governanceUrl
    }
  }

  const [balHex, veBalHex, xBalHex, votesHex, delHex] = await Promise.all([
    ethCall(tokenAddress, encodeErc20BalanceOf(addr), ctx).catch(() => ''),
    ethCall(veSiAddress, encodeErc20BalanceOf(addr), ctx).catch(() => ''),
    ethCall(xSiAddress, encodeErc20BalanceOf(addr), ctx).catch(() => ''),
    ethCall(tokenAddress, encodeSiGetVotes(addr), ctx).catch(() => ''),
    ethCall(tokenAddress, encodeSiDelegates(addr), ctx).catch(() => ''),
  ])
  if (balHex && balHex !== '0x') balanceWei = fromHexQuantity(balHex)
  if (veBalHex && veBalHex !== '0x') veSiBalanceWei = fromHexQuantity(veBalHex)
  if (xBalHex && xBalHex !== '0x') xSiBalanceWei = fromHexQuantity(xBalHex)
  if (votesHex && votesHex !== '0x') votingPowerWei = fromHexQuantity(votesHex)
  const decodedDel = decodeAbiAddressWord(delHex)
  if (decodedDel) delegatee = decodedDel

  return {
    tokenAddress,
    veSiAddress,
    xSiAddress,
    governorAddress,
    timelockAddress,
    balanceWei,
    veSiBalanceWei,
    xSiBalanceWei,
    votingPowerWei,
    delegatee,
    activeProposals,
    governanceUrl,
  }
}

// ── Live HmemMarket.sol On-Chain Royalty & Metering Client ──────────────────

export async function readHmemClaimable(
  marketAddress: string,
  ownerAddress: string,
  ctx: DefiRequestContext = {},
): Promise<bigint> {
  const hex = await ethCall(marketAddress, encodeHmemClaimable(ownerAddress), ctx)
  return fromHexQuantity(hex)
}

export async function readHmemMeteringBalance(
  marketAddress: string,
  bankId: string,
  ownerAddress: string,
  ctx: DefiRequestContext = {},
): Promise<bigint> {
  const hex = await ethCall(marketAddress, encodeHmemMeteringBalance(bankId, ownerAddress), ctx)
  return fromHexQuantity(hex)
}

export function buildHmemWithdrawTx(marketAddress: string, from?: string): UnsignedEvmTx {
  return {
    from: from && isValidAddress(from) ? normalizeAddress(from) : undefined,
    to: normalizeAddress(marketAddress),
    valueWei: 0n,
    data: encodeHmemWithdraw(),
    chainId: HANZO_CHAIN_ID,
    txType: EIP2718_PQ_TX_TYPE,
  }
}

export function buildHmemDepositMeteringCreditTx(
  marketAddress: string,
  bankId: string,
  valueWei: bigint,
  from?: string,
): UnsignedEvmTx {
  if (valueWei <= 0n) {
    throw new DefiApiError('Metering credit deposit must be greater than zero.', 400, 'INVALID_AMOUNT')
  }
  return {
    from: from && isValidAddress(from) ? normalizeAddress(from) : undefined,
    to: normalizeAddress(marketAddress),
    valueWei,
    data: encodeHmemDepositMeteringCredit(bankId),
    chainId: HANZO_CHAIN_ID,
    txType: EIP2718_PQ_TX_TYPE,
  }
}

export function buildHmemWithdrawUnusedCreditTx(
  marketAddress: string,
  bankId: string,
  amountWei: bigint,
  from?: string,
): UnsignedEvmTx {
  if (amountWei <= 0n) {
    throw new DefiApiError('Withdraw amount must be greater than zero.', 400, 'INVALID_AMOUNT')
  }
  return {
    from: from && isValidAddress(from) ? normalizeAddress(from) : undefined,
    to: normalizeAddress(marketAddress),
    valueWei: 0n,
    data: encodeHmemWithdrawUnusedCredit(bankId, amountWei),
    chainId: HANZO_CHAIN_ID,
    txType: EIP2718_PQ_TX_TYPE,
  }
}

export async function fetchHmemMeteringAccounts(
  ownerAddress: string,
  marketAddress?: string | null,
  ctx: DefiRequestContext = {},
): Promise<HmemMeteringAccount[]> {
  const addr = normalizeAddress(ownerAddress)
  const fetcher = getFetcher(ctx)
  const res = await fetcher(hanzoIndexerUrl(`hmem/${addr}/metering`, ctx.apiBase), {
    headers: buildHeaders(ctx),
    signal: ctx.signal,
  }).catch(() => null)

  if (!res?.ok) return []
  const body = (await res.json().catch(() => null)) as
    | { items?: Array<Record<string, unknown>>; banks?: Array<Record<string, unknown>> }
    | Array<Record<string, unknown>>
    | null
  const rows = Array.isArray(body)
    ? body
    : Array.isArray(body?.items)
      ? body.items
      : Array.isArray(body?.banks)
        ? body.banks
        : []

  const accounts: HmemMeteringAccount[] = []
  for (const row of rows) {
    const bankId = String(row.bankId ?? row.bank_id ?? row.id ?? '').trim()
    if (!bankId) continue
    let balanceWei = fromHexQuantity((row.balance ?? row.balanceWei) as string | number | bigint)
    if (marketAddress && isValidAddress(marketAddress)) {
      const liveOnChain = await readHmemMeteringBalance(marketAddress, bankId, addr, ctx).catch(() => null)
      if (liveOnChain !== null) balanceWei = liveOnChain
    }
    accounts.push({
      bankId,
      label: typeof row.label === 'string' ? row.label : typeof row.name === 'string' ? row.name : undefined,
      balanceWei,
    })
  }
  return accounts
}
