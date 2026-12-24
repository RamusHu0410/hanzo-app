// What the Status mod reads, and how it reads it. Plain functions over the
// @hanzo/ai client, so the pane stays a view and this file is tested without React.
//
// Three authenticated /v1 calls, all on the reader's session through the
// client the shell's AiProvider holds:
//   GET /v1/agents/targets        the org's machines   (client.machines.list)
//   GET /v1/models                the model catalogue  (client.models.list)
//   GET /v1/platform/capabilities the runtime's lanes  (client.http.raw: any /v1 path)
// Each is read on its own, so one that fails is named and the others still show.

import type { AiClient, Machine, Model } from '@hanzo/ai'

/** One lane the runtime says it has (`/v1/platform/capabilities`). */
export interface Lane {
  available: boolean
  streaming?: boolean
}

export interface Runtime {
  placement: string
  lanes: Record<string, Lane>
}

/** One read: its answer, or why there is none. */
export type Read<T> = { ok: true; value: T } | { ok: false; error: string }

export interface Status {
  machines: Read<Machine[]>
  models: Read<Model[]>
  runtime: Read<Runtime>
  /** When the reads came back, ms since the epoch. */
  at: number
}

/** The client surface this mod uses: a narrow slice of AiClient, so a test can stand one in. */
export type StatusClient = {
  machines: Pick<AiClient['machines'], 'list'>
  models: Pick<AiClient['models'], 'list'>
  http: Pick<AiClient['http'], 'raw'>
}

const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e))

async function read<T>(work: () => Promise<T>): Promise<Read<T>> {
  try {
    return { ok: true, value: await work() }
  } catch (e) {
    return { ok: false, error: reason(e) }
  }
}

/** `/v1/platform/capabilities` folded to its placement and lanes. */
export function runtimeOf(body: unknown): Runtime {
  const b = (body ?? {}) as { placement?: unknown; capabilities?: Record<string, unknown> }
  const lanes: Record<string, Lane> = {}
  for (const [name, lane] of Object.entries(b.capabilities ?? {})) {
    const l = (lane ?? {}) as { available?: unknown; streaming?: unknown }
    lanes[name] = { available: l.available === true, ...(typeof l.streaming === 'boolean' ? { streaming: l.streaming } : {}) }
  }
  return { placement: typeof b.placement === 'string' && b.placement ? b.placement : 'unknown', lanes }
}

async function capabilities(client: StatusClient, signal?: AbortSignal): Promise<Runtime> {
  const res = await client.http.raw({ path: '/v1/platform/capabilities', signal })
  if (!res.ok) throw new Error(`capabilities answered ${res.status}`)
  return runtimeOf(await res.json())
}

/** Reads all three at once; never throws. */
export async function readStatus(client: StatusClient, signal?: AbortSignal, now: () => number = Date.now): Promise<Status> {
  const [machines, models, runtime] = await Promise.all([
    read(() => client.machines.list({ signal })),
    read(() => client.models.list({ signal })),
    read(() => capabilities(client, signal)),
  ])
  return { machines, models, runtime, at: now() }
}

/** How a machine reads at a glance. */
export type Health = 'online' | 'busy' | 'stale' | 'offline' | 'unknown'

/** A machine's metrics older than this read as stale, ms. */
export const STALE = 5 * 60_000

/** A machine's health from its status, running sessions and the age of its metrics. */
export function health(m: Machine, now: number = Date.now()): Health {
  const s = (m.status ?? '').toLowerCase()
  if (s === 'offline' || s === 'down' || s === 'error' || s === 'stopped') return 'offline'
  if (m.metricsAt) {
    const age = now - Date.parse(m.metricsAt)
    if (Number.isFinite(age) && age > STALE) return 'stale'
  }
  if ((m.running ?? 0) > 0) return 'busy'
  if (s === 'online' || s === 'ready' || s === 'running' || s === 'active' || s === 'idle') return 'online'
  return 'unknown'
}

export interface Summary {
  total: number
  byHealth: Record<Health, number>
  /** Sessions running across the fleet right now. */
  running: number
}

/** The fleet in numbers. */
export function summarize(machines: readonly Machine[], now: number = Date.now()): Summary {
  const byHealth: Record<Health, number> = { online: 0, busy: 0, stale: 0, offline: 0, unknown: 0 }
  let running = 0
  for (const m of machines) {
    byHealth[health(m, now)] += 1
    running += m.running ?? 0
  }
  return { total: machines.length, byHealth, running }
}

/** "just now", "42s ago", "3m ago", "2h ago". */
export function ago(then: number, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - then) / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  return `${Math.round(m / 60)}h ago`
}
