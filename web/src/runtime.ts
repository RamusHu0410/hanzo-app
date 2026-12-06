import type { Turn } from '@hanzo/app/lib/local'
import type { HanzoOssRuntimeConfig, PlacementPolicy } from './env.d.ts'

export type { PlacementPolicy } from './env.d.ts'

export const OSS_PLACEMENT_STORAGE_KEY = 'hanzo.oss.placement'
export const DEFAULT_LOCAL_MODEL = 'zen7'
export const DEFAULT_CLOUD_API_URL = 'https://api.hanzo.ai'
export const DEFAULT_IAM_URL = 'https://hanzo.ai'

export interface CapabilityState {
  available: boolean
  streaming?: boolean
  reason?: string
}

export interface CapabilitiesSnapshot {
  api_version: '1'
  placement: PlacementPolicy
  capabilities: {
    chat: CapabilityState
    embeddings: CapabilityState
    storage: CapabilityState
    agents: CapabilityState
    browser: CapabilityState
    billing: CapabilityState
  }
}

export interface ResolvedOssEndpoints {
  placement: PlacementPolicy
  apiOrigin: string
  iamOrigin: string
  siteOrigin: string
  clientId: string
}

/** Normalize legacy issuer URLs onto unified `https://hanzo.ai`. */
export function normalizeIamOrigin(raw?: string): string {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '')
  if (!cleaned || cleaned === 'https://hanzo.id' || cleaned === 'http://hanzo.id') {
    return DEFAULT_IAM_URL
  }
  return cleaned
}

export function normalizePlacementPolicy(raw?: string | null): PlacementPolicy | null {
  const v = (raw ?? '').trim().toLowerCase()
  if (v === 'private' || v === 'sovereign' || v === 'hybrid' || v === 'cloud') return v
  if (v === 'local') return 'private'
  return null
}

export function readStoredPlacement(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): PlacementPolicy | null {
  try {
    return normalizePlacementPolicy(storage?.getItem(OSS_PLACEMENT_STORAGE_KEY))
  } catch {
    return null
  }
}

export function writeStoredPlacement(
  placement: PlacementPolicy,
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): void {
  try {
    storage?.setItem(OSS_PLACEMENT_STORAGE_KEY, placement)
  } catch {
    // ignore storage restrictions
  }
}

export function resolveOssEndpoints(opts: {
  config?: HanzoOssRuntimeConfig
  locationOrigin?: string
  locationHostname?: string
  storedPlacement?: PlacementPolicy | null
}): ResolvedOssEndpoints {
  const cfg = opts.config ?? {}
  const host = (opts.locationHostname ?? '127.0.0.1').toLowerCase()
  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host.endsWith('.zt') ||
    host.endsWith('.local')
  const origin = (opts.locationOrigin ?? 'http://127.0.0.1:3000').replace(/\/+$/, '')

  const configured = normalizePlacementPolicy(cfg.placement)
  const placement: PlacementPolicy =
    configured === 'sovereign'
      ? 'sovereign'
      : opts.storedPlacement ?? configured ?? (isLocalHost ? 'private' : 'cloud')

  const iamOrigin = normalizeIamOrigin(cfg.iamHost)
  const siteOrigin = (cfg.siteHost ?? DEFAULT_IAM_URL).trim().replace(/\/+$/, '') || DEFAULT_IAM_URL
  const clientId = (cfg.clientId ?? 'hanzo-app').trim() || 'hanzo-app'

  // Single canonical `/v1` API origin: same-origin runtime on local/ZT/LAN hosts,
  // or configured/hosted API origin on remote deployments. Zero backend-specific URLs.
  const apiOrigin = cfg.apiHost?.trim()
    ? cfg.apiHost.trim().replace(/\/+$/, '')
    : isLocalHost
      ? origin
      : DEFAULT_CLOUD_API_URL

  return {
    placement,
    apiOrigin,
    iamOrigin,
    siteOrigin,
    clientId,
  }
}

/**
 * Discover available product capabilities via canonical `GET /v1/capabilities`
 * (HIP-0119 §3). Never assumes internal service ports, URLs, or topology.
 */
export async function fetchCapabilities(opts: {
  apiOrigin?: string
  placement?: PlacementPolicy
  fetchImpl?: typeof fetch
} = {}): Promise<CapabilitiesSnapshot> {
  const fetchImpl = opts.fetchImpl ?? fetch
  const base = (opts.apiOrigin ?? '').replace(/\/+$/, '')
  const placement = opts.placement ?? 'private'
  const fallback: CapabilitiesSnapshot = {
    api_version: '1',
    placement,
    capabilities: {
      chat: { available: false, streaming: true, reason: 'runtime_unreachable' },
      embeddings: { available: false, reason: 'runtime_unreachable' },
      storage: { available: false, reason: 'runtime_unreachable' },
      agents: { available: false, reason: 'runtime_unreachable' },
      browser: { available: false, reason: 'runtime_unreachable' },
      billing: { available: false, reason: 'offline' },
    },
  }
  try {
    const res = await fetchImpl(`${base}/v1/platform/capabilities`, {
      cache: 'no-store',
      headers: { 'X-Hanzo-Placement': placement },
    })
    if (!res.ok) return fallback
    const data = (await res.json()) as Partial<CapabilitiesSnapshot>
    if (data?.api_version !== '1' || !data.capabilities) return fallback
    return {
      api_version: '1',
      placement: normalizePlacementPolicy(data.placement) ?? placement,
      capabilities: {
        chat: data.capabilities.chat ?? fallback.capabilities.chat,
        embeddings: data.capabilities.embeddings ?? fallback.capabilities.embeddings,
        storage: data.capabilities.storage ?? fallback.capabilities.storage,
        agents: data.capabilities.agents ?? fallback.capabilities.agents,
        browser: data.capabilities.browser ?? fallback.capabilities.browser,
        billing: data.capabilities.billing ?? fallback.capabilities.billing,
      },
    }
  } catch {
    return fallback
  }
}

/**
 * Submit a single canonical chat completion request to `POST /v1/chat/completions`.
 * The runtime resolves execution under the active placement policy (`X-Hanzo-Placement`);
 * the browser never constructs backend-specific URLs or performs client-side fallback.
 * Supports both SSE streaming (`stream: true` + `onDelta`) and JSON (`stream: false`).
 */
export async function sendChatCompletion(opts: {
  messages: Turn[]
  model?: string
  placement?: PlacementPolicy
  stream?: boolean
  onDelta?: (delta: string) => void
  signal: AbortSignal
  apiOrigin?: string
  fetchImpl?: typeof fetch
}): Promise<string> {
  const fetchImpl = opts.fetchImpl ?? fetch
  const base = (opts.apiOrigin ?? '').replace(/\/+$/, '')
  const placement = opts.placement ?? 'private'
  const wantStream = opts.stream ?? Boolean(opts.onDelta)

  const res = await fetchImpl(`${base}/v1/ai/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: wantStream ? 'text/event-stream, application/json' : 'application/json',
      'X-Hanzo-Placement': placement,
    },
    body: JSON.stringify({
      model: opts.model || DEFAULT_LOCAL_MODEL,
      messages: opts.messages,
      stream: wantStream,
    }),
    signal: opts.signal,
  })

  if (!res.ok) {
    const errBody = await res.text().catch(() => '')
    let message = `Chat request failed with HTTP ${res.status}`
    try {
      const parsed = JSON.parse(errBody) as { error?: { message?: string } | string }
      if (typeof parsed.error === 'string') message = parsed.error
      else if (parsed.error?.message) message = parsed.error.message
    } catch {
      if (errBody) message = `${message}: ${errBody.slice(0, 180)}`
    }
    throw new Error(message)
  }

  const contentType = res.headers.get('content-type') || ''
  if (contentType.includes('text/event-stream') && res.body) {
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let full = ''
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (!payload || payload === '[DONE]') continue
        try {
          const chunk = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>
          }
          const delta = chunk.choices?.[0]?.delta?.content ?? chunk.choices?.[0]?.message?.content ?? ''
          if (delta) {
            full += delta
            opts.onDelta?.(delta)
          }
        } catch {
          // ignore malformed SSE keepalive frames
        }
      }
    }
    const trimmed = full.trim()
    if (!trimmed) throw new Error('Runtime returned an empty streamed response.')
    return trimmed
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const text = data.choices?.[0]?.message?.content?.trim()
  if (!text) throw new Error('Runtime returned an empty response.')
  return text
}
