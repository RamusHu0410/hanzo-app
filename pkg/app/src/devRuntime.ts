// The runtime behind Dev for this person: one interface, `DevRuntime` (@hanzo/dev),
// resolved in order.
//
//   local    the host's own Dev (where().runtime): Hanzo Desktop's computer.
//   machine  a computer they linked with `hanzo link` (Hanzo Link): the first of
//            GET /v1/devices that is online and publishes a ZAP endpoint.
//   cell     their cloud sandbox: POST /v1/dev/sessions leases it and answers
//            { id, label, zap, sandbox } (HIP-1330); DELETE /v1/dev/sessions/:id
//            releases it. A lease creates state, so it is asked for only when no
//            machine is linked. Refused or unavailable is no cell, never an error.
//   null     neither: Dev's own start state.
//
// Both are reached over ZAP (WebTransport) with the person's Hanzo IAM bearer.

import { useEffect, useState } from 'react'
import type { DevRuntime } from '@hanzo/dev'
import { api } from './lib/api'
import { bearer } from './lib/session'
import { where } from './where'

/** A linked computer, as `GET /v1/devices` lists it (Hanzo Link). */
interface MachineRow {
  id: string
  kind?: string
  name?: string
  state?: string
  zap?: string
}

export interface RuntimeHost {
  api?: string
  org?: string | null
  token?: () => string | null
}

interface Lease {
  id: string
  label?: string
  zap: string
  sandbox?: string
}

const origin = (host: string): string => (/^https?:\/\//.test(host) ? host : `https://${host}`)

const headers = (host?: RuntimeHost | null): HeadersInit | null => {
  const tok = host?.token?.() ?? bearer()
  if (!tok) return null
  return host?.org ? { Authorization: `Bearer ${tok}`, 'X-Org-Id': host.org } : { Authorization: `Bearer ${tok}` }
}

async function call<T>(method: string, path: string, signal?: AbortSignal, host?: RuntimeHost | null): Promise<T | null> {
  const auth = headers(host)
  if (!auth) return null
  const base = (host?.api ?? api()).replace(/\/+$/, '')
  try {
    const res = await fetch(`${base}${path}`, { method, headers: auth, cache: 'no-store', signal })
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

async function callDetailed<T>(method: string, path: string, signal?: AbortSignal, host?: RuntimeHost | null): Promise<T> {
  const auth = headers(host)
  if (!auth) throw new Error('Sign in to start a Cloud Dev session.')
  const base = (host?.api ?? api()).replace(/\/+$/, '')
  let res: Response
  try {
    res = await fetch(`${base}${path}`, { method, headers: auth, cache: 'no-store', signal })
  } catch {
    throw new Error('Could not reach Hanzo Cloud Dev. Please check your connection and try again.')
  }
  if (!res.ok) {
    let detail = ''
    try {
      const body = (await res.json()) as { error?: string | { message?: string }; detail?: string; message?: string }
      detail =
        (typeof body.error === 'string' ? body.error : body.error?.message) ||
        body.detail ||
        body.message ||
        ''
    } catch {
      /* non-JSON body */
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(detail || 'Your session expired. Sign in again to start a Cloud Dev session.')
    }
    if (res.status === 402) {
      throw new Error(detail || 'Insufficient balance to start a Cloud Dev sandbox. Upgrade your plan or switch to a funded organization.')
    }
    throw new Error(detail || 'Cloud Dev environment is temporarily unavailable. Please try again.')
  }
  return (await res.json()) as T
}

const tokenFor = (host?: RuntimeHost | null) => async (): Promise<string> => host?.token?.() ?? bearer() ?? ''

/** The linked machines, online, that a browser can reach over ZAP (https; WebTransport has no plain http). Reads only; nothing is leased. */
export async function machines(signal?: AbortSignal, host?: RuntimeHost | null): Promise<readonly DevRuntime[]> {
  const found = await call<{ devices?: MachineRow[] }>('GET', '/v1/devices', signal, host)
  return (found?.devices ?? [])
    .filter((m) => m.zap && m.state === 'online' && origin(m.zap).startsWith('https:'))
    .map((m) => ({ kind: 'machine', id: m.id, label: m.name ?? m.id, zap: origin(m.zap as string), token: tokenFor(host) }))
}

/** The host's own Dev first, then a linked machine, else a leased cloud cell, else null. `skip` names runtimes that would not pair this session. */
export async function resolveRuntime(signal: AbortSignal, skip: ReadonlySet<string> = new Set(), host?: RuntimeHost | null): Promise<DevRuntime | null> {
  const local = await where().runtime?.().catch(() => null)
  if (local && !skip.has(local.id)) return local
  const linked = (await machines(signal, host)).find((m) => !skip.has(m.id))
  if (linked) return linked
  return cell(signal, host)
}

/** A cloud cell, leased: null when `/v1/dev/sessions` is not there or refuses. Accepts `(signal?, host?)` or `(host)`. */
export async function cell(signalOrHost?: AbortSignal | RuntimeHost | null, maybeHost?: RuntimeHost | null): Promise<DevRuntime | null> {
  const isSig = signalOrHost instanceof AbortSignal
  const signal = isSig ? signalOrHost : undefined
  const host = isSig ? maybeHost : signalOrHost
  const lease = await call<Lease>('POST', '/v1/dev/sessions', signal, host)
  return lease?.zap
    ? { kind: 'cell', id: lease.id, label: lease.label ?? 'Hanzo cloud', zap: origin(lease.zap), token: tokenFor(host), sandbox: lease.sandbox }
    : null
}

/** Like `cell`, but throws a descriptive error instead of returning null so handoff callers preserve user prompts and display actionable errors. */
export async function cellOrThrow(signalOrHost?: AbortSignal | RuntimeHost | null, maybeHost?: RuntimeHost | null): Promise<DevRuntime> {
  const isSig = signalOrHost instanceof AbortSignal
  const signal = isSig ? signalOrHost : undefined
  const host = isSig ? maybeHost : signalOrHost
  const lease = await callDetailed<Lease>('POST', '/v1/dev/sessions', signal, host)
  if (!lease?.zap) {
    throw new Error('Cloud Dev session started without a reachable endpoint. Please try again.')
  }
  return { kind: 'cell', id: lease.id, label: lease.label ?? 'Hanzo cloud', zap: origin(lease.zap), token: tokenFor(host), sandbox: lease.sandbox }
}

/** Gives a cell back; a machine is never ours to release. */
export const release = (runtime: DevRuntime, host?: RuntimeHost | null): Promise<unknown> =>
  runtime.kind === 'cell' ? call('DELETE', `/v1/dev/sessions/${encodeURIComponent(runtime.id)}`, undefined, host) : Promise.resolve()

/**
 * `runtime` is undefined while it is being found, null when there is none. `fail` is for a runtime
 * that would not pair: it is not tried again this session, and the next (a machine, else a cloud
 * cell, else none: Dev's start state) takes its place.
 */
export function useDevRuntime(on: boolean): { runtime: DevRuntime | null | undefined; fail: (r: DevRuntime) => void } {
  const [runtime, setRuntime] = useState<DevRuntime | null | undefined>(undefined)
  const [skip, setSkip] = useState<ReadonlySet<string>>(() => new Set())
  useEffect(() => {
    if (!on) return
    const ctl = new AbortController()
    let found: DevRuntime | null = null
    void resolveRuntime(ctl.signal, skip).then((r) => {
      found = r
      if (!ctl.signal.aborted) setRuntime(r)
      else if (r) void release(r)
    })
    return () => {
      ctl.abort()
      if (found) void release(found)
    }
  }, [on, skip])
  const fail = (r: DevRuntime) => setSkip((prev) => new Set(prev).add(r.id))
  return { runtime, fail }
}
