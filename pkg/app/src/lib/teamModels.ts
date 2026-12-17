/**
 * Team & Linked-Device AI discovery, catalog synthesis, and ZAP dispatch streaming.
 *
 * Fetches (single-flight, signed-in only, degrading cleanly on 404/legacy backends):
 * - GET /v1/devices?scope=team       (linked personal + team-shared devices & local AI models)
 * - GET /v1/ai/connections           (org-connected third-party AI providers)
 * - GET /v1/devices/accounts?scope=team (team-shared KMS keys)
 * - GET /v1/billing/link             (linked paid Hanzo plan)
 */

import { useCallback, useEffect, useState } from 'react'
import type { ModelCatalogEntry as Model } from '@hanzo/ui/models/catalog'
import { api } from './api'
import { bearer, org } from './session'

export type ShareScope = 'private' | 'devices' | 'team' | 'org'

export interface DeviceProvider {
  provider: string
  instance: string
  kind?: string
  state?: string
  plan?: string
  shared?: boolean
  share_scope?: ShareScope
  models?: string[]
}

export interface TeamDevice {
  id: string
  kind?: string
  name: string
  os?: string
  arch?: string
  version?: string
  state: 'online' | 'offline' | 'revoked'
  routable?: boolean
  last_seen?: string
  linked_at?: string
  zap?: string
  share_scope?: ShareScope
  owned?: boolean
  owner_label?: string
  providers?: DeviceProvider[]
}

export interface AiConnection {
  provider?: string
  id?: string
  name?: string
  slug?: string
  connected?: boolean
  active?: boolean
  enabled?: boolean
  status?: string
}

export interface TeamAccount {
  id: string
  provider: string
  kind?: string
  share_scope?: ShareScope
  owned?: boolean
  owner_label?: string
  sourceId?: string
  state?: string
  plan?: string
  classes?: string[]
}

export interface BillingLinkInfo {
  link?: {
    org?: string
    from?: string
    plan?: string
    planName?: string
    live?: boolean
  }
  plans?: unknown[]
}

export interface TeamAiSnapshot {
  devices: TeamDevice[]
  models: Model[]
  connectedProviders: Set<string>
  billingLink: BillingLinkInfo | null
  deviceNames: Map<string, string>
}

export interface ParsedDeviceModel {
  scope: 'device' | 'team'
  deviceId: string
  provider: string
  model: string
}

const VALID_SCOPES = new Set<ShareScope>(['private', 'devices', 'team', 'org'])

const PROVIDER_ALIASES: Record<string, readonly string[]> = {
  anthropic: ['anthropic', 'claude'],
  claude: ['anthropic', 'claude'],
  openai: ['openai', 'chatgpt', 'codex'],
  chatgpt: ['openai', 'chatgpt'],
  codex: ['openai', 'codex'],
  google: ['google', 'gemini', 'vertex'],
  gemini: ['google', 'gemini'],
  deepseek: ['deepseek'],
  xai: ['x-ai', 'xai', 'grok'],
  'x-ai': ['x-ai', 'xai', 'grok'],
  grok: ['x-ai', 'xai', 'grok'],
  mistral: ['mistralai', 'mistral'],
  mistralai: ['mistralai', 'mistral'],
  meta: ['meta-llama', 'meta'],
  'meta-llama': ['meta-llama', 'meta'],
  cohere: ['cohere'],
  perplexity: ['perplexity'],
  qwen: ['qwen', 'alibaba'],
  openrouter: ['openrouter'],
  groq: ['groq'],
  together: ['together'],
  fireworks: ['fireworks'],
}

function addProviderAliases(target: Set<string>, raw: string | undefined | null): void {
  const clean = (raw ?? '').trim().toLowerCase().replace(/^~/, '')
  if (!clean) return
  target.add(clean)
  const aliases = PROVIDER_ALIASES[clean]
  if (aliases) {
    for (const a of aliases) target.add(a)
  }
}

export function deviceModelId(scope: 'device' | 'team', deviceId: string, provider: string, model: string): string {
  return `${scope}:${deviceId}:${provider}:${model}`
}

/**
 * Parse a synthesized `device:<deviceId>:<provider>:<modelId>` or
 * `team:<deviceId>:<provider>:<modelId>` identifier. Preserves colons inside
 * `<modelId>` (e.g. Ollama tags like `llama3.3:70b`).
 */
export function parseDeviceModelId(id: string | null | undefined): ParsedDeviceModel | null {
  if (!id || typeof id !== 'string') return null
  const first = id.indexOf(':')
  if (first <= 0) return null
  const scope = id.slice(0, first)
  if (scope !== 'device' && scope !== 'team') return null
  const second = id.indexOf(':', first + 1)
  if (second <= first + 1) return null
  const third = id.indexOf(':', second + 1)
  if (third <= second + 1) return null
  const deviceId = id.slice(first + 1, second).trim()
  const provider = id.slice(second + 1, third).trim()
  const model = id.slice(third + 1).trim()
  if (!deviceId || !provider || !model) return null
  return { scope, deviceId, provider, model }
}

export function normalizeDevice(raw: TeamDevice): TeamDevice {
  const shareScope =
    typeof raw.share_scope === 'string' && VALID_SCOPES.has(raw.share_scope)
      ? raw.share_scope
      : raw.providers?.some((p) => p.shared)
        ? 'devices'
        : 'private'
  return {
    ...raw,
    name: raw.name?.trim() || raw.id,
    owned: typeof raw.owned === 'boolean' ? raw.owned : true,
    share_scope: shareScope,
    providers: Array.isArray(raw.providers) ? raw.providers : [],
  }
}

/**
 * Synthesize `@hanzo/ui` `ModelCatalogEntry` rows for linked personal devices
 * and team-shared devices so Composer's ModelPicker groups them cleanly under
 * `My Devices · <deviceName>` and `Team · <ownerLabel> (<deviceName>)`.
 */
export function synthesizeDeviceModels(devices: readonly TeamDevice[]): Model[] {
  const out: Model[] = []
  const seen = new Set<string>()

  for (const raw of devices) {
    if (!raw?.id) continue
    const device = normalizeDevice(raw)
    if (device.state !== 'online') continue
    const owned = device.owned !== false
    if (!owned && device.share_scope !== 'team' && device.share_scope !== 'org') continue

    const scope: 'device' | 'team' = owned ? 'device' : 'team'
    const ownerGroup = owned
      ? `My Devices · ${device.name}`
      : `Team · ${device.owner_label?.trim() || 'Teammate'} (${device.name})`

    for (const p of device.providers ?? []) {
      const providerName = (p.provider ?? '').trim()
      if (!providerName) continue
      const pState = (p.state ?? '').toLowerCase()
      if (pState === 'revoked' || pState === 'error' || pState === 'needs_login') continue

      const models = Array.isArray(p.models)
        ? p.models.map((m) => (typeof m === 'string' ? m.trim() : '')).filter(Boolean)
        : []

      if (models.length > 0) {
        for (const modelName of models) {
          const id = deviceModelId(scope, device.id, providerName, modelName)
          if (seen.has(id)) continue
          seen.add(id)
          out.push({
            id,
            name: modelName,
            owned_by: ownerGroup,
            class: 'ours',
            inputs: ['text'],
            outputs: ['text'],
            description: owned
              ? `Private local AI on ${device.name} (${providerName})`
              : `Shared team AI on ${device.name} (${providerName})`,
          })
        }
        continue
      }

      const pScope = p.share_scope ?? device.share_scope
      const sharedOk = owned
        ? Boolean(p.shared) || pScope === 'devices' || pScope === 'team' || pScope === 'org' || p.kind === 'local_ai'
        : pScope === 'team' || pScope === 'org'
      if (device.routable && sharedOk) {
        const instance = (p.instance ?? '').trim() || providerName
        const id = deviceModelId(scope, device.id, providerName, instance)
        if (seen.has(id)) continue
        seen.add(id)
        out.push({
          id,
          name: p.plan ? `${providerName} (${p.plan})` : providerName,
          owned_by: ownerGroup,
          class: 'ours',
          inputs: ['text'],
          outputs: ['text'],
          description: owned
            ? `Private local AI on ${device.name} (${providerName})`
            : `Shared team AI on ${device.name} (${providerName})`,
        })
      }
    }
  }

  return out
}

/**
 * Extract normalized connected provider identifiers from `/v1/ai/connections`
 * and `/v1/devices/accounts?scope=team` (KMS keys owned or shared with team).
 */
export function extractConnectedProviders(
  connectionsPayload: unknown,
  accountsPayload?: unknown,
): Set<string> {
  const connected = new Set<string>()

  const connList: AiConnection[] = Array.isArray(connectionsPayload)
    ? connectionsPayload
    : connectionsPayload && typeof connectionsPayload === 'object'
      ? ((connectionsPayload as { connections?: AiConnection[]; providers?: AiConnection[]; data?: AiConnection[] }).connections ??
          (connectionsPayload as { providers?: AiConnection[] }).providers ??
          (connectionsPayload as { data?: AiConnection[] }).data ??
          [])
      : []

  for (const c of connList) {
    if (!c || typeof c !== 'object') continue
    const status = (c.status ?? '').toLowerCase()
    const isConnected =
      c.connected === true ||
      c.active === true ||
      c.enabled === true ||
      status === 'connected' ||
      status === 'active' ||
      status === 'ready'
    if (!isConnected) continue
    addProviderAliases(connected, c.provider ?? c.slug ?? c.id ?? c.name)
  }

  const acctList: TeamAccount[] = Array.isArray(accountsPayload)
    ? accountsPayload
    : accountsPayload && typeof accountsPayload === 'object'
      ? ((accountsPayload as { accounts?: TeamAccount[] }).accounts ?? [])
      : []

  for (const a of acctList) {
    if (!a || typeof a !== 'object') continue
    if (a.kind !== 'key') continue
    const owned = a.owned !== false
    const teamShared = a.share_scope === 'team' || a.share_scope === 'org'
    if (owned || teamShared) {
      addProviderAliases(connected, a.provider)
    }
  }

  return connected
}

/** Whether a catalog model belongs to an org-connected or team-shared provider. */
export function isConnectedProviderModel(
  model: Pick<Model, 'id' | 'owned_by'>,
  connectedProviders: ReadonlySet<string>,
): boolean {
  if (connectedProviders.size === 0) return false
  const owner = (model.owned_by ?? '').trim().toLowerCase().replace(/^~/, '')
  if (owner && connectedProviders.has(owner)) return true
  const id = (model.id ?? '').trim().toLowerCase()
  const slash = id.indexOf('/')
  if (slash > 0) {
    const prefix = id.slice(0, slash)
    if (connectedProviders.has(prefix)) return true
  }
  if (id.startsWith('claude') && connectedProviders.has('anthropic')) return true
  if ((id.startsWith('gpt-') || id.startsWith('o1') || id.startsWith('o3') || id.startsWith('o4')) && connectedProviders.has('openai')) return true
  if (id.startsWith('gemini') && connectedProviders.has('google')) return true
  if (id.startsWith('deepseek') && connectedProviders.has('deepseek')) return true
  if (id.startsWith('grok') && (connectedProviders.has('x-ai') || connectedProviders.has('xai'))) return true
  if (id.startsWith('mistral') && (connectedProviders.has('mistralai') || connectedProviders.has('mistral'))) return true
  return false
}

const CACHE_TTL_MS = 30_000

interface CacheEntry {
  key: string
  at: number
  value: TeamAiSnapshot
}

let cached: CacheEntry | null = null
let inflight: { key: string; promise: Promise<TeamAiSnapshot> } | null = null

export function clearTeamModelsCache(): void {
  cached = null
  inflight = null
}

function emptySnapshot(): TeamAiSnapshot {
  return {
    devices: [],
    models: [],
    connectedProviders: new Set<string>(),
    billingLink: null,
    deviceNames: new Map<string, string>(),
  }
}

async function readJsonOrNull<T>(
  fetcher: typeof fetch,
  url: string,
  headers: Record<string, string>,
  signal?: AbortSignal,
): Promise<T | null> {
  try {
    const res = await fetcher(url, { headers, signal })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

export async function fetchTeamAiSnapshot(opts: {
  apiBase: string
  token: string | null
  org?: string | null
  fetch?: typeof fetch
  signal?: AbortSignal
  force?: boolean
}): Promise<TeamAiSnapshot> {
  if (!opts.token) return emptySnapshot()
  const base = opts.apiBase.replace(/\/+$/, '')
  const key = `${base}|${opts.token.slice(-16)}|${opts.org ?? ''}`
  if (!opts.force && cached && cached.key === key && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.value
  }
  if (!opts.force && inflight && inflight.key === key) {
    return inflight.promise
  }

  const fetcher = opts.fetch ?? globalThis.fetch
  const headers: Record<string, string> = {
    Authorization: `Bearer ${opts.token}`,
    ...(opts.org ? { 'X-Org-Id': opts.org } : {}),
  }

  const run = (async (): Promise<TeamAiSnapshot> => {
    const [devicesRes, connectionsRes, accountsRes, billingRes] = await Promise.all([
      readJsonOrNull<{ devices?: TeamDevice[] }>(fetcher, `${base}/v1/devices?scope=team`, headers, opts.signal),
      readJsonOrNull<unknown>(fetcher, `${base}/v1/ai/connections`, headers, opts.signal),
      readJsonOrNull<unknown>(fetcher, `${base}/v1/devices/accounts?scope=team`, headers, opts.signal),
      readJsonOrNull<BillingLinkInfo>(fetcher, `${base}/v1/billing/link`, headers, opts.signal),
    ])

    const rawDevices = devicesRes?.devices ?? []
    const devices = Array.isArray(rawDevices) ? rawDevices.map(normalizeDevice) : []
    const deviceNames = new Map<string, string>()
    for (const d of devices) {
      if (d.id) deviceNames.set(d.id, d.name)
    }

    const value: TeamAiSnapshot = {
      devices,
      models: synthesizeDeviceModels(devices),
      connectedProviders: extractConnectedProviders(connectionsRes, accountsRes),
      billingLink: billingRes,
      deviceNames,
    }
    cached = { key, at: Date.now(), value }
    return value
  })()

  inflight = { key, promise: run }
  try {
    return await run
  } finally {
    if (inflight?.promise === run) inflight = null
  }
}

/**
 * React hook for Composer: loads linked personal + team-shared device models,
 * org-connected AI providers, and linked billing plan when signed in.
 */
export function useTeamModels(enabled: boolean): TeamAiSnapshot & { loading: boolean; refresh: () => void } {
  const [snap, setSnap] = useState<TeamAiSnapshot>(emptySnapshot)
  const [loading, setLoading] = useState(false)
  const [epoch, setEpoch] = useState(0)

  const refresh = useCallback(() => {
    clearTeamModelsCache()
    setEpoch((n) => n + 1)
  }, [])

  useEffect(() => {
    const token = bearer()
    if (!enabled || !token) {
      setSnap(emptySnapshot())
      setLoading(false)
      return
    }
    const ctrl = new AbortController()
    setLoading(true)
    void fetchTeamAiSnapshot({
      apiBase: api(),
      token,
      org: org(),
      signal: ctrl.signal,
      force: epoch > 0,
    })
      .then((next) => {
        if (!ctrl.signal.aborted) setSnap(next)
      })
      .catch(() => {
        // Degrade silently to empty snapshot.
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false)
      })
    return () => ctrl.abort()
  }, [enabled, epoch])

  return { ...snap, loading, refresh }
}

export interface StreamDeviceChatOptions {
  apiBase: string
  token: string | null
  org?: string | null
  modelId: string
  deviceName?: string
  messages: ReadonlyArray<{ role: string; content: unknown }>
  signal?: AbortSignal
  onDelta: (chunk: string) => void
  fetch?: typeof fetch
}

interface DispatchLease {
  zap: string
  provider?: string
  instance?: string
  lease?: string
  expires?: string
}

function offlineError(label: string): Error {
  return new Error(`${label} is offline — pick another model or reconnect the device`)
}

function extractChunkText(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return ''
  const rec = obj as {
    choices?: Array<{ delta?: { content?: unknown }; message?: { content?: unknown }; text?: unknown }>
    delta?: unknown
    message?: { content?: unknown }
    content?: unknown
  }
  const choice = rec.choices?.[0]
  if (typeof choice?.delta?.content === 'string') return choice.delta.content
  if (typeof choice?.message?.content === 'string') return choice.message.content
  if (typeof choice?.text === 'string') return choice.text
  if (typeof rec.delta === 'string') return rec.delta
  if (typeof rec.message?.content === 'string') return rec.message.content
  if (typeof rec.content === 'string') return rec.content
  return ''
}

/**
 * Dispatch a chat turn directly to a linked personal or team-shared device over
 * ZAP (`POST /v1/devices/{id}/dispatch` → `POST {zap}/v1/local-ai/chat`),
 * streaming SSE deltas into `onDelta` and always releasing the dispatch lease
 * in `finally`. Never falls back silently to cloud.
 */
export async function streamDeviceChat(opts: StreamDeviceChatOptions): Promise<string> {
  const parsed = parseDeviceModelId(opts.modelId)
  if (!parsed) {
    throw new Error(`Invalid device model identifier: ${opts.modelId}`)
  }
  const label = opts.deviceName?.trim() || parsed.deviceId
  const base = opts.apiBase.replace(/\/+$/, '')
  const fetcher = opts.fetch ?? globalThis.fetch
  const authHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    ...(opts.org ? { 'X-Org-Id': opts.org } : {}),
  }

  let leaseResp: DispatchLease
  try {
    const res = await fetcher(`${base}/v1/devices/${encodeURIComponent(parsed.deviceId)}/dispatch`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ provider: parsed.provider, instance: parsed.model }),
      signal: opts.signal,
    })
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error(`Not authorized to use ${label} (${res.status}).`)
      }
      throw offlineError(label)
    }
    leaseResp = (await res.json()) as DispatchLease
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e
    if (e instanceof Error && (e.message.includes('offline') || e.message.includes('Not authorized'))) throw e
    throw offlineError(label)
  }

  const zapBase = (leaseResp.zap ?? '').trim().replace(/\/+$/, '')
  if (!zapBase) throw offlineError(label)

  const releaseLease = async () => {
    if (!leaseResp.lease) return
    try {
      await fetcher(
        `${base}/v1/devices/${encodeURIComponent(parsed.deviceId)}/dispatch/${encodeURIComponent(leaseResp.lease)}`,
        {
          method: 'DELETE',
          headers: {
            ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
            ...(opts.org ? { 'X-Org-Id': opts.org } : {}),
          },
        },
      )
    } catch {
      // Best-effort lease release.
    }
  }

  let fullText = ''
  try {
    let chatRes: Response
    try {
      chatRes = await fetcher(`${zapBase}/v1/local-ai/chat`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          ...(leaseResp.lease ? { 'X-Hanzo-Lease': leaseResp.lease } : {}),
        },
        body: JSON.stringify({
          model: parsed.model,
          provider: leaseResp.provider ?? parsed.provider,
          instance: leaseResp.instance ?? parsed.model,
          messages: opts.messages,
          stream: true,
        }),
        signal: opts.signal,
      })
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') throw e
      throw offlineError(label)
    }

    if (!chatRes.ok) {
      if (chatRes.status === 404 || chatRes.status === 502 || chatRes.status === 503 || chatRes.status === 504) {
        throw offlineError(label)
      }
      const errText = await chatRes.text().catch(() => '')
      throw new Error(errText.trim() || `${label} returned ${chatRes.status}.`)
    }

    const ct = (chatRes.headers.get('content-type') || '').toLowerCase()
    if (ct.includes('application/json') || !chatRes.body) {
      const json = (await chatRes.json().catch(() => null)) as unknown
      const text = extractChunkText(json)
      if (text) {
        fullText += text
        opts.onDelta(text)
      }
      return fullText
    }

    const reader = chatRes.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let idx: number
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '').trim()
        buffer = buffer.slice(idx + 1)
        if (!line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (!payload || payload === '[DONE]') continue
        try {
          const piece = extractChunkText(JSON.parse(payload))
          if (piece) {
            fullText += piece
            opts.onDelta(piece)
          }
        } catch {
          // Skip malformed SSE frame.
        }
      }
    }

    buffer += decoder.decode()
    for (const rawLine of buffer.split('\n')) {
      const line = rawLine.replace(/\r$/, '').trim()
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      try {
        const piece = extractChunkText(JSON.parse(payload))
        if (piece) {
          fullText += piece
          opts.onDelta(piece)
        }
      } catch {
        // Ignore trailing partial frame.
      }
    }
    return fullText
  } finally {
    await releaseLease()
  }
}
