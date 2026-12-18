/**
 * Client & local-executable runner for the Verified Fastest Tokens/sec
 * Benchmark Leaderboard, Proof-of-Useful-Work challenge-response flow,
 * Hardware Optimization Matrix, and 20% Open-Research Allocation policy.
 */

import { fetchNodeHealth, fetchNodeModels, fetchNodeStatus, getHanzodUrl } from '../localNode'

export const ONE_LINE_LINK_COMMAND =
  'curl -fsSL https://hanzo.sh | sh && hanzo login && hanzo link && hanzo mine start'

export const DEFAULT_RESEARCH_ALLOCATION_PCT = 20

export type WorkKind = 'eval' | 'inference' | 'training_step'
export type TrustTier = 'tee_attested' | 'signed_binary' | 'self_reported'

export interface ResearchAllocation {
  research_allocation_pct: number
  contributor_pct: number
  dao_default_pct: number
  source: 'dao_default' | 'user_override'
  updated_at: number
}

export interface BenchmarkChallenge {
  challenge_id: string
  work_id: string
  work_kind: WorkKind
  suite: string
  nonce: string
  challenge_mac: string
  payload: string
  model: string
  quant: string
  min_tokens: number
  issued_at: number
  expires_at: number
}

export interface BenchmarkEntry {
  id: string
  rank?: number
  class_rank?: number
  work_id: string
  work_kind: WorkKind
  device_id: string
  display_name: string
  org?: string
  gpu_vendor: string
  gpu_name: string
  gpu_arch: string
  gpu_count: number
  vram_mb: number
  vram_gb: number
  driver_version?: string
  runtime_backend: string
  cpu_arch: string
  ram_gb: number
  os: string
  model: string
  quant: string
  engine_version: string
  context_len: number
  prefill_tok_per_sec: number
  tok_per_sec: number
  ttft_ms: number
  total_tokens: number
  vram_peak_mb?: number
  binary_version: string
  binary_short_sha?: string
  trust_tier: TrustTier
  verified: boolean
  share_url: string
  created_at: number
}

export interface PoAIReceipt {
  receipt_id: string
  submission_id: string
  work_id: string
  work_kind: WorkKind
  device_id: string
  total_tokens: number
  gross_micro_usd: number
  research_allocation_pct: number
  research_micro_usd: number
  contributor_micro_usd: number
  ledger_hash: string
  created_at: number
}

export interface BenchmarkSubmitResult {
  submission: BenchmarkEntry
  receipt: PoAIReceipt
  rank: number
  share_url: string
}

export interface BenchmarkBoard {
  entries: BenchmarkEntry[]
  total: number
  verified_only: boolean
  dao_default_pct: number
}

export interface BenchmarkCard {
  entry: BenchmarkEntry
  receipt?: PoAIReceipt
}

export interface HardwareSummaryRow {
  gpu_arch: string
  gpu_name: string
  runtime_backend: string
  model: string
  quant: string
  engine_version: string
  sample_count: number
  p50_decode_tok_s: number
  max_decode_tok_s: number
  p50_prefill_tok_s: number
  p50_ttft_ms: number
}

export interface BenchmarkSummary {
  cohorts: HardwareSummaryRow[]
  total: number
}

export interface PayoutsSummary {
  receipts: PoAIReceipt[]
  total_gross_micro_usd: number
  total_contributor_micro_usd: number
  total_research_micro_usd: number
  allocation: ResearchAllocation
}

export interface ApiCtx {
  apiBase: string
  token?: string | null
  org?: string | null
  fetchImpl?: typeof fetch
}

function authHeaders(ctx: ApiCtx, json = false): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json' }
  if (json) h['Content-Type'] = 'application/json'
  if (ctx.token) h.Authorization = `Bearer ${ctx.token}`
  if (ctx.org) h['X-Org-Id'] = ctx.org
  return h
}

async function reqJson<T>(ctx: ApiCtx, path: string, init: RequestInit = {}): Promise<T> {
  const fn = ctx.fetchImpl ?? fetch
  const base = ctx.apiBase.replace(/\/+$/, '')
  const res = await fn(`${base}${path}`, init)
  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try {
      const body = (await res.json()) as { error?: string | { message?: string }; detail?: string }
      if (typeof body.error === 'string') msg = body.error
      else if (body.error?.message) msg = body.error.message
      else if (body.detail) msg = body.detail
    } catch {
      // ignore
    }
    throw new Error(msg)
  }
  return (await res.json()) as T
}

export async function fetchResearchAllocation(ctx: ApiCtx): Promise<ResearchAllocation> {
  if (!ctx.token) {
    return {
      research_allocation_pct: DEFAULT_RESEARCH_ALLOCATION_PCT,
      contributor_pct: 100 - DEFAULT_RESEARCH_ALLOCATION_PCT,
      dao_default_pct: DEFAULT_RESEARCH_ALLOCATION_PCT,
      source: 'dao_default',
      updated_at: 0,
    }
  }
  return reqJson<ResearchAllocation>(ctx, '/v1/leaderboard/allocation', {
    headers: authHeaders(ctx),
  })
}

export async function updateResearchAllocation(ctx: ApiCtx, pct: number): Promise<ResearchAllocation> {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)))
  return reqJson<ResearchAllocation>(ctx, '/v1/leaderboard/allocation', {
    method: 'PUT',
    headers: authHeaders(ctx, true),
    body: JSON.stringify({ research_allocation_pct: clamped }),
  })
}

export async function fetchBenchmarkLeaderboard(
  ctx: ApiCtx,
  opts?: { gpuArch?: string; gpuVendor?: string; model?: string; includeUnverified?: boolean; limit?: number },
): Promise<BenchmarkBoard> {
  const q = new URLSearchParams()
  if (opts?.gpuArch) q.set('gpu_arch', opts.gpuArch)
  if (opts?.gpuVendor) q.set('gpu_vendor', opts.gpuVendor)
  if (opts?.model) q.set('model', opts.model)
  if (opts?.includeUnverified) q.set('include_unverified', 'true')
  if (opts?.limit) q.set('limit', String(opts.limit))
  const qs = q.toString()
  return reqJson<BenchmarkBoard>(ctx, `/v1/leaderboard/benchmarks${qs ? `?${qs}` : ''}`, {
    headers: authHeaders(ctx),
  })
}

export async function fetchBenchmarkSummary(ctx: ApiCtx): Promise<BenchmarkSummary> {
  return reqJson<BenchmarkSummary>(ctx, '/v1/leaderboard/benchmarks/summary', {
    headers: authHeaders(ctx),
  })
}

export async function fetchBenchmarkCard(ctx: ApiCtx, id: string): Promise<BenchmarkCard> {
  return reqJson<BenchmarkCard>(ctx, `/v1/leaderboard/benchmarks/${encodeURIComponent(id)}`, {
    headers: authHeaders(ctx),
  })
}

export async function fetchPayouts(ctx: ApiCtx): Promise<PayoutsSummary> {
  return reqJson<PayoutsSummary>(ctx, '/v1/leaderboard/payouts', {
    headers: authHeaders(ctx),
  })
}

export async function requestBenchmarkChallenge(
  ctx: ApiCtx,
  opts: { work_kind?: WorkKind; model?: string; quant?: string },
): Promise<BenchmarkChallenge> {
  return reqJson<BenchmarkChallenge>(ctx, '/v1/leaderboard/benchmarks/challenge', {
    method: 'POST',
    headers: authHeaders(ctx, true),
    body: JSON.stringify(opts),
  })
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Execute a real useful open-network work challenge through the user's local
 * `hanzod` executable (`http://127.0.0.1:3690`) and submit the timed result.
 * Browser-only execution without `hanzod` is refused so numbers reflect real
 * local GPU/executable performance.
 */
export async function executeHanzodVerifiedBenchmark(opts: {
  ctx: ApiCtx
  deviceId: string
  workKind?: WorkKind
  model?: string
  quant?: string
  hanzodBaseUrl?: string
}): Promise<BenchmarkSubmitResult> {
  const hanzodUrl = getHanzodUrl(opts.hanzodBaseUrl)
  const fetchFn = opts.ctx.fetchImpl ?? fetch

  const [health, status, modelsRes] = await Promise.all([
    fetchNodeHealth({ baseUrl: hanzodUrl, fetchImpl: fetchFn }),
    fetchNodeStatus({ baseUrl: hanzodUrl, fetchImpl: fetchFn }),
    fetchNodeModels({ baseUrl: hanzodUrl, fetchImpl: fetchFn }),
  ])
  if (!health.ok) {
    throw new Error(
      'Local hanzod executable not detected on 127.0.0.1:3690. Install & link your node first so results are measured by your verified Hanzo executable.',
    )
  }

  const chosenModel = opts.model?.trim() || modelsRes.models.find((m) => m.loaded)?.id || modelsRes.models[0]?.id || 'zen7-coder'
  const chosenQuant = opts.quant?.trim() || 'nvfp4'

  const challenge = await requestBenchmarkChallenge(opts.ctx, {
    work_kind: opts.workKind ?? 'eval',
    model: chosenModel,
    quant: chosenQuant,
  })

  // Execute the useful open-network work unit against local hanzod's canonical /v1/ai/chat/completions stream.
  const t0 = performance.now()
  let firstTokenAt: number | null = null
  let chunks = 0
  let fullOutput = ''

  const streamRes = await fetchFn(`${hanzodUrl}/v1/ai/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({
      model: challenge.model || chosenModel,
      messages: [{ role: 'user', content: challenge.payload }],
      max_tokens: Math.max(challenge.min_tokens + 64, 160),
      temperature: 0,
      stream: true,
    }),
  })
  if (!streamRes.ok || !streamRes.body) {
    throw new Error(`Local hanzod inference failed (${streamRes.status}). Ensure a model is loaded in hanzod.`)
  }

  const reader = streamRes.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') continue
      try {
        const parsed = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string; reasoning_content?: string } }>
        }
        const piece = parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.delta?.reasoning_content ?? ''
        if (piece) {
          if (firstTokenAt === null) firstTokenAt = performance.now()
          chunks += 1
          fullOutput += piece
        }
      } catch {
        // skip non-JSON SSE comments
      }
    }
  }

  const t1 = performance.now()
  const ttftMs = firstTokenAt !== null ? Math.max(1, firstTokenAt - t0) : Math.max(1, t1 - t0)
  const decodeSec = firstTokenAt !== null && t1 > firstTokenAt ? (t1 - firstTokenAt) / 1000 : Math.max(0.05, (t1 - t0) / 1000)
  const totalTokens = Math.max(chunks, Math.ceil(fullOutput.length / 4))
  const decodeTokPerSec = Math.round((totalTokens / decodeSec) * 100) / 100
  const prefillTokPerSec = Math.round(((challenge.payload.length / 4) / (ttftMs / 1000)) * 100) / 100
  const outputSHA = await sha256Hex(fullOutput)

  // Request optional local hanzod binary digest & Ed25519 signature over the benchmark payload.
  let signature = ''
  let binarySha256 = ''
  let binaryVersion = health.version ? `hanzod/${health.version}` : 'hanzod'
  let gpuVendor = 'cpu'
  let gpuName = 'Local Accelerator'
  let gpuArch = 'unknown'
  let runtimeBackend = 'cpu'
  let vramMb = 0
  let cpuArch = 'arm64'
  let osName = 'linux'

  try {
    const signRes = await fetchFn(`${hanzodUrl}/v1/node/benchmark/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challenge_id: challenge.challenge_id,
        nonce: challenge.nonce,
        device_id: opts.deviceId,
        work_id: challenge.work_id,
        output_sha256: outputSHA,
        total_tokens: totalTokens,
        tok_per_sec: decodeTokPerSec,
        ttft_ms: Math.round(ttftMs * 100) / 100,
      }),
    })
    if (signRes.ok) {
      const signed = (await signRes.json()) as {
        signature?: string
        binary_sha256?: string
        binary_version?: string
        gpu_vendor?: string
        gpu_name?: string
        gpu_arch?: string
        runtime_backend?: string
        vram_mb?: number
        cpu_arch?: string
        os?: string
      }
      signature = signed.signature ?? ''
      binarySha256 = signed.binary_sha256 ?? ''
      if (signed.binary_version) binaryVersion = signed.binary_version
      if (signed.gpu_vendor) gpuVendor = signed.gpu_vendor
      if (signed.gpu_name) gpuName = signed.gpu_name
      if (signed.gpu_arch) gpuArch = signed.gpu_arch
      if (signed.runtime_backend) runtimeBackend = signed.runtime_backend
      if (signed.vram_mb) vramMb = signed.vram_mb
      if (signed.cpu_arch) cpuArch = signed.cpu_arch
      if (signed.os) osName = signed.os
    }
  } catch {
    // Older hanzod without /v1/node/benchmark/sign submits as self_reported until upgraded.
  }

  const defaultRuntime = status.default_runtime || 'hanzo-engine'
  return reqJson<BenchmarkSubmitResult>(opts.ctx, '/v1/leaderboard/benchmarks', {
    method: 'POST',
    headers: authHeaders(opts.ctx, true),
    body: JSON.stringify({
      challenge_id: challenge.challenge_id,
      nonce: challenge.nonce,
      device_id: opts.deviceId,
      signature,
      binary_sha256: binarySha256,
      binary_version: binaryVersion,
      output_sha256: outputSHA,
      output_sample: fullOutput.slice(0, 4096),
      gpu_vendor: gpuVendor,
      gpu_name: gpuName,
      gpu_arch: gpuArch,
      gpu_count: 1,
      vram_mb: vramMb,
      runtime_backend: runtimeBackend,
      cpu_arch: cpuArch,
      ram_gb: 0,
      os: osName,
      model: challenge.model || chosenModel,
      quant: challenge.quant || chosenQuant,
      engine_version: defaultRuntime,
      context_len: 4096,
      prefill_tok_per_sec: prefillTokPerSec,
      tok_per_sec: decodeTokPerSec,
      ttft_ms: Math.round(ttftMs * 100) / 100,
      total_tokens: totalTokens,
    }),
  })
}

export function formatMicroUSD(micro: number): string {
  const usd = micro / 1_000_000
  if (usd === 0) return '$0.00'
  if (usd < 0.01) return `$${usd.toFixed(6)}`
  return `$${usd.toFixed(4)}`
}

export function trustTierLabel(tier: TrustTier): string {
  switch (tier) {
    case 'tee_attested':
      return 'TEE Attested'
    case 'signed_binary':
      return 'Verified Executable'
    default:
      return 'Self-Reported'
  }
}

export function parseBenchmarkSharePath(pathname: string): string | null {
  const clean = (pathname.split(/[?#]/)[0] || '').replace(/\/+$/, '')
  const match = clean.match(/^\/leaderboard\/bench\/([A-Za-z0-9_-]{6,64})$/)
  return match ? match[1] : null
}

export function formatShareSummary(entry: BenchmarkEntry, origin = 'https://hanzo.app'): string {
  const url = `${origin.replace(/\/+$/, '')}${entry.share_url || `/leaderboard/bench/${entry.id}`}`
  const rankBit = entry.rank ? `Rank #${entry.rank} on Hanzo` : 'Hanzo Open Network'
  const tierBit = trustTierLabel(entry.trust_tier)
  return `${rankBit} · ${entry.tok_per_sec.toFixed(1)} tok/s (${entry.ttft_ms.toFixed(0)}ms TTFT) on ${entry.gpu_name} (${entry.gpu_arch}) running ${entry.model} [${entry.quant}] · ${tierBit} — ${url}`
}
