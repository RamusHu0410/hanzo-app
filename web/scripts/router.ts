import type { PlacementPolicy } from '../src/env.d.ts'

export interface RegisteredOperation {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  readonly path: string
  readonly prefix?: boolean
  readonly kind: 'native' | 'inference' | 'node' | 'platform'
  readonly streaming?: boolean
  readonly retryableOnConnectError?: boolean
}

/**
 * Authoritative local runtime operation registry (HIP-0119 §2 / HIP-0128 §1).
 * `/v1/<svc>` is the ONLY canonical first-party namespace. Flat `/v1/*` routes
 * (`/v1/models`, `/v1/chat/completions`, `/v1/embeddings`, `/v1/decisions`,
 * `/v1/health`), alias namespaces (`/v1/identity/*`, `/v1/secrets/*`),
 * `/__local/*`, `/__cloud/*`, and `/api/*` fail closed with structured 404 JSON.
 */
export const REGISTERED_OPERATIONS: readonly RegisteredOperation[] = [
  { method: 'GET', path: '/v1/platform/health', kind: 'native' },
  { method: 'GET', path: '/v1/platform/capabilities', kind: 'native' },
  { method: 'GET', path: '/v1/ai/models', kind: 'inference', retryableOnConnectError: true },
  { method: 'POST', path: '/v1/ai/chat/completions', kind: 'inference', streaming: true, retryableOnConnectError: true },
  { method: 'POST', path: '/v1/ai/embeddings', kind: 'inference', retryableOnConnectError: true },
  { method: 'POST', path: '/v1/ai/decisions', kind: 'inference', retryableOnConnectError: true },
  { method: 'POST', path: '/v1/ai/responses', kind: 'inference', streaming: true, retryableOnConnectError: true },
  { method: 'GET', path: '/v1/node', prefix: true, kind: 'node' },
  { method: 'POST', path: '/v1/node', prefix: true, kind: 'node' },
  { method: 'GET', path: '/v1/iam/', prefix: true, kind: 'platform' },
  { method: 'POST', path: '/v1/iam/', prefix: true, kind: 'platform' },
  { method: 'GET', path: '/v1/kms/', prefix: true, kind: 'platform' },
  { method: 'POST', path: '/v1/kms/', prefix: true, kind: 'platform' },
  { method: 'GET', path: '/v1/bridge/', prefix: true, kind: 'platform' },
  { method: 'POST', path: '/v1/bridge/', prefix: true, kind: 'platform' },
  { method: 'GET', path: '/v1/user', prefix: true, kind: 'platform' },
  { method: 'GET', path: '/v1/usage', prefix: true, kind: 'platform' },
  { method: 'GET', path: '/v1/conversations', prefix: true, kind: 'platform' },
  { method: 'POST', path: '/v1/conversations', prefix: true, kind: 'platform' },
  { method: 'PATCH', path: '/v1/conversations', prefix: true, kind: 'platform' },
  { method: 'DELETE', path: '/v1/conversations', prefix: true, kind: 'platform' },
  { method: 'GET', path: '/v1/agents', prefix: true, kind: 'platform' },
  { method: 'POST', path: '/v1/agents', prefix: true, kind: 'platform' },
  { method: 'GET', path: '/v1/files', prefix: true, kind: 'platform' },
  { method: 'POST', path: '/v1/files', prefix: true, kind: 'platform' },
]

export function normalizePlacement(raw?: string | null, fallback: PlacementPolicy = 'private'): PlacementPolicy {
  const v = (raw ?? '').trim().toLowerCase()
  if (v === 'private' || v === 'sovereign' || v === 'hybrid' || v === 'cloud') return v
  if (v === 'local') return 'private'
  return fallback
}

export function matchRegisteredOperation(method: string, pathname: string): RegisteredOperation | null {
  const m = method.toUpperCase()
  for (const op of REGISTERED_OPERATIONS) {
    if (op.method !== m) continue
    if (op.prefix) {
      if (pathname === op.path.replace(/\/$/, '') || pathname.startsWith(op.path)) {
        return op
      }
    } else if (pathname === op.path) {
      return op
    }
  }
  return null
}

export function isApiNamespace(pathname: string): boolean {
  return (
    pathname === '/v1' ||
    pathname.startsWith('/v1/') ||
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/zap' ||
    pathname.startsWith('/zap/') ||
    pathname.startsWith('/__local/') ||
    pathname.startsWith('/__cloud/')
  )
}

export interface ExecutionTarget {
  readonly kind: 'local' | 'cloud'
  readonly name: 'engine' | 'hanzod' | 'cloud'
  readonly origin: URL
  readonly openaiAdapter?: boolean
}

export function upstreamPathForTarget(target: ExecutionTarget, rawUrl: string): string {
  if (!target.openaiAdapter) return rawUrl
  const qIdx = rawUrl.indexOf('?')
  const path = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl
  const query = qIdx >= 0 ? rawUrl.slice(qIdx) : ''
  if (
    path === '/v1/ai/models' ||
    path === '/v1/ai/chat/completions' ||
    path === '/v1/ai/embeddings' ||
    path === '/v1/ai/responses'
  ) {
    return `/v1/${path.slice('/v1/ai/'.length)}${query}`
  }
  return rawUrl
}

export interface ExecutionPlan {
  readonly allowed: boolean
  readonly placement: PlacementPolicy
  readonly targets: readonly ExecutionTarget[]
  readonly denyStatus?: number
  readonly denyCode?: string
  readonly denyMessage?: string
}

export function resolveExecutionPlan(opts: {
  serverPlacement: PlacementPolicy
  lockPlacement?: boolean
  requestedPlacement?: string | null
  operation: RegisteredOperation
  localTargets: readonly ExecutionTarget[]
  cloudTarget: ExecutionTarget
}): ExecutionPlan {
  const requested = opts.requestedPlacement ? normalizePlacement(opts.requestedPlacement, opts.serverPlacement) : null

  const locked = opts.lockPlacement || opts.serverPlacement === 'sovereign'
  if (locked && requested && (requested === 'cloud' || requested === 'hybrid')) {
    return {
      allowed: false,
      placement: opts.serverPlacement,
      targets: [],
      denyStatus: 403,
      denyCode: 'placement_denied',
      denyMessage: `Placement policy "${opts.serverPlacement}" prohibits remote execution.`,
    }
  }

  const effective: PlacementPolicy = locked ? opts.serverPlacement : (requested ?? opts.serverPlacement)

  if (effective === 'cloud') {
    return {
      allowed: true,
      placement: effective,
      targets: [opts.cloudTarget],
    }
  }

  if (effective === 'private' || effective === 'sovereign') {
    const orderedLocal = opts.operation.retryableOnConnectError
      ? opts.localTargets
      : opts.localTargets.slice(0, 1)
    return {
      allowed: true,
      placement: effective,
      targets: orderedLocal,
    }
  }

  const ordered = opts.operation.retryableOnConnectError
    ? [...opts.localTargets, opts.cloudTarget]
    : [...opts.localTargets.slice(0, 1), opts.cloudTarget]
  return {
    allowed: true,
    placement: effective,
    targets: ordered,
  }
}

export interface CapabilityEntry {
  available: boolean
  streaming?: boolean
  reason?: string
}

export interface CapabilitiesPayload {
  api_version: '1'
  placement: PlacementPolicy
  capabilities: {
    chat: CapabilityEntry
    embeddings: CapabilityEntry
    storage: CapabilityEntry
    agents: CapabilityEntry
    browser: CapabilityEntry
    billing: CapabilityEntry
  }
}

export function buildCapabilitiesResponse(opts: {
  placement: PlacementPolicy
  hanzodOnline: boolean
  engineOnline: boolean
  cloudReachable: boolean
}): CapabilitiesPayload {
  const localReady = opts.engineOnline || opts.hanzodOnline
  const remoteAllowed = opts.placement === 'cloud' || opts.placement === 'hybrid'
  const inferenceAvailable = localReady || (remoteAllowed && opts.cloudReachable)
  const offlineReason = remoteAllowed ? 'upstream_unavailable' : 'local_runtime_offline'

  return {
    api_version: '1',
    placement: opts.placement,
    capabilities: {
      chat: inferenceAvailable
        ? { available: true, streaming: true }
        : { available: false, streaming: true, reason: offlineReason },
      embeddings: inferenceAvailable
        ? { available: true }
        : { available: false, reason: offlineReason },
      storage: opts.hanzodOnline || (remoteAllowed && opts.cloudReachable)
        ? { available: true }
        : { available: false, reason: 'not_configured' },
      agents: opts.hanzodOnline || (remoteAllowed && opts.cloudReachable)
        ? { available: true }
        : { available: false, reason: offlineReason },
      browser: opts.hanzodOnline
        ? { available: true }
        : { available: false, reason: 'not_configured' },
      billing: remoteAllowed && opts.cloudReachable
        ? { available: true }
        : { available: false, reason: remoteAllowed ? 'upstream_unavailable' : 'offline' },
    },
  }
}

export function buildHealthResponse(opts: {
  placement: PlacementPolicy
  hanzodOnline: boolean
  engineOnline: boolean
  cloudReachable: boolean
}): {
  status: 'ok' | 'degraded'
  api_version: '1'
  placement: PlacementPolicy
  ready: boolean
} {
  const remoteAllowed = opts.placement === 'cloud' || opts.placement === 'hybrid'
  const ready = opts.hanzodOnline || opts.engineOnline || (remoteAllowed && opts.cloudReachable)
  return {
    status: ready ? 'ok' : 'degraded',
    api_version: '1',
    placement: opts.placement,
    ready,
  }
}
