import type { PlacementPolicy } from '../src/env.d.ts'

export interface RegisteredOperation {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  readonly path: string
  readonly prefix?: boolean
  readonly kind: 'native' | 'inference' | 'platform'
  readonly streaming?: boolean
  readonly retryableOnConnectError?: boolean
}

/**
 * Authoritative local runtime operation allowlist (HIP-0119 §2 / §3a).
 * Unregistered `/v1/*` paths fail closed with structured 404 JSON rather than
 * arbitrary upstream proxying or SPA HTML fallback.
 */
export const REGISTERED_OPERATIONS: readonly RegisteredOperation[] = [
  { method: 'GET', path: '/v1/health', kind: 'native' },
  { method: 'GET', path: '/v1/capabilities', kind: 'native' },
  { method: 'GET', path: '/v1/models', kind: 'inference', retryableOnConnectError: true },
  { method: 'POST', path: '/v1/chat/completions', kind: 'inference', streaming: true, retryableOnConnectError: true },
  { method: 'POST', path: '/v1/embeddings', kind: 'inference', retryableOnConnectError: true },
  { method: 'POST', path: '/v1/responses', kind: 'inference', streaming: true, retryableOnConnectError: true },
  { method: 'GET', path: '/v1/iam/', prefix: true, kind: 'platform' },
  { method: 'POST', path: '/v1/iam/', prefix: true, kind: 'platform' },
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
}

export interface ExecutionPlan {
  readonly allowed: boolean
  readonly placement: PlacementPolicy
  readonly targets: readonly ExecutionTarget[]
  readonly denyStatus?: number
  readonly denyCode?: string
  readonly denyMessage?: string
}

/**
 * Resolve upstream execution targets strictly from explicit placement policy.
 *
 * Security invariants (HIP-0119 §3a / HIP-0510):
 * - Bearer token presence NEVER upgrades `private` or `sovereign` to `cloud`.
 * - `private` and `sovereign` NEVER include cloud fallback targets.
 * - `sovereign` (or locked `private`) refuses client requests attempting to
 *   escalate to `hybrid`/`cloud` with HTTP 403 (`placement_denied`).
 * - Non-retryable mutations never fan out across multiple upstreams.
 */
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

  // Hybrid: local first, then explicitly granted cloud target.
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

/**
 * Build the HIP-0119 `/v1/capabilities` response.
 * Intentionally omits internal ports, service URLs, credentials, and host topology.
 */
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
