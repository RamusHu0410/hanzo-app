/**
 * Zero-dependency universal TypeScript client for the single OS-wide `hanzod`
 * local AI node (`http://127.0.0.1:3690`).
 *
 * Shared across Hanzo Web, Desktop, Dev, Bot, Team, and IDE so every surface
 * speaks to the exact same model discovery cache, concurrent download queue,
 * multi-runtime federation, and OpenAI-compatible streaming chat endpoint.
 */

export const DEFAULT_HANZOD_URL = 'http://127.0.0.1:3690'
export const HANZOD_URL_STORAGE_KEY = 'hanzo.hanzod.url'

const DEFAULT_TIMEOUT_MS = 1800
const LOAD_TIMEOUT_MS = 30_000

export type NodeBrand = 'hanzo' | 'lux' | 'zoo'
export type NodeService = 'hanzod' | 'luxd' | 'zood'

export interface NodeChainEntry {
  key: string
  brand: string
  network: string
  network_id?: number
  chain_id: number
  mesh?: string
  aliases?: string[]
  quorum?: number
  committee_len?: number
  peers_connected?: number
  height?: number
}

export interface NodeChainHealth {
  mode?: string
  status?: string
  running: boolean
  brand?: string
  node_id?: string
  rpc?: string
  mesh?: string
  chain_count: number
  peers_connected: number
  peers_expected: number
  chains: NodeChainEntry[]
}

export interface NodeHealth {
  online: boolean
  ok: boolean
  base_url: string
  brand: NodeBrand
  service: NodeService
  brand_label: string
  version?: string
  chain?: NodeChainHealth
  error?: string
}

export interface NodeChainGroup {
  brand: string
  label: string
  chains: NodeChainEntry[]
}

export interface NodeRequestOptions {
  baseUrl?: string
  timeoutMs?: number
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  headers?: Record<string, string>
}

export interface NodeRuntime {
  id: string
  name: string
  default: boolean
  installed: boolean
  running: boolean
  url: string
  openai_url: string
  anthropic_url?: string | null
  models: string[]
  models_count: number
}

export interface NodeActiveModel {
  id: string
  runtime: string
  format: string
  model_type: string
  size_bytes: number
  loaded: boolean
  status: string
}

export interface NodeMemoryInfo {
  total_bytes: number
  used_bytes: number
  available_bytes: number
  wired_limit_bytes?: number
  engine_rss_bytes?: number
}

export interface NodeVersions {
  hanzod?: string
  hanzo_engine?: string | null
  hanzo_engine_binary?: string | null
  hanzo_engine_installed?: boolean
}

export interface NodeEndpoints {
  base_url: string
  openai: string
  openai_chat: string
  anthropic?: string
  anthropic_messages?: string
  engine_openai?: string
  models?: string
}

export interface NodePull {
  repo: string
  id: string
  file?: string | null
  state: 'queued' | 'pulling' | 'done' | 'failed' | 'cancelled' | 'idle'
  done: number
  total: number
  percent: number | null
  speed_bps?: number | null
  started_at?: number | null
  error?: string | null
}

export interface NodeModel {
  id: string
  repo?: string | null
  path?: string | null
  gguf_file?: string | null
  owned_by?: string
  format: string
  model_type: string
  architecture?: string | null
  quantization?: string | null
  size_bytes: number
  source: string
  store: string
  runtime: string
  loaded: boolean
  created?: number
}

export interface NodeStatus {
  online: boolean
  base_url: string
  status: 'running' | 'idle' | 'offline'
  engine_running: boolean
  active_runtime: string | null
  default_runtime: string
  active_model: string | null
  active_models: NodeActiveModel[]
  models_available: number
  uptime_seconds: number
  engine_uptime_seconds: number
  memory_bytes: number
  memory?: NodeMemoryInfo
  versions?: NodeVersions
  endpoints?: NodeEndpoints
  runtimes: NodeRuntime[]
  active_pulls: NodePull[]
  brand?: NodeBrand
  service?: NodeService
  brand_label?: string
  version?: string
  chain?: NodeChainHealth
  error?: string
}

export interface NodeRuntimesResult {
  online: boolean
  base_url: string
  default_runtime: string
  runtimes: NodeRuntime[]
  error?: string
}

export interface NodeModelsResult {
  online: boolean
  base_url: string
  models: NodeModel[]
  error?: string
}

export interface NodePullsResult {
  online: boolean
  base_url: string
  pulls: NodePull[]
  error?: string
}

export interface NodeActionResult<T = unknown> {
  ok: boolean
  online: boolean
  status?: number
  data?: T
  error?: string
}

export interface NodeChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
}

export interface NodeChatRequest {
  model: string
  messages: NodeChatMessage[]
  temperature?: number
  max_tokens?: number
  top_p?: number
  stop?: string | string[]
  stream?: boolean
}

export type NodeChatChunk =
  | { type: 'delta'; content: string; reasoning?: string; model?: string }
  | { type: 'usage'; prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
  | { type: 'done'; finish_reason?: string | null }
  | { type: 'error'; error: string; offline?: boolean; status?: number }

/** Canonical runtimes displayed across all Hanzo surfaces. */
export const CANONICAL_NODE_RUNTIMES: ReadonlyArray<{
  id: string
  label: string
  ports: string
  defaultUrl: string
}> = [
  { id: 'hanzo-engine', label: 'Hanzo Engine', ports: ':3690', defaultUrl: 'http://127.0.0.1:3690/v1/engine' },
  { id: 'omlx', label: 'oMLX', ports: ':8000', defaultUrl: 'http://127.0.0.1:8000' },
  { id: 'lmstudio', label: 'LM Studio', ports: ':1234/:1235', defaultUrl: 'http://127.0.0.1:1234' },
  { id: 'ollama', label: 'Ollama', ports: ':11434', defaultUrl: 'http://127.0.0.1:11434' },
  { id: 'llamacpp', label: 'llama.cpp', ports: ':8080', defaultUrl: 'http://127.0.0.1:8080' },
]

function trimTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

function readEnvHanzodUrl(): string | null {
  try {
    const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    const val =
      proc?.env?.HANZOD_URL?.trim() ||
      proc?.env?.LUXD_URL?.trim() ||
      proc?.env?.ZOOD_URL?.trim()
    if (val) return trimTrailingSlash(val)
  } catch {
    // Non-Node environments without process.env
  }
  return null
}

function readStoredHanzodUrl(): string | null {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage
    if (!ls || typeof ls.getItem !== 'function') return null
    const val = ls.getItem(HANZOD_URL_STORAGE_KEY)?.trim() || ls.getItem('HANZOD_URL')?.trim()
    if (val) return trimTrailingSlash(val)
  } catch {
    // Storage unavailable or blocked in sandboxed webview
  }
  return null
}

/** Resolve the active `hanzod` base URL (override -> localStorage -> HANZOD_URL env -> 127.0.0.1:3690). */
export function getHanzodUrl(override?: string): string {
  if (override && override.trim()) return trimTrailingSlash(override)
  return readStoredHanzodUrl() || readEnvHanzodUrl() || DEFAULT_HANZOD_URL
}

/** Persist (or clear, when null/empty) a custom `hanzod` URL in localStorage. */
export function setHanzodUrl(url: string | null): void {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage
    if (!ls || typeof ls.setItem !== 'function') return
    const cleaned = url ? trimTrailingSlash(url) : ''
    if (!cleaned) {
      ls.removeItem(HANZOD_URL_STORAGE_KEY)
      ls.removeItem('HANZOD_URL')
    } else {
      ls.setItem(HANZOD_URL_STORAGE_KEY, cleaned)
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${Math.max(1, Math.round(bytes / 1e6))} MB`
  if (bytes >= 1e3) return `${Math.max(1, Math.round(bytes / 1e3))} KB`
  return `${Math.round(bytes)} B`
}

function toNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function toStringOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

function normalizeStore(source: string, runtime: string): string {
  const s = source.toLowerCase()
  if (s === 'catalog' || s === 'hanzo') return 'hanzo'
  if (s === 'huggingface' || s === 'hf') return 'huggingface'
  if (s.includes('lmstudio')) return 'lmstudio'
  if (s.includes('ollama')) return 'ollama'
  if (s.includes('omlx')) return 'omlx'
  if (s.startsWith('runtime:')) return s.slice('runtime:'.length) || runtime
  return s || runtime || 'local'
}

function normalizePullState(raw: unknown): NodePull['state'] {
  const s = typeof raw === 'string' ? raw.toLowerCase().trim() : ''
  if (s === 'queued' || s === 'pending') return 'queued'
  if (s === 'pulling' || s === 'downloading' || s === 'running' || s === 'active') return 'pulling'
  if (s === 'done' || s === 'completed' || s === 'complete' || s === 'finished') return 'done'
  if (s === 'failed' || s === 'error') return 'failed'
  if (s === 'cancelled' || s === 'canceled' || s === 'aborted') return 'cancelled'
  return 'idle'
}

export function normalizePull(raw: Record<string, unknown>): NodePull {
  const repo =
    toStringOrNull(raw.repo) ||
    toStringOrNull(raw.model) ||
    toStringOrNull(raw.id) ||
    'unknown'
  const id = toStringOrNull(raw.id) || repo
  const done = toNumber(raw.done ?? raw.downloaded_bytes ?? raw.bytes_done ?? raw.bytes, 0)
  const total = toNumber(raw.total ?? raw.total_bytes ?? raw.bytes_total, 0)
  const explicitPct =
    typeof raw.percent === 'number' && Number.isFinite(raw.percent)
      ? raw.percent
      : typeof raw.progress === 'number' && Number.isFinite(raw.progress)
        ? raw.progress <= 1
          ? raw.progress * 100
          : raw.progress
        : null
  const percent =
    explicitPct !== null
      ? Math.max(0, Math.min(100, Math.round(explicitPct)))
      : total > 0
        ? Math.max(0, Math.min(100, Math.round((done / total) * 100)))
        : null
  const state = normalizePullState(raw.state ?? raw.status ?? (done > 0 && done < total ? 'pulling' : 'pulling'))
  return {
    repo,
    id,
    file: toStringOrNull(raw.file ?? raw.filename),
    state,
    done,
    total,
    percent,
    speed_bps: typeof raw.speed_bps === 'number' ? raw.speed_bps : null,
    started_at: typeof raw.started_at === 'number' ? raw.started_at : null,
    error: toStringOrNull(raw.error),
  }
}

function normalizeRuntime(raw: Record<string, unknown>): NodeRuntime {
  const id = toStringOrNull(raw.id) || 'unknown'
  const models = Array.isArray(raw.models)
    ? raw.models.filter((m): m is string => typeof m === 'string' && m.length > 0)
    : []
  const url = toStringOrNull(raw.url ?? raw.base_url) || ''
  return {
    id,
    name: toStringOrNull(raw.name) || id,
    default: Boolean(raw.default ?? raw.is_default),
    installed: Boolean(raw.installed ?? raw.running ?? raw.online),
    running: Boolean(raw.running ?? raw.online),
    url,
    openai_url: toStringOrNull(raw.openai_url) || (url ? `${trimTrailingSlash(url)}/v1` : ''),
    anthropic_url: toStringOrNull(raw.anthropic_url),
    models,
    models_count: toNumber(raw.models_count, models.length),
  }
}

function normalizeModel(raw: Record<string, unknown>): NodeModel {
  const id = toStringOrNull(raw.id) || toStringOrNull(raw.repo) || 'unknown'
  const source = toStringOrNull(raw.source ?? raw.store) || 'local'
  const runtime = toStringOrNull(raw.runtime) || 'hanzo-engine'
  return {
    id,
    repo: toStringOrNull(raw.repo),
    path: toStringOrNull(raw.path),
    gguf_file: toStringOrNull(raw.gguf_file),
    owned_by: toStringOrNull(raw.owned_by) || undefined,
    format: toStringOrNull(raw.format) || 'unknown',
    model_type: toStringOrNull(raw.model_type) || 'llm',
    architecture: toStringOrNull(raw.architecture),
    quantization: toStringOrNull(raw.quantization),
    size_bytes: toNumber(raw.size_bytes ?? raw.bytes, 0),
    source,
    store: normalizeStore(source, runtime),
    runtime,
    loaded: Boolean(raw.loaded),
    created: typeof raw.created === 'number' ? raw.created : undefined,
  }
}

interface RawFetchResult {
  online: boolean
  ok: boolean
  status?: number
  json?: unknown
  error?: string
}

async function requestJson(
  path: string,
  init: RequestInit,
  opts: NodeRequestOptions = {},
  defaultTimeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<RawFetchResult> {
  const baseUrl = getHanzodUrl(opts.baseUrl)
  const fetchFn = opts.fetchImpl ?? globalThis.fetch
  if (typeof fetchFn !== 'function') {
    return { online: false, ok: false, error: 'fetch is unavailable in this environment' }
  }

  const timeoutMs = opts.timeoutMs ?? defaultTimeoutMs
  const controller = new AbortController()
  let timedOut = false
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true
          controller.abort()
        }, timeoutMs)
      : null

  const onExternalAbort = () => controller.abort()
  if (opts.signal) {
    if (opts.signal.aborted) {
      if (timer) clearTimeout(timer)
      return { online: false, ok: false, error: 'Request aborted' }
    }
    opts.signal.addEventListener('abort', onExternalAbort, { once: true })
  }

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.headers ?? {}),
    }
    const res = await fetchFn(`${baseUrl}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    })
    const text = await res.text()
    let parsed: unknown = undefined
    if (text) {
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = text
      }
    }
    if (!res.ok) {
      const errMsg =
        (parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : parsed &&
              typeof parsed === 'object' &&
              'error' in parsed &&
              (parsed as { error?: { message?: string } }).error?.message) ||
        `HTTP ${res.status}`
      return { online: true, ok: false, status: res.status, json: parsed, error: String(errMsg) }
    }
    return { online: true, ok: true, status: res.status, json: parsed }
  } catch (err) {
    const msg = timedOut
      ? `Timed out reaching hanzod at ${baseUrl}`
      : err instanceof Error
        ? err.message
        : 'Unable to reach hanzod'
    return { online: false, ok: false, error: msg }
  } finally {
    if (timer) clearTimeout(timer)
    if (opts.signal) opts.signal.removeEventListener('abort', onExternalAbort)
  }
}

function offlineStatus(baseUrl: string, error?: string): NodeStatus {
  return {
    online: false,
    base_url: baseUrl,
    status: 'offline',
    engine_running: false,
    active_runtime: null,
    default_runtime: 'hanzo-engine',
    active_model: null,
    active_models: [],
    models_available: 0,
    uptime_seconds: 0,
    engine_uptime_seconds: 0,
    memory_bytes: 0,
    runtimes: [],
    active_pulls: [],
    error,
  }
}

export function normalizeNodeBrand(raw: unknown): NodeBrand | null {
  if (typeof raw !== 'string') return null
  const cleaned = raw.trim().toLowerCase().replace(/\.exe$/, '')
  if (cleaned === 'hanzo' || cleaned === 'hanzod') return 'hanzo'
  if (cleaned === 'lux' || cleaned === 'luxd') return 'lux'
  if (cleaned === 'zoo' || cleaned === 'zood') return 'zoo'
  return null
}

export function serviceForBrand(brand: NodeBrand): NodeService {
  if (brand === 'lux') return 'luxd'
  if (brand === 'zoo') return 'zood'
  return 'hanzod'
}

export function brandDisplayName(brand: string): string {
  const normalized = brand.trim().toLowerCase()
  if (normalized === 'hanzo' || normalized === 'hanzod') return 'Hanzo'
  if (normalized === 'lux' || normalized === 'luxd') return 'Lux'
  if (normalized === 'zoo' || normalized === 'zood') return 'Zoo'
  return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : 'Hanzo'
}

export function formatNodeBrandBadge(brand: NodeBrand | string, service?: NodeService | string): string {
  const resolvedBrand = normalizeNodeBrand(brand) ?? normalizeNodeBrand(service) ?? 'hanzo'
  const resolvedService = service && normalizeNodeBrand(service) ? String(service).toLowerCase() : serviceForBrand(resolvedBrand)
  return `${resolvedService} · ${brandDisplayName(resolvedBrand)}`
}

const CANONICAL_CHAIN_BRAND_ORDER = ['hanzo', 'lux', 'zoo'] as const
const NETWORK_SORT_ORDER: Record<string, number> = { mainnet: 0, testnet: 1, devnet: 2 }

export function groupChainsByBrand(chains: readonly NodeChainEntry[]): NodeChainGroup[] {
  const byBrand = new Map<string, NodeChainEntry[]>()
  for (const chain of chains) {
    const b = (chain.brand || chain.key.split('/')[0] || 'hanzo').trim().toLowerCase()
    const bucket = byBrand.get(b) ?? []
    bucket.push(chain)
    byBrand.set(b, bucket)
  }
  const keys = [
    ...CANONICAL_CHAIN_BRAND_ORDER.filter((b) => byBrand.has(b)),
    ...[...byBrand.keys()]
      .filter((b) => !CANONICAL_CHAIN_BRAND_ORDER.includes(b as (typeof CANONICAL_CHAIN_BRAND_ORDER)[number]))
      .sort(),
  ]
  return keys.map((b) => ({
    brand: b,
    label: brandDisplayName(b),
    chains: [...(byBrand.get(b) ?? [])].sort(
      (a, c) => (NETWORK_SORT_ORDER[a.network] ?? 9) - (NETWORK_SORT_ORDER[c.network] ?? 9),
    ),
  }))
}

function normalizeChainHealth(raw: unknown): NodeChainHealth | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const rawChains = Array.isArray(obj.chains) ? obj.chains : []
  const chains: NodeChainEntry[] = []
  for (const item of rawChains) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const key = toStringOrNull(rec.key)
    if (!key) continue
    const brand = (toStringOrNull(rec.brand) || key.split('/')[0] || 'hanzo').toLowerCase()
    const network = (toStringOrNull(rec.network) || key.split('/')[1] || 'mainnet').toLowerCase()
    chains.push({
      key,
      brand,
      network,
      network_id: typeof rec.network_id === 'number' ? rec.network_id : undefined,
      chain_id: toNumber(rec.chain_id, 0),
      mesh: toStringOrNull(rec.mesh) || undefined,
      aliases: Array.isArray(rec.aliases)
        ? rec.aliases.filter((a): a is string => typeof a === 'string')
        : undefined,
      quorum: typeof rec.quorum === 'number' ? rec.quorum : undefined,
      committee_len: typeof rec.committee_len === 'number' ? rec.committee_len : undefined,
      peers_connected: typeof rec.peers_connected === 'number' ? rec.peers_connected : undefined,
      height: typeof rec.height === 'number' ? rec.height : undefined,
    })
  }
  return {
    mode: toStringOrNull(obj.mode) || undefined,
    status: toStringOrNull(obj.status) || undefined,
    running: Boolean(obj.running),
    brand: toStringOrNull(obj.brand) || undefined,
    node_id: toStringOrNull(obj.node_id) || undefined,
    rpc: toStringOrNull(obj.rpc) || undefined,
    mesh: toStringOrNull(obj.mesh) || undefined,
    chain_count: toNumber(obj.chain_count, chains.length),
    peers_connected: toNumber(obj.peers_connected, 0),
    peers_expected: toNumber(obj.peers_expected, 0),
    chains,
  }
}

/**
 * Parse a live `/health` JSON payload from any unified tri-brand node daemon
 * (`hanzod` | `luxd` | `zood`). Returns `null` when `ok !== true` or when
 * neither `service` nor `brand` matches one of the three brands.
 */
export function parseNodeHealth(
  raw: unknown,
  baseUrl = DEFAULT_HANZOD_URL,
): NodeHealth | null {
  if (!raw || typeof raw !== 'object') return null
  const body = raw as Record<string, unknown>
  if (body.ok !== true) return null
  const chain = normalizeChainHealth(body.chain)
  const brand =
    normalizeNodeBrand(body.service) ??
    normalizeNodeBrand(body.brand) ??
    normalizeNodeBrand(chain?.brand)
  if (!brand) return null
  const service = serviceForBrand(brand)
  return {
    online: true,
    ok: true,
    base_url: trimTrailingSlash(baseUrl),
    brand,
    service,
    brand_label: brandDisplayName(brand),
    version: toStringOrNull(body.version) || undefined,
    chain,
  }
}

/**
 * Probe the live tri-brand node health endpoint (`GET /health`, fallback `/v1/dev/health`)
 * to identify the active host daemon (`hanzod` | `luxd` | `zood`) and co-validated chains.
 */
export async function fetchNodeHealth(opts: NodeRequestOptions = {}): Promise<NodeHealth> {
  const baseUrl = getHanzodUrl(opts.baseUrl)
  const res = await requestJson('/health', { method: 'GET' }, opts)
  if (res.ok) {
    const parsed = parseNodeHealth(res.json, baseUrl)
    if (parsed) return parsed
  }
  if (res.online && (res.status === 404 || res.status === 405)) {
    const dev = await requestJson('/v1/dev/health', { method: 'GET' }, opts)
    if (dev.ok && dev.json && typeof dev.json === 'object') {
      const rec = dev.json as Record<string, unknown>
      if (rec.ok !== false) {
        const brand = normalizeNodeBrand(rec.service) ?? normalizeNodeBrand(rec.brand) ?? 'hanzo'
        return {
          online: true,
          ok: true,
          base_url: baseUrl,
          brand,
          service: serviceForBrand(brand),
          brand_label: brandDisplayName(brand),
          version: toStringOrNull(rec.version) || undefined,
          chain: normalizeChainHealth(rec.chain),
        }
      }
    }
  }
  return {
    online: false,
    ok: false,
    base_url: baseUrl,
    brand: 'hanzo',
    service: 'hanzod',
    brand_label: 'Hanzo',
    error: res.error,
  }
}

/** Query live `hanzod` status, runtimes, active models, memory, and pulls (`GET /v1/engine/status`). */
export async function fetchNodeStatus(opts: NodeRequestOptions = {}): Promise<NodeStatus> {
  const baseUrl = getHanzodUrl(opts.baseUrl)
  const res = await requestJson('/v1/engine/status', { method: 'GET' }, opts)
  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return offlineStatus(baseUrl, res.error)
  }
  const body = res.json as Record<string, unknown>
  const runtimes = Array.isArray(body.runtimes)
    ? body.runtimes
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map(normalizeRuntime)
    : []
  const activeModels = Array.isArray(body.active_models)
    ? body.active_models
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .map((m) => ({
          id: toStringOrNull(m.id) || 'unknown',
          runtime: toStringOrNull(m.runtime) || 'hanzo-engine',
          format: toStringOrNull(m.format) || 'gguf',
          model_type: toStringOrNull(m.model_type) || 'llm',
          size_bytes: toNumber(m.size_bytes, 0),
          loaded: Boolean(m.loaded ?? true),
          status: toStringOrNull(m.status) || 'loaded',
        }))
    : []
  const rawPulls = Array.isArray(body.active_pulls)
    ? body.active_pulls
    : Array.isArray(body.pulls)
      ? body.pulls
      : []
  const activePulls = rawPulls
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map(normalizePull)
  const rawStatus = toStringOrNull(body.status)
  const status: NodeStatus['status'] = rawStatus === 'running' ? 'running' : 'idle'
  const detectedBrand =
    normalizeNodeBrand(body.service) ?? normalizeNodeBrand(body.brand) ?? undefined
  const chain = normalizeChainHealth(body.chain)

  return {
    online: true,
    base_url: baseUrl,
    status,
    engine_running: Boolean(body.engine_running),
    active_runtime: toStringOrNull(body.active_runtime),
    default_runtime: toStringOrNull(body.default_runtime) || 'hanzo-engine',
    active_model: toStringOrNull(body.active_model),
    active_models: activeModels,
    models_available: toNumber(body.models_available, 0),
    uptime_seconds: toNumber(body.uptime_seconds, 0),
    engine_uptime_seconds: toNumber(body.engine_uptime_seconds, 0),
    memory_bytes: toNumber(body.memory_bytes, 0),
    memory:
      body.memory && typeof body.memory === 'object'
        ? (body.memory as NodeMemoryInfo)
        : undefined,
    versions:
      body.versions && typeof body.versions === 'object'
        ? (body.versions as NodeVersions)
        : undefined,
    endpoints:
      body.endpoints && typeof body.endpoints === 'object'
        ? (body.endpoints as NodeEndpoints)
        : undefined,
    runtimes,
    active_pulls: activePulls,
    brand: detectedBrand,
    service: detectedBrand ? serviceForBrand(detectedBrand) : undefined,
    brand_label: detectedBrand ? brandDisplayName(detectedBrand) : undefined,
    version: toStringOrNull(body.version) || undefined,
    chain,
  }
}

/** Query discovered local runtimes (`GET /v1/engine/runtimes`). */
export async function fetchNodeRuntimes(opts: NodeRequestOptions = {}): Promise<NodeRuntimesResult> {
  const baseUrl = getHanzodUrl(opts.baseUrl)
  const res = await requestJson('/v1/engine/runtimes', { method: 'GET' }, opts)
  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return {
      online: res.online,
      base_url: baseUrl,
      default_runtime: 'hanzo-engine',
      runtimes: [],
      error: res.error,
    }
  }
  const body = res.json as Record<string, unknown>
  const runtimes = Array.isArray(body.runtimes)
    ? body.runtimes
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map(normalizeRuntime)
    : []
  return {
    online: true,
    base_url: baseUrl,
    default_runtime: toStringOrNull(body.default_runtime) || 'hanzo-engine',
    runtimes,
  }
}

/** Query all locally discovered and federated models (`GET /v1/engine/models`, fallback `/v1/models`). */
export async function fetchNodeModels(opts: NodeRequestOptions = {}): Promise<NodeModelsResult> {
  const baseUrl = getHanzodUrl(opts.baseUrl)
  let res = await requestJson('/v1/engine/models', { method: 'GET' }, opts)
  if (res.online && !res.ok && (res.status === 404 || res.status === 405)) {
    res = await requestJson('/v1/models', { method: 'GET' }, opts)
  }
  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return { online: res.online, base_url: baseUrl, models: [], error: res.error }
  }
  const body = res.json as Record<string, unknown>
  const rawList = Array.isArray(body.data)
    ? body.data
    : Array.isArray(body.models)
      ? body.models
      : []
  const models = rawList
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .map(normalizeModel)
  return { online: true, base_url: baseUrl, models }
}

/** Query live concurrent download queue (`GET /v1/engine/pulls`, fallback `/v1/engine/catalog`). */
export async function fetchNodePulls(opts: NodeRequestOptions = {}): Promise<NodePullsResult> {
  const baseUrl = getHanzodUrl(opts.baseUrl)
  const res = await requestJson('/v1/engine/pulls', { method: 'GET' }, opts)
  if (res.ok && res.json && typeof res.json === 'object') {
    const body = res.json as Record<string, unknown>
    const rawList = Array.isArray(body)
      ? body
      : Array.isArray(body.pulls)
        ? body.pulls
        : Array.isArray(body.active_pulls)
          ? body.active_pulls
          : Array.isArray(body.data)
            ? body.data
            : []
    const pulls = rawList
      .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
      .map(normalizePull)
    return { online: true, base_url: baseUrl, pulls }
  }

  // Fallback for daemons that expose pull progress under `/v1/engine/catalog`.
  if (res.online && (res.status === 404 || res.status === 405)) {
    const cat = await requestJson('/v1/engine/catalog', { method: 'GET' }, opts)
    if (cat.ok && cat.json && typeof cat.json === 'object') {
      const models = (cat.json as { models?: unknown }).models
      const pulls: NodePull[] = []
      if (Array.isArray(models)) {
        for (const item of models) {
          if (!item || typeof item !== 'object') continue
          const rec = item as Record<string, unknown>
          const pull = rec.pull as Record<string, unknown> | undefined
          const state = normalizePullState(pull?.state)
          if (state === 'pulling' || state === 'queued' || state === 'failed') {
            pulls.push(
              normalizePull({
                id: rec.id,
                repo: rec.repo ?? rec.id,
                state,
                done: pull?.done ?? 0,
                total: pull?.total ?? rec.bytes ?? 0,
                error: pull?.error ?? null,
              }),
            )
          }
        }
      }
      return { online: true, base_url: baseUrl, pulls }
    }
  }

  return { online: res.online, base_url: baseUrl, pulls: [], error: res.error }
}

/**
 * Start a shared model download via `hanzod` (`POST /v1/engine/pulls`, fallback
 * `POST /v1/engine/catalog/pull`), populating the single OS-wide cache for all Hanzo apps.
 */
export async function startNodePull(
  repo: string,
  file?: string,
  opts: NodeRequestOptions = {},
): Promise<NodeActionResult<NodePull>> {
  const cleaned = repo.trim()
  if (!cleaned) {
    return { ok: false, online: false, error: 'Model repository or id is required' }
  }
  const payload: Record<string, unknown> = { repo: cleaned, id: cleaned }
  if (file && file.trim()) payload.file = file.trim()

  let res = await requestJson(
    '/v1/engine/pulls',
    { method: 'POST', body: JSON.stringify(payload) },
    opts,
  )

  if (res.online && !res.ok && (res.status === 404 || res.status === 405)) {
    res = await requestJson(
      '/v1/engine/pull',
      { method: 'POST', body: JSON.stringify(payload) },
      opts,
    )
  }

  if (res.online && !res.ok && (res.status === 404 || res.status === 405)) {
    res = await requestJson(
      '/v1/engine/catalog/pull',
      { method: 'POST', body: JSON.stringify(payload) },
      opts,
    )
  }

  if (!res.ok) {
    return { ok: false, online: res.online, status: res.status, error: res.error }
  }
  const data =
    res.json && typeof res.json === 'object'
      ? normalizePull({ repo: cleaned, id: cleaned, ...(res.json as Record<string, unknown>) })
      : normalizePull({ repo: cleaned, id: cleaned, state: 'pulling' })
  return { ok: true, online: true, status: res.status, data }
}

/** Cancel an active download on `hanzod` (`DELETE /v1/engine/pulls/:repo`, fallback `POST /v1/engine/pulls/cancel`). */
export async function cancelNodePull(
  repo: string,
  opts: NodeRequestOptions = {},
): Promise<NodeActionResult> {
  const cleaned = repo.trim()
  if (!cleaned) {
    return { ok: false, online: false, error: 'Model repository or id is required' }
  }
  let res = await requestJson(
    `/v1/engine/pulls/${encodeURIComponent(cleaned)}`,
    { method: 'DELETE' },
    opts,
  )
  if (res.online && !res.ok && (res.status === 404 || res.status === 405)) {
    res = await requestJson(
      '/v1/engine/pulls/cancel',
      { method: 'POST', body: JSON.stringify({ repo: cleaned, id: cleaned }) },
      opts,
    )
  }
  return { ok: res.ok, online: res.online, status: res.status, data: res.json, error: res.error }
}

/** Load a local model into `hanzod` (`POST /v1/engine/load`). */
export async function loadNodeModel(
  repo: string,
  opts: NodeRequestOptions & { runtime?: string } = {},
): Promise<NodeActionResult<{ model: string; runtime?: string; port?: number }>> {
  const cleaned = repo.trim()
  if (!cleaned) {
    return { ok: false, online: false, error: 'Model repository or id is required' }
  }
  const payload: Record<string, unknown> = { model: cleaned, repo: cleaned, id: cleaned }
  if (opts.runtime) payload.runtime = opts.runtime
  const res = await requestJson(
    '/v1/engine/load',
    { method: 'POST', body: JSON.stringify(payload) },
    opts,
    LOAD_TIMEOUT_MS,
  )
  if (!res.ok) {
    return { ok: false, online: res.online, status: res.status, error: res.error }
  }
  const body = (res.json && typeof res.json === 'object' ? res.json : {}) as Record<string, unknown>
  return {
    ok: true,
    online: true,
    status: res.status,
    data: {
      model: toStringOrNull(body.model) || cleaned,
      runtime: toStringOrNull(body.runtime) || undefined,
      port: typeof body.port === 'number' ? body.port : undefined,
    },
  }
}

/** Unload the active local model from `hanzod` (`POST /v1/engine/unload`). */
export async function unloadNodeModel(
  repo?: string,
  opts: NodeRequestOptions = {},
): Promise<NodeActionResult> {
  const cleaned = repo?.trim()
  const payload = cleaned ? { model: cleaned, repo: cleaned, id: cleaned } : {}
  const res = await requestJson(
    '/v1/engine/unload',
    { method: 'POST', body: JSON.stringify(payload) },
    opts,
    LOAD_TIMEOUT_MS,
  )
  return { ok: res.ok, online: res.online, status: res.status, data: res.json, error: res.error }
}

/** Atomically roll back to the previous SHA-256 pinned Zen model on `hanzod` (`POST /v1/engine/rollback`). */
export async function rollbackNodeModel(
  modelId?: string,
  opts: NodeRequestOptions = {},
): Promise<NodeActionResult<{ active?: string; previous?: string }>> {
  const cleaned = modelId?.trim()
  const payload = cleaned ? { model: cleaned, id: cleaned } : {}
  const res = await requestJson(
    '/v1/engine/rollback',
    { method: 'POST', body: JSON.stringify(payload) },
    opts,
    LOAD_TIMEOUT_MS,
  )
  if (!res.ok) {
    return { ok: false, online: res.online, status: res.status, error: res.error }
  }
  const body = (res.json && typeof res.json === 'object' ? res.json : {}) as Record<string, unknown>
  return {
    ok: true,
    online: true,
    status: res.status,
    data: {
      active: toStringOrNull(body.active) || undefined,
      previous: toStringOrNull(body.previous) || undefined,
    },
  }
}

/**
 * Stream OpenAI-compatible chat completions from `hanzod` (`POST /v1/chat/completions`).
 * Gracefully yields `{ type: 'error', offline }` on network/HTTP failures instead of throwing.
 */
export async function* streamNodeChat(
  params: NodeChatRequest,
  opts: NodeRequestOptions = {},
): AsyncGenerator<NodeChatChunk, void, unknown> {
  const baseUrl = getHanzodUrl(opts.baseUrl)
  const fetchFn = opts.fetchImpl ?? globalThis.fetch
  if (typeof fetchFn !== 'function') {
    yield { type: 'error', error: 'fetch is unavailable in this environment', offline: true }
    return
  }

  const stream = params.stream ?? true
  const body = JSON.stringify({ ...params, stream })

  let res: Response
  try {
    res = await fetchFn(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: stream ? 'text/event-stream' : 'application/json',
        ...(opts.headers ?? {}),
      },
      body,
      signal: opts.signal,
    })
  } catch (err) {
    yield {
      type: 'error',
      error: err instanceof Error ? err.message : 'Unable to reach hanzod',
      offline: true,
    }
    return
  }

  if (!res.ok) {
    let errText = `HTTP ${res.status}`
    try {
      const txt = await res.text()
      if (txt) {
        try {
          const parsed = JSON.parse(txt) as { error?: string | { message?: string } }
          errText =
            typeof parsed.error === 'string'
              ? parsed.error
              : parsed.error?.message || txt
        } catch {
          errText = txt
        }
      }
    } catch {
      // ignore body read error
    }
    yield { type: 'error', error: errText, offline: false, status: res.status }
    return
  }

  const contentType = res.headers?.get?.('content-type') || ''
  if (!stream || contentType.includes('application/json') || !res.body) {
    try {
      const data = (await res.json()) as {
        model?: string
        choices?: Array<{ message?: { content?: string; reasoning_content?: string }; finish_reason?: string | null }>
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
      }
      const choice = data.choices?.[0]
      const content = choice?.message?.content ?? ''
      const reasoning = choice?.message?.reasoning_content
      if (content || reasoning) {
        yield { type: 'delta', content, reasoning, model: data.model }
      }
      if (data.usage) {
        yield { type: 'usage', ...data.usage }
      }
      yield { type: 'done', finish_reason: choice?.finish_reason ?? 'stop' }
    } catch (err) {
      yield { type: 'error', error: err instanceof Error ? err.message : 'Invalid JSON response', offline: false }
    }
    return
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finishReason: string | null = null

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line || line.startsWith(':') || !line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (!payload) continue
        if (payload === '[DONE]') {
          yield { type: 'done', finish_reason: finishReason }
          return
        }
        try {
          const parsed = JSON.parse(payload) as {
            model?: string
            choices?: Array<{
              delta?: { content?: string; reasoning_content?: string }
              finish_reason?: string | null
            }>
            usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
          }
          const choice = parsed.choices?.[0]
          if (choice?.finish_reason) finishReason = choice.finish_reason
          const content = choice?.delta?.content ?? ''
          const reasoning = choice?.delta?.reasoning_content
          if (content || reasoning) {
            yield { type: 'delta', content, reasoning, model: parsed.model }
          }
          if (parsed.usage) {
            yield { type: 'usage', ...parsed.usage }
          }
        } catch {
          // Ignore malformed SSE frames
        }
      }
    }
    yield { type: 'done', finish_reason: finishReason }
  } catch (err) {
    yield {
      type: 'error',
      error: err instanceof Error ? err.message : 'Stream interrupted',
      offline: false,
    }
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // ignore
    }
  }
}

export interface NodeEventSnapshot {
  seq: number
  ts_ms: number
  node: string
  version: string
  http_addr: string
  cloud_url: string
  loaded: Array<{ id: string; port: number; source: string; managed: boolean }>
  disk_models: Array<{ id: string; title: string; size_gib: number }>
  services: Array<{ unit: string; label: string; active: boolean }>
  gpu_mem_gib?: number | null
  ram_used_gib?: number | null
  ram_total_gib?: number | null
  self_card?: Record<string, unknown> | null
  peers: Array<Record<string, unknown>>
}

export interface NodeEventSubscriptionOptions {
  baseUrl?: string
  onSnapshot: (snapshot: NodeEventSnapshot) => void
  onOpen?: () => void
  onError?: () => void
}

/**
 * Subscribes to `hanzod`'s coalesced Server-Sent Events stream (`GET /v1/events`).
 * Returns a cleanup function that closes the underlying `EventSource`, or `null`
 * in environments where `EventSource` is unavailable.
 */
export function subscribeNodeEvents(
  opts: NodeEventSubscriptionOptions,
): (() => void) | null {
  if (typeof EventSource === 'undefined') return null
  const base = getHanzodUrl(opts.baseUrl).replace(/\/+$/, '')
  const es = new EventSource(`${base}/v1/events`)

  const handleSnapshot = (ev: MessageEvent) => {
    try {
      const parsed = JSON.parse(String(ev.data)) as NodeEventSnapshot
      opts.onSnapshot(parsed)
    } catch {
      // Ignore malformed SSE frames
    }
  }

  es.addEventListener('snapshot', handleSnapshot as EventListener)
  es.onopen = () => {
    opts.onOpen?.()
  }
  es.onerror = () => {
    opts.onError?.()
  }

  return () => {
    es.removeEventListener('snapshot', handleSnapshot as EventListener)
    es.close()
  }
}
