'use client'

// The App Mods a host registered (@hanzo/mod `registerMod`), read by the shell
// as React state: the rail draws a mark for each and App re-resolves the
// address when one arrives after the first render.

import { useSyncExternalStore } from 'react'
import { registeredMods, subscribeMods, type Mod } from '@hanzo/mod'

/** Every registered mod, in registration order; re-renders the caller when the registry changes. */
export function useMods(): readonly Mod[] {
  return useSyncExternalStore(subscribeMods, registeredMods, registeredMods)
}
