/**
 * Unified typed client for Hierarchical Memory (HMEM) Programmable Memory Banks (`.hmem`).
 *
 * Talks cleanly to BOTH:
 * - Cloud Registry (`https://api.hanzo.ai/v1/memory/banks`) and GPU training queue
 *   (`POST /v1/workflow/namespaces/gpu-jobs/activities`).
 * - Local Hanzo Desktop Engine (`http://127.0.0.1:36900/v1/memory/banks` via embedded `hanzod`),
 *   plus live A/B mastery & zero-forgetting probing (`POST /v1/chat/completions` base vs
 *   `memory_banks: [bankId]`).
 *
 * Zero UI or React Native imports — safe in browsers, Tauri WebView, and Node.
 */

import { api } from '../lib/api'
import { bearer, org } from '../lib/session'

export const DEFAULT_LOCAL_MEMORY_ENGINE_URL = 'http://127.0.0.1:36900'
export const LOCAL_MEMORY_ENGINE_STORAGE_KEY = 'hanzo.memory.engine.url'
export const GPU_JOBS_NAMESPACE = 'gpu-jobs'
export const HANZO_MEMORY_MARKET_URL = 'https://hanzo.network/memory'

export const HMEM_MAGIC_ASCII = 'HMEM'
export const HMEM_MAGIC_BYTES = [0x48, 0x4d, 0x45, 0x4d] as const
export const HMEM_VERSION = 1
export const HMEM_HEADER_BYTES = 16
/** Upper bound on a single `.hmem` payload (512 MiB), matching `hanzo-engine`. */
export const MAX_HMEM_PAYLOAD_BYTES = 512 * 1024 * 1024

export const MEMORY_DOMAIN_SLUGS = [
  'science.physics',
  'science.chemistry',
  'science.biology',
  'math.formal',
  'coding.swe',
  'medicine',
  'law',
  'economics',
] as const

export type MemoryDomainSlug = (typeof MEMORY_DOMAIN_SLUGS)[number]

export const MEMORY_QUANTIZATIONS = ['int4', 'int8', 'f32'] as const
export type MemoryQuantization = (typeof MEMORY_QUANTIZATIONS)[number]

export const MEMORY_LICENSES = [
  'apache-2.0',
  'cc-by-4.0',
  'mit',
  'cc0-1.0',
  'proprietary',
] as const

export const MEMORY_PUBLIC_LICENSES = ['apache-2.0', 'cc-by-4.0', 'mit', 'cc0-1.0'] as const

export const MEMORY_VISIBILITY_MODES = ['private', 'org', 'public', 'market'] as const
export type MemoryVisibilityMode = (typeof MEMORY_VISIBILITY_MODES)[number]

export type MemoryEncryptionEnvelope = 'none' | 'iam-pq-wrap' | 'poai-enclave'

export const MAX_RESALE_ROYALTY_PCT = 10
export const MAX_RESALE_ROYALTY_BPS = 1000
export const MEMORY_RESALE_ROYALTY_PRESETS = [0, 2.5, 5, 7.5, 10] as const

export const MEMORY_PRICING_MODES = ['free', 'metered', 'license'] as const
export type MemoryPricingMode = (typeof MEMORY_PRICING_MODES)[number]

/**
 * Convert a creator secondary resale royalty percentage (`0–10%`) to basis points (`0–1000`).
 * Throws `MemoryApiError` if out of range or non-finite.
 */
export function resaleRoyaltyPctToBps(pct: number): number {
  if (!Number.isFinite(pct) || pct < 0 || pct > MAX_RESALE_ROYALTY_PCT) {
    throw new MemoryApiError(
      `Secondary creator resale royalty must be between 0% and ${MAX_RESALE_ROYALTY_PCT}%`,
      400,
      'invalid_resale_royalty',
    )
  }
  return Math.round(pct * 100)
}

export const MEMORY_REVENUE_SPLIT = {
  creator: 80,
  validator: 15,
  protocol: 5,
} as const

export const MEMORY_TABS = ['discover', 'mounted', 'create', 'test', 'research'] as const
export type MemoryTab = (typeof MEMORY_TABS)[number]

export const MEMORY_TAB_LABELS: Record<MemoryTab, string> = {
  discover: 'Discover & Trade',
  mounted: 'Mounted (Local & Cloud)',
  create: 'Create & Train',
  test: 'Test & Mastery',
  research: 'Open Research',
}

export function parseMemoryTab(pathname: string, search = ''): MemoryTab {
  const clean = pathname.replace(/\/+$/, '')
  const rest = clean.startsWith('/memory/') ? clean.slice('/memory/'.length).split('/')[0]?.toLowerCase() : ''
  if (rest && (MEMORY_TABS as readonly string[]).includes(rest)) {
    return rest as MemoryTab
  }
  if (search) {
    try {
      const sp = new URLSearchParams(search)
      const q = sp.get('tab')?.toLowerCase() ?? ''
      if ((MEMORY_TABS as readonly string[]).includes(q)) return q as MemoryTab
    } catch {
      /* ignore invalid search string */
    }
  }
  return 'discover'
}

export function memoryTabPath(tab: MemoryTab): string {
  return tab === 'discover' ? '/memory' : `/memory/${tab}`
}

// ── Shared Types ──────────────────────────────────────────────────────────────

export interface MemoryRequestContext {
  /** Override cloud API base URL (defaults to `api()` -> `https://api.hanzo.ai`). */
  baseUrl?: string
  /** Optional explicit bearer token (defaults to active IAM session token). */
  token?: string | null
  /** Optional explicit organization slug (defaults to active IAM org). */
  org?: string | null
  /** Optional abort signal. */
  signal?: AbortSignal
  /** Injectable fetch implementation for tests. */
  fetchImpl?: typeof fetch
  /** Extra HTTP headers. */
  headers?: Record<string, string>
}

export interface LocalMemoryOptions {
  /** Optional admin bearer token required by fail-closed local mutation endpoints. */
  adminToken?: string | null
  /** Optional request timeout in milliseconds. */
  timeoutMs?: number
  /** Optional abort signal. */
  signal?: AbortSignal
  /** Injectable fetch implementation for tests. */
  fetchImpl?: typeof fetch
  /** Extra HTTP headers. */
  headers?: Record<string, string>
}

export class MemoryApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly details?: unknown

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.name = 'MemoryApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface HmemParsedMetadata {
  bank_id: string
  namespace: string
  version: number
  head_width: number
  quant: string
  sparse_rows: number
  symbol_entries: number
}

export interface HmemHeaderValidation {
  valid: boolean
  version?: number
  declaredPayloadBytes?: number
  totalBytes: number
  metadata?: HmemParsedMetadata
  error?: string
}

export interface MemoryBankRevenueSplit {
  creator: number
  validator: number
  protocol: number
}

export interface MemoryBankListing {
  id: string
  bank_id: string
  slug: string
  name: string
  description: string
  domain: string
  namespace: string
  version: number
  creator: string
  creator_org?: string
  quantization: string
  sparse_rows: number
  head_width: number
  size_bytes: number
  content_sha256: string
  decontam_proof_sha256: string
  qualification_status: string
  spdx_license: string
  visibility?: MemoryVisibilityMode
  sanitization_sha256?: string
  encryption_envelope?: MemoryEncryptionEnvelope
  pricing_mode: MemoryPricingMode | string
  price_per_call_usd: number | null
  license_price_usd: number | null
  price_per_call_ai?: number | null
  license_price_ai?: number | null
  buyout_price_ai?: number | null
  resale_royalty_bps?: number
  blind_metered_serving?: boolean
  revenue_split: MemoryBankRevenueSplit
  downloads: number
  calls: number
  base_model: string
  download_url?: string
  local_path?: string
  created_at?: string
  updated_at?: string
}

export interface ListBanksParams {
  q?: string
  domain?: string
  qualification_status?: string
  license?: string
  pricing_mode?: string
  limit?: number
  cursor?: string
}

export interface MemoryBankListResult {
  banks: MemoryBankListing[]
  total: number
  next_cursor?: string
}

export interface PublishBankInput {
  name: string
  domain: string
  description?: string
  namespace?: string
  bank_id?: string
  quantization: MemoryQuantization | string
  spdx_license: string
  visibility?: MemoryVisibilityMode
  sanitization_sha256?: string
  encryption_envelope?: MemoryEncryptionEnvelope
  pricing_mode: MemoryPricingMode
  price_per_call_usd?: number | null
  license_price_usd?: number | null
  price_per_call_ai?: number | null
  license_price_ai?: number | null
  buyout_price_ai?: number | null
  /** Secondary creator resale royalty on Market.sol in basis points (0–1000 = 0–10%). */
  resale_royalty_bps?: number
  /** Serve encrypted in PoAI enclave so buyers pay per-call without downloading weights. */
  blind_metered_serving?: boolean
  base_model?: string
  decontam_proof_sha256?: string
  content_sha256?: string
  artifact_url?: string
  /** Optional raw `.hmem` bytes validated fail-closed before upload. */
  hmem_bytes?: Uint8Array
  filename?: string
}

export interface PurchaseBankInput {
  mode: 'metered' | 'license'
  org?: string
  return_url?: string
}

export interface PurchaseBankResult {
  ok: boolean
  bank_id: string
  mode: string
  entitlement_id?: string
  checkout_url?: string
  metered_enabled?: boolean
  license_key?: string
  download_url?: string
}

export interface DownloadBankResult {
  bank_id: string
  filename: string
  content_sha256: string
  size_bytes: number
  url?: string
  bytes?: Uint8Array
  header?: HmemHeaderValidation
}

export interface MemoryBankEarningRow {
  bank_id: string
  name: string
  calls: number
  licenses: number
  gross_usd: number
  creator_usd: number
}

export interface MemoryEarningsSummary {
  total_usd: number
  pending_usd: number
  paid_usd: number
  total_calls: number
  total_licenses: number
  split: MemoryBankRevenueSplit
  by_bank: MemoryBankEarningRow[]
}

export interface QueueBankTrainingInput {
  name: string
  domain: string
  description?: string
  namespace?: string
  quantization: MemoryQuantization | string
  spdx_license: string
  visibility?: MemoryVisibilityMode
  sanitization_sha256?: string
  encryption_envelope?: MemoryEncryptionEnvelope
  pricing_mode: MemoryPricingMode
  price_per_call_usd?: number | null
  license_price_usd?: number | null
  price_per_call_ai?: number | null
  license_price_ai?: number | null
  buyout_price_ai?: number | null
  /** Secondary creator resale royalty on Market.sol in basis points (0–1000 = 0–10%). */
  resale_royalty_bps?: number
  /** Serve encrypted in PoAI enclave so buyers pay per-call without downloading weights. */
  blind_metered_serving?: boolean
  dataset_name: string
  dataset_sha256: string
  dataset_bytes: number
  dataset_format?: 'jsonl' | 'documents' | string
  dataset_uri?: string
  base_model?: string
  target_machine?: string
}

export interface QueuedMemoryTrainingJob {
  id: string
  workflow_id: string
  namespace: string
  queue: string
  status: string
  command: string
  domain: string
  dataset_sha256: string
  visibility?: MemoryVisibilityMode
  sanitization_sha256?: string
  created_at?: string
}

export interface LocalPrivateTrainingInput {
  name: string
  domain: string
  description?: string
  quantization: MemoryQuantization | string
  base_model?: string
  dataset_name: string
  dataset_sha256: string
  dataset_bytes: number
  dataset_format?: 'jsonl' | 'documents' | string
  sanitization_sha256?: string
}

export interface LocalPrivateTrainingResult {
  ok: boolean
  local_only: true
  engine_url: string
  job_id: string
  status: string
  command: string
  domain: string
  dataset_sha256: string
  sanitization_sha256?: string
  note?: string
}

export interface MountedLocalBank {
  bank_id: string
  namespace: string
  version: number
  head_width: number
  quant: string
  sparse_rows: number
  symbol_entries: number
  has_low_rank_delta: boolean
  estimated_bytes: number
  content_sha256: string
  domain?: string
  base_model?: string
}

export interface LocalMemoryBanksStatus {
  online: boolean
  engine_url: string
  model_id: string
  supported: boolean
  /** Monotone MVCC overlay revision (`mvcc_rev` / `overlay_rev`). */
  overlay_rev: number
  mvcc_rev: number
  active: boolean
  head_width: number
  ple_hash_fingerprint: string
  top_k_banks: number | null
  total_sparse_rows: number
  total_estimated_bytes: number
  content_digest_sha256: string
  banks: MountedLocalBank[]
  error?: string
}

export interface MountLocalBankInput {
  path: string
  model?: string
  bank_id?: string
  namespace?: string
}

export interface UnmountLocalBankInput {
  bank_id: string
  namespace?: string
  model?: string
}

export interface LocalMemoryMutationResult {
  ok: boolean
  model_id: string
  action: string
  overlay_rev: number
  mvcc_rev: number
  active_banks: number
  bank_id?: string
  namespace?: string
  bank?: MountedLocalBank
  removed: boolean
}

export interface MemoryUsageTelemetry {
  banks_requested?: string[]
  banks_activated?: string[]
  overlay_rev?: number
  mvcc_rev?: number
  sparse_rows_hit?: number
  total_lookups?: number
  hit_rate?: number
  metered_cost_usd?: number
  raw: Record<string, unknown>
}

export interface MemoryProbeRun {
  prompt: string
  model: string
  memory_banks: string[]
  content: string
  finish_reason: string | null
  latency_ms: number
  overlay_rev: number | null
  prompt_tokens: number | null
  completion_tokens: number | null
  total_tokens: number | null
  x_hanzo_memory_usage: MemoryUsageTelemetry | null
}

export interface MemoryProbeDiff {
  exact_match: boolean
  changed: boolean
  base_chars: number
  bank_chars: number
  added_words: string[]
  removed_words: string[]
}

export interface MemoryABProbeOptions extends LocalMemoryOptions {
  model?: string
  systemPrompt?: string
  temperature?: number
  maxTokens?: number
}

export interface MemoryABProbeResult {
  engine_url: string
  prompt: string
  bank_id: string
  base: MemoryProbeRun
  with_bank: MemoryProbeRun
  overlay_rev: number | null
  x_hanzo_memory_usage: MemoryUsageTelemetry | null
  diff: MemoryProbeDiff
}

export interface MasteryComparisonResult {
  domain: MemoryABProbeResult
  control: MemoryABProbeResult | null
  transfer_detected: boolean
  zero_drift_verified: boolean | null
}

// ── Internal Parsing Helpers ──────────────────────────────────────────────────

function trimSlash(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

function asObj(val: unknown): Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : {}
}

function asArr(val: unknown): unknown[] {
  return Array.isArray(val) ? val : []
}

function asStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback
}

function asNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val)
    if (Number.isFinite(n)) return n
  }
  return fallback
}

function asOptNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val)
    if (Number.isFinite(n)) return n
  }
  return null
}

function buildQuery(params?: Record<string, string | number | boolean | null | undefined>): string {
  if (!params) return ''
  const pairs: string[] = []
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
  }
  return pairs.length > 0 ? `?${pairs.join('&')}` : ''
}

function extractErrorMessage(parsed: unknown, fallback: string): { message: string; code?: string } {
  const obj = asObj(parsed)
  const nested = asObj(obj.error)
  const message =
    (typeof obj.error === 'string' && obj.error) ||
    (typeof nested.message === 'string' && nested.message) ||
    (typeof obj.detail === 'string' && obj.detail) ||
    (typeof obj.message === 'string' && obj.message) ||
    fallback
  const code =
    (typeof nested.type === 'string' && nested.type) ||
    (typeof nested.code === 'string' && nested.code) ||
    (typeof obj.code === 'string' && obj.code) ||
    undefined
  return { message, code }
}

function cloudHeaders(ctx: MemoryRequestContext, json: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  const tok = ctx.token !== undefined ? ctx.token : bearer()
  if (tok) headers.Authorization = `Bearer ${tok}`
  const activeOrg = ctx.org !== undefined ? ctx.org : org()
  if (activeOrg) headers['X-Org-Id'] = activeOrg
  if (json) headers['Content-Type'] = 'application/json'
  if (ctx.headers) Object.assign(headers, ctx.headers)
  return headers
}

function localHeaders(opts: LocalMemoryOptions, json: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  if (opts.adminToken && opts.adminToken.trim()) {
    const tok = opts.adminToken.trim()
    headers.Authorization = `Bearer ${tok}`
    headers['X-Hanzo-Admin-Token'] = tok
  }
  if (json) headers['Content-Type'] = 'application/json'
  if (opts.headers) Object.assign(headers, opts.headers)
  return headers
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch | undefined,
  timeoutMs?: number,
): Promise<Response> {
  const fn = fetchImpl ?? globalThis.fetch
  if (typeof fn !== 'function') {
    throw new MemoryApiError('fetch is unavailable in this environment', 0, 'no_fetch')
  }
  if (!timeoutMs || timeoutMs <= 0) {
    return fn(url, init)
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const ext = init.signal
  const onAbort = () => controller.abort()
  if (ext) {
    if (ext.aborted) {
      clearTimeout(timer)
      controller.abort()
    } else {
      ext.addEventListener('abort', onAbort, { once: true })
    }
  }
  try {
    return await fn(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
    if (ext) ext.removeEventListener('abort', onAbort)
  }
}

async function requestCloudJson<T>(
  path: string,
  init: RequestInit & { query?: Record<string, string | number | boolean | null | undefined> } = {},
  ctx: MemoryRequestContext = {},
): Promise<T> {
  const { query, ...fetchInit } = init
  const base = trimSlash(ctx.baseUrl ?? api())
  const url = `${base}${path}${buildQuery(query)}`
  const hasBody = fetchInit.body !== undefined && fetchInit.body !== null
  const res = await fetchWithTimeout(
    url,
    {
      cache: 'no-store',
      ...fetchInit,
      headers: cloudHeaders(ctx, hasBody),
      signal: ctx.signal ?? fetchInit.signal,
    },
    ctx.fetchImpl,
  )
  if (res.status === 204) return {} as T
  const text = await res.text()
  let parsed: unknown = {}
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = { error: text.slice(0, 300) }
    }
  }
  if (!res.ok) {
    const err = extractErrorMessage(parsed, `HTTP ${res.status} (${fetchInit.method ?? 'GET'} ${path})`)
    throw new MemoryApiError(err.message, res.status, err.code, parsed)
  }
  return parsed as T
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64')
  }
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

// ── Fail-Closed `.hmem` Binary Framing & Web Crypto SHA-256 ───────────────────

/**
 * Compute lowercase hex SHA-256 using Web Crypto (`crypto.subtle`), supported in
 * browsers, Tauri WebView, and Node 22+.
 */
export async function sha256Hex(input: Uint8Array | ArrayBuffer | string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error('Web Crypto subtle.digest is unavailable in this environment')
  }
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input)
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const digest = await subtle.digest('SHA-256', copy.buffer)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Construct a canonical v1 `.hmem` binary buffer (`HMEM` + u32 LE version + u64 LE length + UTF-8 JSON).
 */
export function buildHmemBinary(payload: Record<string, unknown>): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload))
  const out = new Uint8Array(HMEM_HEADER_BYTES + jsonBytes.byteLength)
  out[0] = HMEM_MAGIC_BYTES[0]
  out[1] = HMEM_MAGIC_BYTES[1]
  out[2] = HMEM_MAGIC_BYTES[2]
  out[3] = HMEM_MAGIC_BYTES[3]
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength)
  view.setUint32(4, HMEM_VERSION, true)
  view.setUint32(8, jsonBytes.byteLength >>> 0, true)
  view.setUint32(12, Math.floor(jsonBytes.byteLength / 0x1_0000_0000), true)
  out.set(jsonBytes, HMEM_HEADER_BYTES)
  return out
}

/**
 * Fail-closed validation of a `.hmem` binary header (and optional JSON payload metadata)
 * matching `hanzo-engine/src/memory/mod.rs` (`HMEM` magic, version 1, u64 LE payload length).
 */
export function validateHmemHeader(
  bytes: Uint8Array,
  options: { maxPayloadBytes?: number; parseMetadata?: boolean } = {},
): HmemHeaderValidation {
  const totalBytes = bytes.byteLength
  const maxPayload = options.maxPayloadBytes ?? MAX_HMEM_PAYLOAD_BYTES
  if (totalBytes < HMEM_HEADER_BYTES) {
    return {
      valid: false,
      totalBytes,
      error: `Truncated .hmem header: expected at least ${HMEM_HEADER_BYTES} bytes, got ${totalBytes}`,
    }
  }

  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== HMEM_MAGIC_BYTES[i]) {
      return {
        valid: false,
        totalBytes,
        error: `Invalid .hmem magic bytes (expected "${HMEM_MAGIC_ASCII}")`,
      }
    }
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const version = view.getUint32(4, true)
  if (version !== HMEM_VERSION) {
    return {
      valid: false,
      version,
      totalBytes,
      error: `Unsupported .hmem version ${version} (expected ${HMEM_VERSION})`,
    }
  }

  const lenLow = view.getUint32(8, true)
  const lenHigh = view.getUint32(12, true)
  if (lenHigh > 0) {
    return {
      valid: false,
      version,
      totalBytes,
      error: `Declared .hmem payload length exceeds 4 GiB limit (high32=${lenHigh})`,
    }
  }
  const declaredPayloadBytes = lenLow
  if (declaredPayloadBytes === 0) {
    return {
      valid: false,
      version,
      declaredPayloadBytes,
      totalBytes,
      error: 'Declared .hmem payload length is 0 bytes',
    }
  }
  if (declaredPayloadBytes > maxPayload) {
    return {
      valid: false,
      version,
      declaredPayloadBytes,
      totalBytes,
      error: `Declared .hmem payload (${declaredPayloadBytes} bytes) exceeds maximum limit (${maxPayload} bytes)`,
    }
  }
  if (HMEM_HEADER_BYTES + declaredPayloadBytes > totalBytes) {
    return {
      valid: false,
      version,
      declaredPayloadBytes,
      totalBytes,
      error: `Truncated .hmem payload: declared ${declaredPayloadBytes} bytes but file only has ${totalBytes - HMEM_HEADER_BYTES} payload bytes`,
    }
  }

  if (options.parseMetadata === false) {
    return { valid: true, version, declaredPayloadBytes, totalBytes }
  }

  try {
    const jsonSlice = bytes.subarray(HMEM_HEADER_BYTES, HMEM_HEADER_BYTES + declaredPayloadBytes)
    const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(jsonSlice)) as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {
        valid: false,
        version,
        declaredPayloadBytes,
        totalBytes,
        error: '.hmem payload must be a JSON object',
      }
    }
    const obj = raw as Record<string, unknown>
    const bank_id = asStr(obj.bank_id)
    if (!bank_id) {
      return {
        valid: false,
        version,
        declaredPayloadBytes,
        totalBytes,
        error: '.hmem payload is missing required non-empty "bank_id"',
      }
    }
    const head_width = asNum(obj.head_width, 0)
    if (!Number.isInteger(head_width) || head_width <= 0) {
      return {
        valid: false,
        version,
        declaredPayloadBytes,
        totalBytes,
        error: '.hmem payload has invalid "head_width" (must be a positive integer)',
      }
    }
    const quantRaw = asStr(obj.quant || obj.quantization)
    const quantNorm = quantRaw.toLowerCase()
    if (quantNorm !== 'f32' && quantNorm !== 'int8' && quantNorm !== 'int4') {
      return {
        valid: false,
        version,
        declaredPayloadBytes,
        totalBytes,
        error: `.hmem payload has unsupported quantization "${quantRaw}" (expected f32, int8, or int4)`,
      }
    }
    const rowsObj = asObj(obj.rows)
    const symObj = asObj(obj.symbol_index)
    return {
      valid: true,
      version,
      declaredPayloadBytes,
      totalBytes,
      metadata: {
        bank_id,
        namespace: asStr(obj.namespace, 'default'),
        version: asNum(obj.version, 1),
        head_width,
        quant: quantNorm,
        sparse_rows: Array.isArray(obj.rows) ? obj.rows.length : Object.keys(rowsObj).length,
        symbol_entries: Array.isArray(obj.symbol_index) ? obj.symbol_index.length : Object.keys(symObj).length,
      },
    }
  } catch (err) {
    return {
      valid: false,
      version,
      declaredPayloadBytes,
      totalBytes,
      error: `Malformed .hmem JSON payload: ${err instanceof Error ? err.message : String(err)}`,
    }
  }
}

// ── Normalizers ───────────────────────────────────────────────────────────────

function normalizeRevenueSplit(raw: unknown): MemoryBankRevenueSplit {
  const obj = asObj(raw)
  const creator = asNum(obj.creator, MEMORY_REVENUE_SPLIT.creator)
  const validator = asNum(obj.validator, MEMORY_REVENUE_SPLIT.validator)
  const protocol = asNum(obj.protocol, MEMORY_REVENUE_SPLIT.protocol)
  return { creator, validator, protocol }
}

export function normalizeBankListing(raw: unknown): MemoryBankListing {
  const r = asObj(raw)
  const bank_id = asStr(r.bank_id || r.id || r.slug)
  const id = asStr(r.id || r.bank_id || r.slug)
  const slug = asStr(r.slug || r.bank_id || r.id)
  const quantRaw = asStr(r.quantization || r.quant, 'int4').toLowerCase()
  const pricingRaw = asStr(r.pricing_mode || r.pricing, 'free').toLowerCase()
  return {
    id,
    bank_id,
    slug,
    name: asStr(r.name || r.title, bank_id || 'Untitled Bank'),
    description: asStr(r.description || r.summary),
    domain: asStr(r.domain || r.domain_slug, 'general'),
    namespace: asStr(r.namespace, 'public'),
    version: asNum(r.version, 1),
    creator: asStr(r.creator || r.author || r.owner, 'unknown'),
    creator_org: asStr(r.creator_org || r.org) || undefined,
    quantization: quantRaw,
    sparse_rows: asNum(r.sparse_rows ?? r.rows ?? r.row_count, 0),
    head_width: asNum(r.head_width, 0),
    size_bytes: asNum(r.size_bytes ?? r.estimated_bytes ?? r.bytes, 0),
    content_sha256: asStr(r.content_sha256 || r.sha256),
    decontam_proof_sha256: asStr(r.decontam_proof_sha256 || r.decontam_sha256),
    qualification_status: asStr(r.qualification_status || r.status, 'pending').toLowerCase(),
    spdx_license: asStr(r.spdx_license || r.license, 'apache-2.0'),
    visibility: (MEMORY_VISIBILITY_MODES as readonly string[]).includes(asStr(r.visibility).toLowerCase())
      ? (asStr(r.visibility).toLowerCase() as MemoryVisibilityMode)
      : undefined,
    sanitization_sha256: asStr(r.sanitization_sha256) || undefined,
    encryption_envelope: (['none', 'iam-pq-wrap', 'poai-enclave'] as const).includes(
      asStr(r.encryption_envelope) as MemoryEncryptionEnvelope,
    )
      ? (asStr(r.encryption_envelope) as MemoryEncryptionEnvelope)
      : undefined,
    pricing_mode: pricingRaw,
    price_per_call_usd: asOptNum(r.price_per_call_usd ?? r.metered_price_usd),
    license_price_usd: asOptNum(r.license_price_usd),
    price_per_call_ai: asOptNum(r.price_per_call_ai),
    license_price_ai: asOptNum(r.license_price_ai),
    buyout_price_ai: asOptNum(r.buyout_price_ai),
    resale_royalty_bps: asOptNum(r.resale_royalty_bps) ?? undefined,
    blind_metered_serving:
      typeof r.blind_metered_serving === 'boolean' ? r.blind_metered_serving : undefined,
    revenue_split: normalizeRevenueSplit(r.revenue_split),
    downloads: asNum(r.downloads, 0),
    calls: asNum(r.calls ?? r.metered_calls, 0),
    base_model: asStr(r.base_model || r.model_id, 'zen7'),
    download_url: asStr(r.download_url) || undefined,
    local_path: asStr(r.local_path) || undefined,
    created_at: asStr(r.created_at) || undefined,
    updated_at: asStr(r.updated_at) || undefined,
  }
}

export function normalizeMountedLocalBank(raw: unknown): MountedLocalBank {
  const r = asObj(raw)
  const prov = asObj(r.provenance)
  return {
    bank_id: asStr(r.bank_id || r.id),
    namespace: asStr(r.namespace, 'default'),
    version: asNum(r.version, 1),
    head_width: asNum(r.head_width, 0),
    quant: asStr(r.quant || r.quantization, 'int4').toLowerCase(),
    sparse_rows: asNum(r.sparse_rows ?? r.rows, 0),
    symbol_entries: asNum(r.symbol_entries, 0),
    has_low_rank_delta: Boolean(r.has_low_rank_delta),
    estimated_bytes: asNum(r.estimated_bytes ?? r.size_bytes, 0),
    content_sha256: asStr(r.content_sha256 || r.sha256),
    domain: asStr(r.domain || prov.domain) || undefined,
    base_model: asStr(r.base_model || prov.base_model) || undefined,
  }
}

function normalizeMemoryUsage(raw: unknown): MemoryUsageTelemetry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  return {
    banks_requested: Array.isArray(r.banks_requested) ? r.banks_requested.map(String) : undefined,
    banks_activated: Array.isArray(r.banks_activated)
      ? r.banks_activated.map(String)
      : Array.isArray(r.active_banks)
        ? r.active_banks.map(String)
        : undefined,
    overlay_rev: asOptNum(r.overlay_rev ?? r.mvcc_rev) ?? undefined,
    mvcc_rev: asOptNum(r.mvcc_rev ?? r.overlay_rev) ?? undefined,
    sparse_rows_hit: asOptNum(r.sparse_rows_hit ?? r.rows_hit) ?? undefined,
    total_lookups: asOptNum(r.total_lookups ?? r.lookups) ?? undefined,
    hit_rate: asOptNum(r.hit_rate) ?? undefined,
    metered_cost_usd: asOptNum(r.metered_cost_usd ?? r.cost_usd) ?? undefined,
    raw: r,
  }
}

// ── Cloud Registry API (`https://api.hanzo.ai/v1/memory/banks`) ───────────────

export async function listBanks(
  params: ListBanksParams = {},
  ctx: MemoryRequestContext = {},
): Promise<MemoryBankListResult> {
  const data = await requestCloudJson<unknown>(
    '/v1/memory/banks',
    {
      method: 'GET',
      query: {
        q: params.q,
        domain: params.domain,
        qualification_status: params.qualification_status,
        license: params.license,
        pricing_mode: params.pricing_mode,
        limit: params.limit,
        cursor: params.cursor,
      },
    },
    ctx,
  )
  const obj = asObj(data)
  const rawList = Array.isArray(data)
    ? data
    : Array.isArray(obj.banks)
      ? obj.banks
      : Array.isArray(obj.data)
        ? obj.data
        : Array.isArray(obj.items)
          ? obj.items
          : []
  const banks = rawList.map(normalizeBankListing).filter((b) => b.bank_id.length > 0)
  return {
    banks,
    total: asNum(obj.total, banks.length),
    next_cursor: asStr(obj.next_cursor || obj.next) || undefined,
  }
}

export async function publishBank(
  input: PublishBankInput,
  ctx: MemoryRequestContext = {},
): Promise<MemoryBankListing> {
  if (input.visibility === 'private') {
    throw new MemoryApiError(
      'Private (Local Only) memory banks stay on local hanzod (:36900) and cannot be uploaded to cloud',
      400,
      'private_local_only',
    )
  }
  if (
    input.resale_royalty_bps !== undefined &&
    (!Number.isInteger(input.resale_royalty_bps) ||
      input.resale_royalty_bps < 0 ||
      input.resale_royalty_bps > MAX_RESALE_ROYALTY_BPS)
  ) {
    throw new MemoryApiError(
      `Secondary creator resale royalty must be between 0 and ${MAX_RESALE_ROYALTY_BPS} bps (0–${MAX_RESALE_ROYALTY_PCT}%)`,
      400,
      'invalid_resale_royalty',
    )
  }

  let contentSha = input.content_sha256?.trim() ?? ''
  let hmemBase64: string | undefined
  let parsedMeta: HmemParsedMetadata | undefined

  if (input.hmem_bytes) {
    const check = validateHmemHeader(input.hmem_bytes)
    if (!check.valid) {
      throw new MemoryApiError(check.error ?? 'Invalid .hmem binary header', 400, 'invalid_hmem_header')
    }
    parsedMeta = check.metadata
    if (!contentSha) {
      contentSha = await sha256Hex(input.hmem_bytes)
    }
    hmemBase64 = bytesToBase64(input.hmem_bytes)
  }

  const body: Record<string, unknown> = {
    name: input.name.trim(),
    domain: input.domain.trim(),
    description: input.description?.trim() ?? '',
    namespace: input.namespace?.trim() || parsedMeta?.namespace || 'public',
    bank_id: input.bank_id?.trim() || parsedMeta?.bank_id || undefined,
    quantization: (input.quantization || parsedMeta?.quant || 'int4').toLowerCase(),
    spdx_license: input.spdx_license.trim(),
    visibility: input.visibility,
    sanitization_sha256: input.sanitization_sha256?.trim() || undefined,
    encryption_envelope: input.encryption_envelope,
    pricing_mode: input.pricing_mode,
    price_per_call_usd: input.pricing_mode === 'metered' ? (input.price_per_call_usd ?? 0) : null,
    license_price_usd: input.pricing_mode === 'license' ? (input.license_price_usd ?? 0) : null,
    price_per_call_ai: input.price_per_call_ai ?? undefined,
    license_price_ai: input.license_price_ai ?? undefined,
    buyout_price_ai: input.buyout_price_ai ?? undefined,
    resale_royalty_bps: input.resale_royalty_bps,
    blind_metered_serving: input.blind_metered_serving,
    revenue_split: MEMORY_REVENUE_SPLIT,
    base_model: input.base_model?.trim() || 'zen7',
    decontam_proof_sha256: input.decontam_proof_sha256?.trim() || undefined,
    content_sha256: contentSha || undefined,
    artifact_url: input.artifact_url?.trim() || undefined,
    filename: input.filename?.trim() || undefined,
    size_bytes: input.hmem_bytes?.byteLength,
    sparse_rows: parsedMeta?.sparse_rows,
    head_width: parsedMeta?.head_width,
    hmem_base64: hmemBase64,
  }

  const out = await requestCloudJson<unknown>(
    '/v1/memory/banks',
    { method: 'POST', body: JSON.stringify(body) },
    ctx,
  )
  const obj = asObj(out)
  return normalizeBankListing(obj.bank ?? obj.data ?? out)
}

export async function purchaseBank(
  bankId: string,
  input: PurchaseBankInput = { mode: 'metered' },
  ctx: MemoryRequestContext = {},
): Promise<PurchaseBankResult> {
  const id = bankId.trim()
  if (!id) throw new MemoryApiError('bankId is required', 400, 'invalid_bank_id')
  const out = await requestCloudJson<unknown>(
    `/v1/memory/banks/${encodeURIComponent(id)}/purchase`,
    { method: 'POST', body: JSON.stringify(input) },
    ctx,
  )
  const r = asObj(out)
  return {
    ok: r.ok !== false,
    bank_id: asStr(r.bank_id, id),
    mode: asStr(r.mode, input.mode),
    entitlement_id: asStr(r.entitlement_id || r.id) || undefined,
    checkout_url: asStr(r.checkout_url || r.url) || undefined,
    metered_enabled: typeof r.metered_enabled === 'boolean' ? r.metered_enabled : undefined,
    license_key: asStr(r.license_key) || undefined,
    download_url: asStr(r.download_url) || undefined,
  }
}

export async function downloadBank(
  bankId: string,
  ctx: MemoryRequestContext = {},
): Promise<DownloadBankResult> {
  const id = bankId.trim()
  if (!id) throw new MemoryApiError('bankId is required', 400, 'invalid_bank_id')
  const base = trimSlash(ctx.baseUrl ?? api())
  const url = `${base}/v1/memory/banks/${encodeURIComponent(id)}/download`
  const res = await fetchWithTimeout(
    url,
    {
      method: 'GET',
      cache: 'no-store',
      headers: cloudHeaders(ctx, false),
      signal: ctx.signal,
    },
    ctx.fetchImpl,
  )

  const contentType = (res.headers.get('content-type') ?? '').toLowerCase()
  if (!res.ok) {
    const text = await res.text()
    let parsed: unknown = {}
    try {
      parsed = text ? JSON.parse(text) : {}
    } catch {
      parsed = { error: text }
    }
    const err = extractErrorMessage(parsed, `Download failed (HTTP ${res.status})`)
    throw new MemoryApiError(err.message, res.status, err.code, parsed)
  }

  if (contentType.includes('application/json')) {
    const raw = asObj(await res.json())
    return {
      bank_id: asStr(raw.bank_id, id),
      filename: asStr(raw.filename, `${id}.hmem`),
      content_sha256: asStr(raw.content_sha256 || raw.sha256),
      size_bytes: asNum(raw.size_bytes, 0),
      url: asStr(raw.download_url || raw.url) || undefined,
    }
  }

  const buf = new Uint8Array(await res.arrayBuffer())
  const header = validateHmemHeader(buf)
  if (!header.valid) {
    throw new MemoryApiError(
      header.error ?? 'Downloaded artifact failed .hmem header validation',
      422,
      'invalid_hmem_header',
    )
  }
  const digest = await sha256Hex(buf)
  const expectedSha = res.headers.get('x-hanzo-content-sha256')?.trim().toLowerCase()
  if (expectedSha && expectedSha !== digest) {
    throw new MemoryApiError(
      `SHA-256 mismatch on downloaded .hmem (expected ${expectedSha}, got ${digest})`,
      422,
      'sha256_mismatch',
    )
  }
  return {
    bank_id: header.metadata?.bank_id ?? id,
    filename: `${header.metadata?.bank_id ?? id}.hmem`,
    content_sha256: digest,
    size_bytes: buf.byteLength,
    bytes: buf,
    header,
  }
}

export async function getEarnings(ctx: MemoryRequestContext = {}): Promise<MemoryEarningsSummary> {
  const out = await requestCloudJson<unknown>('/v1/memory/banks/earnings', { method: 'GET' }, ctx)
  const r = asObj(out)
  const rows = asArr(r.by_bank ?? r.banks ?? r.items).map((item): MemoryBankEarningRow => {
    const b = asObj(item)
    return {
      bank_id: asStr(b.bank_id || b.id),
      name: asStr(b.name, asStr(b.bank_id)),
      calls: asNum(b.calls, 0),
      licenses: asNum(b.licenses, 0),
      gross_usd: asNum(b.gross_usd, 0),
      creator_usd: asNum(b.creator_usd, 0),
    }
  })
  return {
    total_usd: asNum(r.total_usd ?? r.creator_total_usd, 0),
    pending_usd: asNum(r.pending_usd, 0),
    paid_usd: asNum(r.paid_usd, 0),
    total_calls: asNum(r.total_calls, 0),
    total_licenses: asNum(r.total_licenses, 0),
    split: normalizeRevenueSplit(r.revenue_split ?? r.split),
    by_bank: rows,
  }
}

/**
 * Queue cloud `.hmem` bank compilation via `POST /v1/workflow/namespaces/gpu-jobs/activities`
 * (`hanzo memory train` equivalent).
 */
export async function queueBankTraining(
  input: QueueBankTrainingInput,
  ctx: MemoryRequestContext = {},
): Promise<QueuedMemoryTrainingJob> {
  if (input.visibility === 'private') {
    throw new MemoryApiError(
      'Private (Local Only) training must stay on local hanzod (:36900) and never upload to cloud gpu-jobs',
      400,
      'private_local_only',
    )
  }
  if (
    input.resale_royalty_bps !== undefined &&
    (!Number.isInteger(input.resale_royalty_bps) ||
      input.resale_royalty_bps < 0 ||
      input.resale_royalty_bps > MAX_RESALE_ROYALTY_BPS)
  ) {
    throw new MemoryApiError(
      `Secondary creator resale royalty must be between 0 and ${MAX_RESALE_ROYALTY_BPS} bps (0–${MAX_RESALE_ROYALTY_PCT}%)`,
      400,
      'invalid_resale_royalty',
    )
  }
  if (!input.domain.trim()) {
    throw new MemoryApiError('Domain slug is required to queue memory bank training', 400, 'invalid_domain')
  }
  if (!input.dataset_sha256.trim()) {
    throw new MemoryApiError('Dataset SHA-256 is required before queueing training', 400, 'missing_sha256')
  }
  const payload = {
    name: 'memory.train',
    type: 'hanzo.memory.train',
    command: 'hanzo memory train',
    namespace: GPU_JOBS_NAMESPACE,
    task_queue: GPU_JOBS_NAMESPACE,
    input: {
      name: input.name.trim(),
      domain: input.domain.trim(),
      description: input.description?.trim() ?? '',
      namespace: input.namespace?.trim() || 'public',
      quantization: input.quantization.toLowerCase(),
      spdx_license: input.spdx_license.trim(),
      visibility: input.visibility,
      sanitization_sha256: input.sanitization_sha256?.trim() || undefined,
      encryption_envelope: input.encryption_envelope,
      pricing_mode: input.pricing_mode,
      price_per_call_usd: input.pricing_mode === 'metered' ? (input.price_per_call_usd ?? 0) : null,
      license_price_usd: input.pricing_mode === 'license' ? (input.license_price_usd ?? 0) : null,
      price_per_call_ai: input.price_per_call_ai ?? undefined,
      license_price_ai: input.license_price_ai ?? undefined,
      buyout_price_ai: input.buyout_price_ai ?? undefined,
      resale_royalty_bps: input.resale_royalty_bps,
      blind_metered_serving: input.blind_metered_serving,
      revenue_split: MEMORY_REVENUE_SPLIT,
      dataset_name: input.dataset_name.trim(),
      dataset_sha256: input.dataset_sha256.trim(),
      dataset_bytes: input.dataset_bytes,
      dataset_format: input.dataset_format ?? 'jsonl',
      dataset_uri: input.dataset_uri?.trim() || undefined,
      base_model: input.base_model?.trim() || 'zen7',
      target_machine: input.target_machine?.trim() || undefined,
    },
  }

  const out = await requestCloudJson<unknown>(
    `/v1/workflow/namespaces/${GPU_JOBS_NAMESPACE}/activities`,
    { method: 'POST', body: JSON.stringify(payload) },
    ctx,
  )
  const r = asObj(out)
  const id = asStr(r.id || r.activity_id || r.run_id || r.workflow_id)
  return {
    id,
    workflow_id: asStr(r.workflow_id || r.id, id),
    namespace: asStr(r.namespace, GPU_JOBS_NAMESPACE),
    queue: asStr(r.task_queue || r.queue, GPU_JOBS_NAMESPACE),
    status: asStr(r.status, 'queued'),
    command: 'hanzo memory train',
    domain: input.domain.trim(),
    dataset_sha256: input.dataset_sha256.trim(),
    visibility: input.visibility,
    sanitization_sha256: input.sanitization_sha256?.trim() || undefined,
    created_at: asStr(r.created_at) || undefined,
  }
}

/**
 * Queue 100% local private `.hmem` compilation on local Hanzo Desktop (`hanzod :36900`).
 * Never contacts cloud APIs; if the local daemon is offline or has not enabled `/v1/memory/train`,
 * returns a local-only receipt with the exact local CLI invocation and zero cloud upload.
 */
export async function queueLocalPrivateTraining(
  engineUrl: string,
  input: LocalPrivateTrainingInput,
  opts: LocalMemoryOptions = {},
): Promise<LocalPrivateTrainingResult> {
  const base = trimSlash(engineUrl)
  const domain = input.domain.trim()
  const datasetSha = input.dataset_sha256.trim()
  if (!domain) {
    throw new MemoryApiError('Domain slug is required for local private compilation', 400, 'invalid_domain')
  }
  if (!datasetSha) {
    throw new MemoryApiError('Dataset SHA-256 is required for local private compilation', 400, 'missing_sha256')
  }

  const cliCmd = `hanzo memory train --local --private --domain ${domain} --quant ${input.quantization.toLowerCase()} --base-model ${input.base_model?.trim() || 'zen7'} --input "${input.dataset_name.trim()}"`

  try {
    const res = await fetchWithTimeout(
      `${base}/v1/memory/train`,
      {
        method: 'POST',
        cache: 'no-store',
        headers: localHeaders(opts, true),
        body: JSON.stringify({
          visibility: 'private',
          local_only: true,
          name: input.name.trim(),
          domain,
          description: input.description?.trim() ?? '',
          quantization: input.quantization.toLowerCase(),
          base_model: input.base_model?.trim() || 'zen7',
          dataset_name: input.dataset_name.trim(),
          dataset_sha256: datasetSha,
          dataset_bytes: input.dataset_bytes,
          dataset_format: input.dataset_format ?? 'jsonl',
          sanitization_sha256: input.sanitization_sha256?.trim() || undefined,
        }),
        signal: opts.signal,
      },
      opts.fetchImpl,
      opts.timeoutMs ?? 5000,
    )
    if (res.ok) {
      const text = await res.text()
      const r = text ? asObj(JSON.parse(text)) : {}
      return {
        ok: true,
        local_only: true,
        engine_url: base,
        job_id: asStr(r.id || r.job_id, `local-${datasetSha.slice(0, 12)}`),
        status: asStr(r.status, 'queued_local'),
        command: cliCmd,
        domain,
        dataset_sha256: datasetSha,
        sanitization_sha256: input.sanitization_sha256?.trim() || undefined,
      }
    }
    return {
      ok: true,
      local_only: true,
      engine_url: base,
      job_id: `local-${datasetSha.slice(0, 12)}`,
      status: 'staged_local_only',
      command: cliCmd,
      domain,
      dataset_sha256: datasetSha,
      sanitization_sha256: input.sanitization_sha256?.trim() || undefined,
      note: `Local hanzod at ${base} returned HTTP ${res.status}; kept 100% local (0 bytes uploaded). Run the local command in Hanzo Desktop.`,
    }
  } catch {
    return {
      ok: true,
      local_only: true,
      engine_url: base,
      job_id: `local-${datasetSha.slice(0, 12)}`,
      status: 'staged_local_only',
      command: cliCmd,
      domain,
      dataset_sha256: datasetSha,
      sanitization_sha256: input.sanitization_sha256?.trim() || undefined,
      note: `Local hanzod at ${base} is offline; kept 100% local (0 bytes uploaded). Start Hanzo Desktop or run the local command.`,
    }
  }
}

// ── Local Hanzo Desktop Engine (`http://127.0.0.1:36900/v1/memory/banks`) ────

export function getLocalMemoryEngineUrl(override?: string): string {
  if (override && override.trim()) return trimSlash(override)
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage
    const stored = ls?.getItem(LOCAL_MEMORY_ENGINE_STORAGE_KEY)?.trim()
    if (stored) return trimSlash(stored)
  } catch {
    /* storage blocked */
  }
  return DEFAULT_LOCAL_MEMORY_ENGINE_URL
}

export function setLocalMemoryEngineUrl(url: string | null): void {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage
    if (!ls) return
    const cleaned = url ? trimSlash(url) : ''
    if (!cleaned) ls.removeItem(LOCAL_MEMORY_ENGINE_STORAGE_KEY)
    else ls.setItem(LOCAL_MEMORY_ENGINE_STORAGE_KEY, cleaned)
  } catch {
    /* ignore storage errors */
  }
}

export async function listMountedLocalBanks(
  engineUrl = getLocalMemoryEngineUrl(),
  opts: LocalMemoryOptions & { model?: string } = {},
): Promise<LocalMemoryBanksStatus> {
  const base = trimSlash(engineUrl)
  const url = `${base}/v1/memory/banks${buildQuery({ model: opts.model })}`
  try {
    const res = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        cache: 'no-store',
        headers: localHeaders(opts, false),
        signal: opts.signal,
      },
      opts.fetchImpl,
      opts.timeoutMs ?? 2500,
    )
    const text = await res.text()
    const parsed = text ? asObj(JSON.parse(text)) : {}
    if (!res.ok) {
      const err = extractErrorMessage(parsed, `HTTP ${res.status} querying local /v1/memory/banks`)
      return {
        online: true,
        engine_url: base,
        model_id: '',
        supported: false,
        overlay_rev: 0,
        mvcc_rev: 0,
        active: false,
        head_width: 0,
        ple_hash_fingerprint: '',
        top_k_banks: null,
        total_sparse_rows: 0,
        total_estimated_bytes: 0,
        content_digest_sha256: '',
        banks: [],
        error: err.message,
      }
    }
    const rev = asNum(parsed.overlay_rev ?? parsed.mvcc_rev, 0)
    const banks = asArr(parsed.banks ?? parsed.data).map(normalizeMountedLocalBank).filter((b) => b.bank_id.length > 0)
    return {
      online: true,
      engine_url: base,
      model_id: asStr(parsed.model_id),
      supported: parsed.supported !== false,
      overlay_rev: rev,
      mvcc_rev: rev,
      active: Boolean(parsed.active ?? banks.length > 0),
      head_width: asNum(parsed.head_width, 0),
      ple_hash_fingerprint: asStr(parsed.ple_hash_fingerprint),
      top_k_banks: asOptNum(parsed.top_k_banks),
      total_sparse_rows: asNum(
        parsed.total_sparse_rows,
        banks.reduce((sum, b) => sum + b.sparse_rows, 0),
      ),
      total_estimated_bytes: asNum(
        parsed.total_estimated_bytes,
        banks.reduce((sum, b) => sum + b.estimated_bytes, 0),
      ),
      content_digest_sha256: asStr(parsed.content_digest_sha256),
      banks,
    }
  } catch (err) {
    return {
      online: false,
      engine_url: base,
      model_id: '',
      supported: false,
      overlay_rev: 0,
      mvcc_rev: 0,
      active: false,
      head_width: 0,
      ple_hash_fingerprint: '',
      top_k_banks: null,
      total_sparse_rows: 0,
      total_estimated_bytes: 0,
      content_digest_sha256: '',
      banks: [],
      error: err instanceof Error ? err.message : `Unable to reach local engine at ${base}`,
    }
  }
}

async function mutateLocalBanks(
  engineUrl: string,
  endpoint: '/v1/memory/banks/mount' | '/v1/memory/banks/unmount' | '/v1/memory/banks/rollback',
  body: Record<string, unknown>,
  opts: LocalMemoryOptions = {},
): Promise<LocalMemoryMutationResult> {
  const base = trimSlash(engineUrl)
  const res = await fetchWithTimeout(
    `${base}${endpoint}`,
    {
      method: 'POST',
      cache: 'no-store',
      headers: localHeaders(opts, true),
      body: JSON.stringify(body),
      signal: opts.signal,
    },
    opts.fetchImpl,
    opts.timeoutMs ?? 15_000,
  )
  const text = await res.text()
  let parsed: unknown = {}
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = { error: text }
    }
  }
  if (!res.ok) {
    const err = extractErrorMessage(parsed, `HTTP ${res.status} (${endpoint})`)
    throw new MemoryApiError(err.message, res.status, err.code, parsed)
  }
  const r = asObj(parsed)
  const rev = asNum(r.overlay_rev ?? r.mvcc_rev, 0)
  return {
    ok: true,
    model_id: asStr(r.model_id),
    action: asStr(r.action, endpoint.split('/').pop() ?? 'mutate'),
    overlay_rev: rev,
    mvcc_rev: rev,
    active_banks: asNum(r.active_banks, 0),
    bank_id: asStr(r.bank_id) || undefined,
    namespace: asStr(r.namespace) || undefined,
    bank: r.bank && typeof r.bank === 'object' ? normalizeMountedLocalBank(r.bank) : undefined,
    removed: Boolean(r.removed),
  }
}

export async function mountLocalBank(
  engineUrl: string,
  input: MountLocalBankInput,
  opts: LocalMemoryOptions = {},
): Promise<LocalMemoryMutationResult> {
  const path = input.path.trim()
  if (!path) {
    throw new MemoryApiError('path must be a non-empty .hmem file path', 400, 'invalid_mount_path')
  }
  if (!path.toLowerCase().endsWith('.hmem')) {
    throw new MemoryApiError(`Refusing to mount "${path}": file must have .hmem extension`, 400, 'invalid_mount_path')
  }
  const body: Record<string, unknown> = { path }
  if (input.model?.trim()) body.model = input.model.trim()
  if (input.bank_id?.trim()) body.bank_id = input.bank_id.trim()
  if (input.namespace?.trim()) body.namespace = input.namespace.trim()
  return mutateLocalBanks(engineUrl, '/v1/memory/banks/mount', body, opts)
}

export async function unmountLocalBank(
  engineUrl: string,
  input: UnmountLocalBankInput,
  opts: LocalMemoryOptions = {},
): Promise<LocalMemoryMutationResult> {
  const bank_id = input.bank_id.trim()
  if (!bank_id) {
    throw new MemoryApiError('bank_id is required to unmount a memory bank', 400, 'invalid_bank_id')
  }
  const body: Record<string, unknown> = { bank_id }
  if (input.namespace?.trim()) body.namespace = input.namespace.trim()
  if (input.model?.trim()) body.model = input.model.trim()
  return mutateLocalBanks(engineUrl, '/v1/memory/banks/unmount', body, opts)
}

export async function rollbackLocalBanks(
  engineUrl: string,
  targetRev: number,
  opts: LocalMemoryOptions & { model?: string } = {},
): Promise<LocalMemoryMutationResult> {
  if (!Number.isInteger(targetRev) || targetRev < 0) {
    throw new MemoryApiError('target_rev must be a non-negative integer (0 = pure base E_0)', 400, 'invalid_target_rev')
  }
  const body: Record<string, unknown> = { target_rev: targetRev }
  if (opts.model?.trim()) body.model = opts.model.trim()
  return mutateLocalBanks(engineUrl, '/v1/memory/banks/rollback', body, opts)
}

// ── Live A/B Mastery & Zero-Forgetting Probe ──────────────────────────────────

function tokenizeWords(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean)
}

export function computeResponseDiff(baseText: string, bankText: string): MemoryProbeDiff {
  const normBase = baseText.trim()
  const normBank = bankText.trim()
  const exact_match = normBase === normBank
  const baseWords = new Set(tokenizeWords(normBase).map((w) => w.toLowerCase()))
  const bankWords = new Set(tokenizeWords(normBank).map((w) => w.toLowerCase()))
  const added_words: string[] = []
  const removed_words: string[] = []
  for (const w of bankWords) {
    if (!baseWords.has(w)) added_words.push(w)
  }
  for (const w of baseWords) {
    if (!bankWords.has(w)) removed_words.push(w)
  }
  return {
    exact_match,
    changed: !exact_match,
    base_chars: normBase.length,
    bank_chars: normBank.length,
    added_words: added_words.slice(0, 40),
    removed_words: removed_words.slice(0, 40),
  }
}

async function runSingleCompletion(
  engineUrl: string,
  prompt: string,
  memoryBanks: string[] | undefined,
  opts: MemoryABProbeOptions,
): Promise<MemoryProbeRun> {
  const base = trimSlash(engineUrl)
  const model = opts.model?.trim() || 'zen7'
  const messages: Array<{ role: 'system' | 'user'; content: string }> = []
  if (opts.systemPrompt?.trim()) {
    messages.push({ role: 'system', content: opts.systemPrompt.trim() })
  }
  messages.push({ role: 'user', content: prompt })

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: opts.temperature ?? 0,
    max_tokens: opts.maxTokens ?? 256,
    stream: false,
  }
  if (memoryBanks && memoryBanks.length > 0) {
    body.memory_banks = [...memoryBanks]
  }

  const started = Date.now()
  const res = await fetchWithTimeout(
    `${base}/v1/chat/completions`,
    {
      method: 'POST',
      cache: 'no-store',
      headers: localHeaders(opts, true),
      body: JSON.stringify(body),
      signal: opts.signal,
    },
    opts.fetchImpl,
    opts.timeoutMs ?? 60_000,
  )
  const latency_ms = Math.max(0, Date.now() - started)
  const text = await res.text()
  let parsed: unknown = {}
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = { error: text }
    }
  }
  if (!res.ok) {
    const err = extractErrorMessage(parsed, `Completion failed (HTTP ${res.status})`)
    throw new MemoryApiError(err.message, res.status, err.code, parsed)
  }

  const obj = asObj(parsed)
  const choices = asArr(obj.choices)
  const first = asObj(choices[0])
  const msg = asObj(first.message)
  const usage = asObj(obj.usage)
  const memUsage = normalizeMemoryUsage(obj.x_hanzo_memory_usage)
  const overlayRev =
    asOptNum(obj.overlay_rev ?? obj.mvcc_rev) ??
    memUsage?.overlay_rev ??
    memUsage?.mvcc_rev ??
    null

  return {
    prompt,
    model: asStr(obj.model, model),
    memory_banks: memoryBanks ? [...memoryBanks] : [],
    content: asStr(msg.content || first.text),
    finish_reason: asStr(first.finish_reason) || null,
    latency_ms,
    overlay_rev: overlayRev,
    prompt_tokens: asOptNum(usage.prompt_tokens),
    completion_tokens: asOptNum(usage.completion_tokens),
    total_tokens: asOptNum(usage.total_tokens),
    x_hanzo_memory_usage: memUsage,
  }
}

/**
 * Execute a deterministic live A/B comparison against a local or cloud Zen 7 engine:
 *   1. Base completion (no `memory_banks` attached — pure pretrained `E_0`).
 *   2. Memory-augmented completion (`memory_banks: [bankId]`).
 */
export async function runMemoryABProbe(
  engineUrl: string,
  prompt: string,
  bankId: string,
  opts: MemoryABProbeOptions = {},
): Promise<MemoryABProbeResult> {
  const cleanPrompt = prompt.trim()
  const cleanBank = bankId.trim()
  if (!cleanPrompt) {
    throw new MemoryApiError('Prompt is required for A/B probe', 400, 'invalid_prompt')
  }
  if (!cleanBank) {
    throw new MemoryApiError('bankId is required for A/B probe', 400, 'invalid_bank_id')
  }

  const base = await runSingleCompletion(engineUrl, cleanPrompt, undefined, opts)
  const with_bank = await runSingleCompletion(engineUrl, cleanPrompt, [cleanBank], opts)
  const diff = computeResponseDiff(base.content, with_bank.content)

  return {
    engine_url: trimSlash(engineUrl),
    prompt: cleanPrompt,
    bank_id: cleanBank,
    base,
    with_bank,
    overlay_rev: with_bank.overlay_rev ?? base.overlay_rev,
    x_hanzo_memory_usage: with_bank.x_hanzo_memory_usage,
    diff,
  }
}

/**
 * Run both a subject-domain prompt AND an optional unrelated control prompt to verify
 * subject mastery transfer with zero drift on unrelated prompts.
 */
export async function runMasteryAndControlProbe(
  engineUrl: string,
  domainPrompt: string,
  controlPrompt: string | null | undefined,
  bankId: string,
  opts: MemoryABProbeOptions = {},
): Promise<MasteryComparisonResult> {
  const domain = await runMemoryABProbe(engineUrl, domainPrompt, bankId, opts)
  const cleanControl = controlPrompt?.trim() ?? ''
  const control = cleanControl ? await runMemoryABProbe(engineUrl, cleanControl, bankId, opts) : null
  return {
    domain,
    control,
    transfer_detected: domain.diff.changed,
    zero_drift_verified: control ? control.diff.exact_match : null,
  }
}

export function formatMemoryBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GiB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${Math.round(bytes)} B`
}

export function shortDigest(sha: string, len = 12): string {
  const s = sha.trim()
  if (!s) return 'unverified'
  return s.length <= len ? s : `${s.slice(0, len)}…`
}
