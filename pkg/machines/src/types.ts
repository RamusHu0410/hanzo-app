/**
 * The shapes of `/v1/devices` and provider usage. Usage is Hanzo Dev's usage
 * model (`@hanzodev/usage` schema.ts) plus the machine registry's own fields.
 */

/** The kinds `/v1/devices` links: a person's endpoints, and `node`, the org's fleet. */
export type MachineKind = 'desktop' | 'mobile' | 'tablet' | 'browser' | 'cli' | 'node'
export type MachineState = 'online' | 'offline' | 'revoked'
export type AccountKind = 'login' | 'key' | 'local_ai'
export type ShareScope = 'private' | 'devices' | 'team' | 'org'
export type ListScope = 'mine' | 'team'

/** What a provider account may be used for. `local` is the fail-closed default. */
export type RouteClass = 'local' | 'desktop' | 'key' | 'cell'

/** Where a person is looking from. `web` is hanzo.app, hanzo.team and hanzo.bot. */
export type Surface = 'extension' | 'desktop' | 'web'

export interface ProviderState {
  provider: string
  instance: string
  kind: AccountKind
  state: string
  plan?: string
  shared?: boolean
  share_scope?: ShareScope
  models?: string[]
}

export interface Machine {
  id: string
  kind: MachineKind
  name: string
  os: string
  arch?: string
  version?: string
  state: MachineState
  routable?: boolean
  last_seen?: string
  linked_at: string
  zap?: string
  share_scope?: ShareScope
  owned?: boolean
  owner_label?: string
  /** Linked by the org's application identity: an org admin revokes it, never a member. */
  fleet?: boolean
  accelerator?: string
  providers: ProviderState[]
}

/** A login a machine detected, a local AI runtime, or a key held in Hanzo KMS: `GET /v1/devices/accounts`. */
export interface Account {
  id: string
  provider: string
  kind: AccountKind
  label?: string
  fingerprint?: string
  created?: string
  classes: RouteClass[]
  sourceId?: string
  instance?: string
  state?: string
  plan?: string
  shared?: boolean
  share_scope?: ShareScope
  owned?: boolean
  owner_label?: string
}

export interface Window {
  kind: 'session' | 'daily' | 'weekly' | 'monthly' | 'credits' | 'other'
  label: string
  usedPercent: number
  windowMinutes?: number
  resetsAt?: string
}

export interface Snapshot {
  sourceId: string
  provider: string
  fetchedAt: string
  source: string
  plan?: string
  windows: Window[]
  credits?: { currency: string; balance?: number; spent?: number; limit?: number }
  status?: { indicator: string; description?: string }
  error?: string
}

export interface Row {
  key: string
  inputTokens: number
  outputTokens: number
  cacheTokens: number
  costUsd: number
}

export interface Usage {
  rows: Row[]
  snapshots: Snapshot[]
}

export type By = 'machine' | 'provider' | 'model' | 'user'

/** The ranges the view offers, in days. */
export const RANGES = [7, 30] as const
export type Range = (typeof RANGES)[number]

/** Whether a provider account can run a session here, and the one line that says why not (or how). */
export interface Availability {
  usable: boolean
  reason?: string
}

/** What choosing a provider account returns: `/v1/dev`'s `execution` field. */
export type Choice =
  | { via: 'cell' }
  | { via: 'key'; account: string }
  | { via: 'desktop'; source: string; instance: string }
