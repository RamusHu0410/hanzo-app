// The one reading the Pane draws and the Bar refreshes. The shell renders the
// two as siblings (the Bar in the pane's top bar, the Pane below it), so they
// share state through a store, not props.

import { useSyncExternalStore } from 'react'
import { readStatus, type Status, type StatusClient } from './status'

export interface State {
  status: Status | null
  loading: boolean
}

let state: State = { status: null, loading: false }
let inflight: AbortController | null = null
const listeners = new Set<() => void>()

function set(next: State): void {
  state = next
  for (const fn of listeners) fn()
}

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
const snapshot = () => state

/** Reads the status again; a read still in flight is dropped for this one. */
export function load(client: StatusClient): Promise<void> {
  inflight?.abort()
  const ctl = new AbortController()
  inflight = ctl
  set({ ...state, loading: true })
  return readStatus(client, ctl.signal).then((status) => {
    if (inflight !== ctl) return
    inflight = null
    set({ status, loading: false })
  })
}

/** Forgets the reading (signed out, or the pane left). */
export function reset(): void {
  inflight?.abort()
  inflight = null
  set({ status: null, loading: false })
}

export function useStatus(): State {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
