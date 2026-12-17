// What a Flow operations test stands on: a platform that answers from a table and
// remembers what it was asked, and the reader's motion preference, set for one test.
import { vi } from 'vitest'
import type { Answer, Call, Send } from '../contract'

export type Route = Answer | ((call: Call) => Answer | Promise<Answer>)

export interface Fake {
  send: Send
  /** Every call made, as `METHOD /path?query`, in order. */
  calls: string[]
  /** How many calls were made to `METHOD /path` (the query is ignored). */
  count(key: string): number
  /** Replaces or adds a route while a test runs. */
  on(key: string, route: Route): void
  /** Makes the next call to `key` wait; the returned function lets it answer. */
  hold(key: string): () => void
}

/** A 2xx answer carrying `body`. */
export const ok = (body: unknown, status = 200): Answer => ({ status, body })
/** A refusal, as the platform words one. */
export const refuse = (status: number, detail: string, code = ''): Answer => ({ status, body: { type: 'about:blank', status, detail, ...(code ? { code } : {}) } })
/** The platform could not be reached. */
export const down: Answer = { status: 0, body: null }

/**
 * A platform that answers from `routes`, keyed `METHOD /path`. A call with no route
 * answers 404, so a screen that calls something the test did not expect fails loudly
 * rather than passing on an invented success.
 */
export function fake(routes: Record<string, Route>): Fake {
  const table = new Map(Object.entries(routes))
  const held = new Map<string, Promise<void>>()
  const calls: string[] = []
  const keyOf = (call: Call) => `${call.method ?? 'GET'} ${call.path}`
  const send: Send = async (call) => {
    const key = keyOf(call)
    const query = Object.entries(call.query ?? {})
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => `${k}=${v}`)
      .join('&')
    calls.push(query ? `${key}?${query}` : key)
    const wait = held.get(key)
    if (wait) {
      held.delete(key)
      await wait
    }
    const route = table.get(key)
    if (!route) return refuse(404, `no route for ${key}`)
    return typeof route === 'function' ? route(call) : route
  }
  return {
    send,
    calls,
    count: (key) => calls.filter((c) => c === key || c.startsWith(`${key}?`)).length,
    on: (key, route) => void table.set(key, route),
    hold: (key) => {
      let release: () => void = () => undefined
      held.set(key, new Promise<void>((r) => (release = r)))
      return release
    },
  }
}

/** Sets the reader's `prefers-reduced-motion` for one test; call the result to put it back. */
export function motion(reduced: boolean): () => void {
  const was = window.matchMedia
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }))
  return () => vi.stubGlobal('matchMedia', was)
}

/** Lets pending promises and the kit's timers settle. */
export const settle = (ms = 60) => new Promise<void>((r) => setTimeout(r, ms))

/** The first button or role=button whose accessible name starts with `label`. */
export const button = (label: string, within: ParentNode = document): HTMLElement | null =>
  [...within.querySelectorAll<HTMLElement>('button, [role="button"]')].find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim().startsWith(label)) ?? null

/** The element carrying `data-slot`. */
export const slot = (name: string, within: ParentNode = document): HTMLElement | null => within.querySelector<HTMLElement>(`[data-slot="${name}"]`)
