/**
 * The cloud client: `GET /v1/devices`, `GET /v1/devices/usage`,
 * `GET|POST|DELETE /v1/devices/accounts`, `DELETE /v1/devices/{id}`. The host
 * names the gateway and holds the IAM token; nothing here signs anyone in.
 */
import type { Account, By, ListScope, Machine, ProviderState, Range, ShareScope, Usage } from './types'

export interface ClientOptions {
  /** The gateway's origin, e.g. https://api.hanzo.ai. */
  apiBase: string
  /** The IAM bearer, or a function that reads it when a request is made. */
  token: string | null | (() => string | null)
  /** The organization the person works in, sent as X-Org-Id. */
  org?: string | null | (() => string | null)
  fetch?: typeof fetch
}

export interface ListOptions {
  signal?: AbortSignal
  scope?: ListScope
}

/** A read the cloud refused or could not answer. `status` is 0 for a network failure. */
export class MachinesError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const read = <T,>(v: T | (() => T)): T => (typeof v === 'function' ? (v as () => T)() : v)

const VALID_SCOPES = new Set<ShareScope>(['private', 'devices', 'team', 'org'])

function normalizeScope(raw: unknown, fallbackShared?: boolean): ShareScope {
  if (typeof raw === 'string' && VALID_SCOPES.has(raw as ShareScope)) return raw as ShareScope
  return fallbackShared ? 'devices' : 'private'
}

function normalizeProvider(p: ProviderState): ProviderState {
  return {
    ...p,
    ...(p.share_scope ? { share_scope: normalizeScope(p.share_scope, p.shared) } : {}),
    ...(Array.isArray(p.models) ? { models: p.models.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) } : {}),
  }
}

function normalizeMachine(m: Machine): Machine {
  const providers = (m.providers ?? []).map(normalizeProvider)
  return {
    ...m,
    owned: typeof m.owned === 'boolean' ? m.owned : true,
    share_scope: normalizeScope(m.share_scope, providers.some((p) => p.shared)),
    providers,
  }
}

function normalizeAccount(a: Account): Account {
  return {
    ...a,
    classes: a.classes?.length ? a.classes : ['local'],
    owned: typeof a.owned === 'boolean' ? a.owned : true,
    share_scope: normalizeScope(a.share_scope, a.shared),
  }
}

function parseListOptions(opts?: AbortSignal | ListOptions): ListOptions {
  if (!opts) return {}
  if (typeof AbortSignal !== 'undefined' && opts instanceof AbortSignal) return { signal: opts }
  if ('aborted' in opts && typeof (opts as AbortSignal).addEventListener === 'function') return { signal: opts as AbortSignal }
  return opts as ListOptions
}

function withScope(path: string, scope?: ListScope): string {
  return scope === 'team' ? `${path}?scope=team` : path
}

/** The window a range reads: the last `days` days up to `now`. */
export function span(days: number, now = new Date()): { from: string; to: string } {
  return { from: new Date(now.getTime() - days * 86_400_000).toISOString(), to: now.toISOString() }
}

export function createClient(opts: ClientOptions) {
  const base = opts.apiBase.replace(/\/+$/, '')
  const get = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>) }
    const token = read(opts.token)
    if (token) headers.Authorization = `Bearer ${token}`
    const org = read(opts.org ?? null)
    if (org) headers['X-Org-Id'] = org
    let res: Response
    try {
      res = await get(`${base}${path}`, { ...init, headers })
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      throw new MachinesError('Could not reach Hanzo.', 0)
    }
    if (!res.ok) throw new MachinesError(`Hanzo answered ${res.status}.`, res.status)
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
  }

  return {
    /** Whether a token is held: the view asks before it reads. */
    signedIn: (): boolean => Boolean(read(opts.token)),

    /** The caller's devices (plus team-shared devices and the org's fleet nodes when `scope: 'team'`), newest heartbeat first. */
    async machines(optsOrSignal?: AbortSignal | ListOptions): Promise<Machine[]> {
      const { signal, scope } = parseListOptions(optsOrSignal)
      const body = await call<{ devices?: Machine[] }>(withScope('/v1/devices', scope), { signal })
      return (body.devices ?? []).map(normalizeMachine)
    },

    /** Update the sharing scope for a linked device (`private | devices | team | org`). */
    async setDeviceShare(id: string, share_scope: ShareScope): Promise<Machine> {
      const body = await call<Machine | { device?: Machine }>(`/v1/devices/${encodeURIComponent(id)}/share`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ share_scope }),
      })
      const raw = body && typeof body === 'object' && 'device' in body && body.device ? body.device : (body as Machine)
      return normalizeMachine(raw)
    },

    /** Revoke a linked machine: the cloud drops its routes and answers 410 to the next heartbeat. */
    async revoke(id: string): Promise<void> {
      await call<void>(`/v1/devices/${encodeURIComponent(id)}`, { method: 'DELETE' })
    },

    /** Every provider login the caller's machines detected and every key in KMS (plus team-shared when `scope: 'team'`). A missing class list is `local`. */
    async accounts(optsOrSignal?: AbortSignal | ListOptions): Promise<Account[]> {
      const { signal, scope } = parseListOptions(optsOrSignal)
      const body = await call<{ accounts?: Account[] }>(withScope('/v1/devices/accounts', scope), { signal })
      return (body.accounts ?? []).map(normalizeAccount)
    },

    /** Update the sharing scope for a provider account or KMS key (`private | devices | team | org`). */
    async setAccountShare(id: string, share_scope: ShareScope): Promise<Account> {
      const body = await call<Account | { account?: Account }>(`/v1/devices/accounts/${encodeURIComponent(id)}/share`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ share_scope }),
      })
      const raw = body && typeof body === 'object' && 'account' in body && body.account ? body.account : (body as Account)
      return normalizeAccount(raw)
    },

    /** Seal a key into KMS. The value is sent once and never returned. */
    async addKey(key: { provider: string; label: string; value: string }): Promise<Account> {
      return normalizeAccount(
        await call<Account>('/v1/devices/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...key, kind: 'key' }),
        }),
      )
    },

    /** Delete a key (its KMS secret first, then the row). */
    async removeAccount(id: string): Promise<void> {
      await call<void>(`/v1/devices/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' })
    },

    /** Totals by `by`, and the latest snapshot per (machine, provider). Counts that are not numbers read as 0. */
    async usage(by: By, range: Range, now = new Date(), signal?: AbortSignal): Promise<Usage> {
      const { from, to } = span(range, now)
      const q = new URLSearchParams({ by, from, to })
      const body = await call<Partial<Usage>>(`/v1/devices/usage?${q}`, { signal })
      return {
        rows: (body.rows ?? []).map((r) => ({
          key: String(r.key),
          inputTokens: num(r.inputTokens),
          outputTokens: num(r.outputTokens),
          cacheTokens: num(r.cacheTokens),
          costUsd: num(r.costUsd),
        })),
        snapshots: (body.snapshots ?? []).map((s) => ({ ...s, windows: s.windows ?? [] })),
      }
    },
  }
}

export type Client = ReturnType<typeof createClient>
