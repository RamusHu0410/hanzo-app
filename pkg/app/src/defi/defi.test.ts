import { describe, expect, test, vi } from 'vitest'
import {
  buildHmemDepositMeteringCreditTx,
  buildHmemWithdrawTx,
  buildHmemWithdrawUnusedCreditTx,
  buildMarketDepositCreditTx,
  connectExternalWallet,
  createPqWallet,
  DEFI_SELECTORS,
  EIP2718_PQ_TX_TYPE,
  encodeAddLiquidity,
  encodeErc20Transfer,
  encodeHmemClaimable,
  encodeHmemDepositMeteringCredit,
  encodeHmemMeteringBalance,
  encodeHmemWithdraw,
  encodeHmemWithdrawUnusedCredit,
  encodeMarketBuyAsset,
  encodeMarketDepositCredit,
  encodeMarketHasAccess,
  encodeMarketPurchaseLicense,
  encodePoaiClaimRewards,
  encodePoaiStake,
  encodePoaiUnstake,
  encodeRemoveLiquidity,
  encodeSiDelegate,
  encodeSiDelegates,
  encodeSiGetVotes,
  encodeSwapExactTokensForTokens,
  ethCall,
  ethGasPrice,
  ethGetBalance,
  ethGetTransactionCount,
  ethSendRawTransaction,
  fetchAddressTokenBalances,
  fetchAddressTransactions,
  fetchAmmPools,
  fetchHmemMeteringAccounts,
  fetchPoaiStakingSnapshot,
  fetchSiGovernanceSnapshot,
  formatUnits,
  HANZO_CHAIN_ID,
  HANZO_CHAIN_ID_HEX,
  HANZO_GOVERNANCE_CONTRACTS,
  HANZO_MARKET_SELECTORS,
  hanzoAmmGraphqlUrl,
  hanzoChainRpcUrl,
  hanzoIndexerUrl,
  HMEM_MARKET_SELECTORS,
  isForbiddenWalletScheme,
  listPqWallets,
  normalizePqWalletScheme,
  padBytes32,
  parseUnits,
  quoteConstantProductSwap,
  readHmemClaimable,
  readHmemMeteringBalance,
  readMarketHasAccess,
  signAndBroadcastPqTx,
  type Eip1193ProviderLike,
} from './api'
import { DEFI, defi, page, place, WALLET } from '../lib/host'

const ALICE = '0x1111111111111111111111111111111111111111'
const BOB = '0x2222222222222222222222222222222222222222'
const MARKET = '0x3333333333333333333333333333333333333333'
const SI_TOKEN = '0x4444444444444444444444444444444444444444'
const STAKING = '0x5555555555555555555555555555555555555555'
const TOKEN_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const TOKEN_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Hanzo L1 canonical endpoints & strict PQ wallet scheme enforcement', () => {
  test('endpoints strictly use /v1/chain/hanzo/rpc, /v1/graph/hanzo/amm/graphql, /v1/indexer/hanzo (never /ext/)', () => {
    expect(HANZO_CHAIN_ID).toBe(36963)
    expect(HANZO_CHAIN_ID_HEX).toBe('0x9063')
    expect(EIP2718_PQ_TX_TYPE).toBe('0x50')
    expect(hanzoChainRpcUrl()).toBe('https://api.hanzo.ai/v1/chain/hanzo/rpc')
    expect(hanzoChainRpcUrl('https://api.hanzo.ai/')).toBe('https://api.hanzo.ai/v1/chain/hanzo/rpc')
    expect(hanzoChainRpcUrl()).not.toContain('/ext/')
    expect(hanzoAmmGraphqlUrl()).toBe('https://api.hanzo.ai/v1/graph/hanzo/amm/graphql')
    expect(hanzoIndexerUrl('/addresses/0x1/tokens')).toBe('https://api.hanzo.ai/v1/indexer/hanzo/addresses/0x1/tokens')
  })

  test('rejects P-256, X-Wing, and ringtail while accepting ML-DSA-65 pulsar and hybrid', () => {
    expect(isForbiddenWalletScheme('p256')).toBe(true)
    expect(isForbiddenWalletScheme('secp256r1')).toBe(true)
    expect(isForbiddenWalletScheme('x-wing')).toBe(true)
    expect(isForbiddenWalletScheme('ringtail')).toBe(true)
    expect(() => normalizePqWalletScheme('p-256')).toThrow(/forbidden/i)
    expect(() => normalizePqWalletScheme('x-wing')).toThrow(/forbidden/i)
    expect(() => normalizePqWalletScheme('ringtail')).toThrow(/forbidden/i)
    expect(normalizePqWalletScheme('ml-dsa-65')).toBe('pulsar')
    expect(normalizePqWalletScheme('pulsar-65')).toBe('pulsar')
    expect(normalizePqWalletScheme('hybrid')).toBe('hybrid')
  })
})

describe('Unit conversions & ABI calldata encoding', () => {
  test('parseUnits and formatUnits maintain exact BigInt precision', () => {
    expect(parseUnits('1.5', 18)).toBe(1_500_000_000_000_000_000n)
    expect(parseUnits('0.000001', 6)).toBe(1n)
    expect(formatUnits(1_500_000_000_000_000_000n, 18)).toBe('1.5')
    expect(formatUnits(123_456_789_000_000_000n, 18, 4)).toBe('0.1234')
    expect(formatUnits(0n, 18)).toBe('0')
  })

  test('HmemMarket.sol selectors encode exact ABI calldata', () => {
    expect(HMEM_MARKET_SELECTORS.claimable).toBe('0x402914f5')
    expect(HMEM_MARKET_SELECTORS.withdraw).toBe('0x3ccfd60b')
    expect(HMEM_MARKET_SELECTORS.meteringBalance).toBe('0x19b862ca')
    expect(HMEM_MARKET_SELECTORS.depositMeteringCredit).toBe('0x6597c522')
    expect(HMEM_MARKET_SELECTORS.withdrawUnusedCredit).toBe('0x0804da9c')

    const claimData = encodeHmemClaimable(ALICE)
    expect(claimData).toBe(`0x402914f5${'0'.repeat(24)}${'1'.repeat(40)}`)
    expect(encodeHmemWithdraw()).toBe('0x3ccfd60b')

    const bankHex = `0x${'ab'.repeat(32)}`
    expect(padBytes32(bankHex)).toBe('ab'.repeat(32))
    expect(encodeHmemMeteringBalance(bankHex, ALICE)).toBe(
      `0x19b862ca${'ab'.repeat(32)}${'0'.repeat(24)}${'1'.repeat(40)}`,
    )
    expect(encodeHmemDepositMeteringCredit(bankHex)).toBe(`0x6597c522${'ab'.repeat(32)}`)
    expect(encodeHmemWithdrawUnusedCredit(bankHex, 256n)).toBe(
      `0x0804da9c${'ab'.repeat(32)}${'0'.repeat(61)}100`,
    )

    const withdrawTx = buildHmemWithdrawTx(MARKET, ALICE)
    expect(withdrawTx.data).toBe('0x3ccfd60b')
    expect(withdrawTx.txType).toBe('0x50')
    expect(withdrawTx.chainId).toBe(36963)

    const depositTx = buildHmemDepositMeteringCreditTx(MARKET, 'hanzo-bank', 1000n, ALICE)
    expect(depositTx.data?.startsWith('0x6597c522')).toBe(true)
    expect(depositTx.valueWei).toBe(1000n)

    const unusedTx = buildHmemWithdrawUnusedCreditTx(MARKET, 'hanzo-bank', 500n, ALICE)
    expect(unusedTx.data?.startsWith('0x0804da9c')).toBe(true)
    expect(unusedTx.valueWei).toBe(0n)

    expect(HANZO_MARKET_SELECTORS.claimable).toBe('0x402914f5')
    expect(HANZO_MARKET_SELECTORS.withdraw).toBe('0x3ccfd60b')
    expect(HANZO_MARKET_SELECTORS.buyAsset).toBe('0x110d35b8')
    expect(HANZO_MARKET_SELECTORS.purchaseLicense).toBe('0xc8a028a8')
    expect(HANZO_MARKET_SELECTORS.depositCredit).toBe('0x61f5151d')
    expect(HANZO_MARKET_SELECTORS.hasAccess).toBe('0xced14198')
    expect(encodeMarketBuyAsset(42n)).toBe(`0x110d35b8${'0'.repeat(62)}2a`)
    expect(encodeMarketPurchaseLicense(42n)).toBe(`0xc8a028a8${'0'.repeat(62)}2a`)
    expect(encodeMarketDepositCredit(42n)).toBe(`0x61f5151d${'0'.repeat(62)}2a`)
    expect(encodeMarketHasAccess(42n, ALICE)).toBe(`0xced14198${'0'.repeat(62)}2a${'0'.repeat(24)}${'1'.repeat(40)}`)
    const creditTx = buildMarketDepositCreditTx(MARKET, 42n, 1000n, ALICE)
    expect(creditTx.data).toBe(`0x61f5151d${'0'.repeat(62)}2a`)
    expect(creditTx.valueWei).toBe(1000n)
  })

  test('ERC-20, AMM Swap/Liquidity, PoAI Staking, and $SI Governance calldata builders', () => {
    expect(encodeErc20Transfer(BOB, 10n)).toBe(
      `${DEFI_SELECTORS.erc20Transfer}${'0'.repeat(24)}${'2'.repeat(40)}${'0'.repeat(63)}a`,
    )
    const swapData = encodeSwapExactTokensForTokens({
      amountInWei: 1_000_000n,
      amountOutMinWei: 950_000n,
      path: [TOKEN_A, TOKEN_B],
      to: ALICE,
      deadline: 1_900_000_000n,
    })
    expect(swapData.startsWith(DEFI_SELECTORS.swapExactTokensForTokens)).toBe(true)
    expect(swapData.length).toBe(2 + 8 + 8 * 64)

    const addLp = encodeAddLiquidity({
      tokenA: TOKEN_A,
      tokenB: TOKEN_B,
      amountADesiredWei: 100n,
      amountBDesiredWei: 200n,
      amountAMinWei: 99n,
      amountBMinWei: 198n,
      to: ALICE,
      deadline: 1_900_000_000n,
    })
    expect(addLp.startsWith(DEFI_SELECTORS.addLiquidity)).toBe(true)
    expect(addLp.length).toBe(2 + 8 + 8 * 64)

    const removeLp = encodeRemoveLiquidity({
      tokenA: TOKEN_A,
      tokenB: TOKEN_B,
      liquidityWei: 50n,
      amountAMinWei: 10n,
      amountBMinWei: 20n,
      to: ALICE,
      deadline: 1_900_000_000n,
    })
    expect(removeLp.startsWith(DEFI_SELECTORS.removeLiquidity)).toBe(true)
    expect(removeLp.length).toBe(2 + 8 + 7 * 64)

    expect(encodePoaiStake(BOB).startsWith(DEFI_SELECTORS.poaiStake)).toBe(true)
    expect(encodePoaiUnstake(1000n).startsWith(DEFI_SELECTORS.poaiUnstake)).toBe(true)
    expect(encodePoaiClaimRewards()).toBe(DEFI_SELECTORS.poaiClaimRewards)
    expect(encodeSiGetVotes(ALICE).startsWith(DEFI_SELECTORS.siGetVotes)).toBe(true)
    expect(encodeSiDelegates(ALICE).startsWith(DEFI_SELECTORS.siDelegates)).toBe(true)
    expect(encodeSiDelegate(BOB).startsWith(DEFI_SELECTORS.siDelegate)).toBe(true)
  })
})

describe('Constant-product AMM swap quote math', () => {
  test('computes exact UniswapV2 constant-product output, slippage min, and price impact bps', () => {
    const q = quoteConstantProductSwap({
      amountInWei: 10_000n,
      reserveInWei: 1_000_000n,
      reserveOutWei: 2_000_000n,
      feeBps: 30,
      slippageBps: 50,
    })
    // amountInWithFee = 10000 * 9970 = 99_700_000
    // num = 99_700_000 * 2_000_000 = 199_400_000_000_000
    // den = 1_000_000 * 10000 + 99_700_000 = 10_099_700_000
    // out = floor(199_400_000_000_000 / 10_099_700_000) = 19743
    expect(q.amountOutWei).toBe(19743n)
    expect(q.minAmountOutWei).toBe((19743n * 9950n) / 10_000n)
    expect(q.priceImpactBps).toBe(98) // ~0.98%
    expect(q.highPriceImpact).toBe(false)
  })

  test('flags high price impact (>= 3%) and handles zero reserves safely', () => {
    const high = quoteConstantProductSwap({
      amountInWei: 50_000n,
      reserveInWei: 1_000_000n,
      reserveOutWei: 1_000_000n,
      feeBps: 30,
      slippageBps: 100,
    })
    expect(high.priceImpactBps).toBeGreaterThanOrEqual(300)
    expect(high.highPriceImpact).toBe(true)

    const empty = quoteConstantProductSwap({
      amountInWei: 1_000n,
      reserveInWei: 0n,
      reserveOutWei: 1_000_000n,
    })
    expect(empty.amountOutWei).toBe(0n)
    expect(empty.minAmountOutWei).toBe(0n)
  })
})

describe('Live RPC, AMM GraphQL, Indexer, $SI Governance, HmemMarket, and PQ Signing', () => {
  test('RPC methods post to /v1/chain/hanzo/rpc and decode hex quantities', async () => {
    const calls: Array<{ url: string; method: string; body: Record<string, unknown> }> = []
    const fetcher: typeof fetch = vi.fn(async (input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
      calls.push({ url: String(input), method: String(body.method ?? ''), body })
      switch (body.method) {
        case 'eth_getBalance':
          return jsonResponse({ jsonrpc: '2.0', id: 1, result: '0xde0b6b3a7640000' })
        case 'eth_getTransactionCount':
          return jsonResponse({ jsonrpc: '2.0', id: 2, result: '0x7' })
        case 'eth_gasPrice':
          return jsonResponse({ jsonrpc: '2.0', id: 3, result: '0x3b9aca00' })
        case 'eth_call':
          return jsonResponse({ jsonrpc: '2.0', id: 4, result: `0x${'0'.repeat(62)}2a` })
        case 'eth_sendRawTransaction':
          return jsonResponse({ jsonrpc: '2.0', id: 5, result: `0x${'c'.repeat(64)}` })
        default:
          return jsonResponse({ jsonrpc: '2.0', id: 0, result: '0x0' })
      }
    }) as unknown as typeof fetch

    const ctx = { apiBase: 'https://api.hanzo.ai', token: 'tok', org: 'hanzo', fetcher }
    expect(await ethGetBalance(ALICE, ctx)).toBe(1_000_000_000_000_000_000n)
    expect(await ethGetTransactionCount(ALICE, ctx)).toBe(7n)
    expect(await ethGasPrice(ctx)).toBe(1_000_000_000n)
    expect(await ethCall(MARKET, encodeHmemClaimable(ALICE), ctx)).toBe(`0x${'0'.repeat(62)}2a`)
    expect(await ethSendRawTransaction('0x50deadbeef', ctx)).toBe(`0x${'c'.repeat(64)}`)
    expect(await readHmemClaimable(MARKET, ALICE, ctx)).toBe(42n)
    expect(await readHmemMeteringBalance(MARKET, 'bank-1', ALICE, ctx)).toBe(42n)
    expect(await readMarketHasAccess(MARKET, 7n, ALICE, ctx)).toBe(true)
    expect(calls.every((c) => c.url === 'https://api.hanzo.ai/v1/chain/hanzo/rpc')).toBe(true)
  })

  test('listPqWallets, createPqWallet, and signAndBroadcastPqTx use EIP-2718 0x50 ML-DSA-65', async () => {
    const signPayloads: Record<string, unknown>[] = []
    const fetcher: typeof fetch = vi.fn(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (url.endsWith('/v1/wallet') && method === 'GET') {
        return jsonResponse({
          wallets: [
            {
              id: 'w_pq_1',
              org: 'hanzo',
              accountId: 'acct_1',
              name: 'Primary PQ',
              custody: 'mpc',
              tier: 'hot',
              chain: 'hanzo',
              scheme: 'pulsar',
              pq_protected: true,
              pq_public_key: '0xmldsa65pubkey',
              address: ALICE,
            },
          ],
        })
      }
      if (url.endsWith('/v1/wallet/accounts') && method === 'GET') {
        return jsonResponse({ accounts: [{ id: 'acct_1' }] })
      }
      if (url.endsWith('/v1/wallet') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        return jsonResponse({ id: 'w_pq_2', address: BOB, ...body, pq_protected: true })
      }
      if (url.endsWith('/v1/wallet/w_pq_1/sign') && method === 'POST') {
        signPayloads.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>)
        return jsonResponse({ rawTransaction: '0x50abcdef' })
      }
      if (url.endsWith('/v1/chain/hanzo/rpc')) {
        const rpc = JSON.parse(String(init?.body ?? '{}')) as { method: string }
        if (rpc.method === 'eth_getTransactionCount') return jsonResponse({ result: '0x3' })
        if (rpc.method === 'eth_gasPrice') return jsonResponse({ result: '0x3b9aca00' })
        if (rpc.method === 'eth_estimateGas') return jsonResponse({ result: '0x5208' })
        if (rpc.method === 'eth_sendRawTransaction') return jsonResponse({ result: `0x${'f'.repeat(64)}` })
      }
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const ctx = { apiBase: 'https://api.hanzo.ai', token: 'tok', org: 'hanzo', fetcher }
    const list = await listPqWallets(ctx)
    expect(list).toHaveLength(1)
    expect(list[0]?.pqProtected).toBe(true)
    expect(list[0]?.scheme).toBe('pulsar')

    const created = await createPqWallet({ name: 'Treasury PQ', scheme: 'pulsar' }, ctx)
    expect(created.id).toBe('w_pq_2')
    expect(created.pqProtected).toBe(true)

    const broadcast = await signAndBroadcastPqTx(
      'w_pq_1',
      { from: ALICE, to: BOB, valueWei: 1_000n },
      ctx,
    )
    expect(broadcast.txHash).toBe(`0x${'f'.repeat(64)}`)
    expect(broadcast.txType).toBe('0x50')
    expect(broadcast.signer).toBe('pq-ml-dsa-65')
    expect(signPayloads[0]?.txType).toBe('0x50')
    expect(signPayloads[0]?.scheme).toBe('ML-DSA-65')
    expect(signPayloads[0]?.chainId).toBe(36963)
  })

  test('AMM GraphQL, Indexer balances/txs, PoAI staking, $SI governance, and Hmem metering parse live payloads cleanly', async () => {
    const fetcher: typeof fetch = vi.fn(async (input) => {
      const url = String(input)
      if (url.endsWith('/v1/graph/hanzo/amm/graphql')) {
        return jsonResponse({
          data: {
            pairs: [
              {
                id: '0x9999999999999999999999999999999999999999',
                token0: { id: TOKEN_A, symbol: 'AI', name: 'Hanzo AI', decimals: 18 },
                token1: { id: TOKEN_B, symbol: 'SI', name: 'Hanzo Governance', decimals: 18 },
                reserve0: '50000',
                reserve1: '25000',
                totalSupply: '35355',
                feeBps: 30,
              },
            ],
          },
        })
      }
      if (url.includes('/token-balances')) {
        return jsonResponse({
          items: [{ token: { address: SI_TOKEN, symbol: 'SI', name: 'Hanzo Governance', decimals: 18 }, value: '100000000000000000000' }],
        })
      }
      if (url.includes('/transactions')) {
        return jsonResponse({
          items: [{ hash: `0x${'a'.repeat(64)}`, from: ALICE, to: BOB, value: '5000', status: 'confirmed', type: '0x50' }],
        })
      }
      if (url.includes('/staking/')) {
        return jsonResponse({
          totalStaked: '500000000000000000000',
          positions: [{ validator: BOB, name: 'Validator 1', staked: '25000000000000000000', rewards: '1000000000000000000' }],
        })
      }
      if (url.includes('/governance/')) {
        return jsonResponse({
          tokenAddress: SI_TOKEN,
          balance: '100000000000000000000',
          votingPower: '100000000000000000000',
          delegatee: ALICE,
          activeProposals: 2,
        })
      }
      if (url.includes('/hmem/')) {
        return jsonResponse({ items: [{ bankId: 'agent-mem-1', label: 'Agent Memory', balance: '750000000000000000' }] })
      }
      if (url.endsWith('/v1/chain/hanzo/rpc')) {
        return jsonResponse({ result: `0x${'0'.repeat(62)}64` })
      }
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const ctx = { apiBase: 'https://api.hanzo.ai', fetcher }
    const pools = await fetchAmmPools(ctx)
    expect(pools).toHaveLength(1)
    expect(pools[0]?.token0.symbol).toBe('AI')
    expect(pools[0]?.token1.symbol).toBe('SI')
    expect(pools[0]?.reserve0Wei).toBe(50_000n * 10n ** 18n)

    const tokens = await fetchAddressTokenBalances(ALICE, ctx)
    expect(tokens).toHaveLength(1)
    expect(tokens[0]?.symbol).toBe('SI')

    const txs = await fetchAddressTransactions(ALICE, 10, ctx)
    expect(txs).toHaveLength(1)
    expect(txs[0]?.txType).toBe('0x50')

    const poai = await fetchPoaiStakingSnapshot(ALICE, STAKING, ctx)
    expect(poai.positions).toHaveLength(1)

    const si = await fetchSiGovernanceSnapshot(ALICE, null, ctx)
    expect(si.tokenAddress).toBe(SI_TOKEN)
    expect(si.veSiAddress).toBe(HANZO_GOVERNANCE_CONTRACTS.veSI.toLowerCase())
    expect(si.xSiAddress).toBe(HANZO_GOVERNANCE_CONTRACTS.xSI.toLowerCase())
    expect(si.governorAddress).toBe(HANZO_GOVERNANCE_CONTRACTS.governor.toLowerCase())
    expect(si.timelockAddress).toBe(HANZO_GOVERNANCE_CONTRACTS.timelock.toLowerCase())
    expect(si.veSiBalanceWei).toBe(100n)
    expect(si.xSiBalanceWei).toBe(100n)
    expect(si.activeProposals).toBe(2)

    const hmem = await fetchHmemMeteringAccounts(ALICE, null, ctx)
    expect(hmem).toHaveLength(1)
    expect(hmem[0]?.bankId).toBe('agent-mem-1')
  })

  test('external EIP-1193 wallet connect switches to Hanzo L1 chain 36963', async () => {
    const requests: string[] = []
    const provider: Eip1193ProviderLike = {
      request: vi.fn(async ({ method }) => {
        requests.push(method)
        if (method === 'eth_requestAccounts') return [ALICE]
        if (method === 'eth_chainId') return '0x1'
        if (method === 'wallet_switchEthereumChain') return null
        return null
      }),
    }
    const res = await connectExternalWallet(provider)
    expect(res.address).toBe(ALICE)
    expect(res.chainId).toBe(36963)
    expect(requests).toEqual(['eth_requestAccounts', 'eth_chainId', 'wallet_switchEthereumChain'])
  })
})

describe('@hanzo/app /wallet and /defi routing', () => {
  test('resolves /wallet and /defi/* as first-class routes', () => {
    expect(WALLET).toBe('/wallet')
    expect(DEFI).toBe('/defi')
    expect(place('/wallet')).toEqual({ mode: 'defi' })
    expect(place('/defi')).toEqual({ mode: 'defi' })
    expect(place('/defi/swap')).toEqual({ mode: 'defi', tab: 'swap' })
    expect(place('/defi/pools')).toEqual({ mode: 'defi', tab: 'pools' })
    expect(place('/defi/hmem')).toEqual({ mode: 'defi', tab: 'hmem' })
    expect(page('/wallet')).toBe('/wallet')
    expect(page('/defi/swap')).toBe('/defi/swap')
    expect(defi()).toBe('/wallet')
    expect(defi('hmem')).toBe('/defi/hmem')
  })
})
