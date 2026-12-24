// The App Mod contract: what a package exports to stand in the @hanzo/app shell
// as a place of its own, beside Chat, Dev and Studio (docs.hanzo.ai/docs/apps/mods).
//
// A mod is a descriptor: an id, a title, a rail mark, the path it owns, the
// pane drawn at that path and, optionally, the controls drawn in the pane's top
// bar. It brings no backend: the host shell has mounted IamProvider and
// AiProvider above it, so `useIam()` and `useAi()` inside a mod read the
// reader's session and call api.hanzo.ai/v1 with it.
//
// A host registers mods once, at module scope, where it calls `configure()`:
//
//   import { registerMod } from '@hanzo/mod'
//   import status from '@hanzo/example-status-mod'
//   registerMod(status)
//
// The shell reads the registry when it resolves an address (lib/host `place`)
// and draws each mod's mark on the rail. The shell's own places come first: a
// mod at a path the shell already answers (/chat, /dev, …) is never reached,
// so `registerMod` refuses the ones it knows (`RESERVED`).
//
// Pure: no DOM and no React at runtime, so the package root still loads in
// plain Node.

import type { ComponentType } from 'react'

/** What a mod asks the runtime for; the shell's Settings › Capabilities decides what it gets. */
export type Capability = 'web' | 'mcp' | 'fs' | 'exec' | 'memory' | 'code' | 'git'

/** What the shell hands a mod's Pane and Bar. */
export interface ModProps {
  /** The address under the mod's own path, without the leading slash: '' at `/status`, 'nodes/a1' at `/status/nodes/a1`. */
  at: string
  /** Moves the app to an address, through the host's router. A mod's own addresses are `modHref(mod, at)`. */
  go: (address: string, replace?: boolean) => void
}

/** A rail mark: a lucide icon, or any component that takes the same two props. */
export type ModIcon = ComponentType<{ size?: number; 'aria-hidden'?: boolean }>

/** The App Mod descriptor every mod package exports. */
export interface Mod {
  /** Unique, lowercase, `[a-z][a-z0-9-]*`. Names the rail slot (`rail-mod-<id>`) and the pane (`data-mod`). */
  id: string
  /** The name on the rail's tooltip, the window's bar and the pane's top bar. */
  title: string
  /** The rail mark. */
  icon: ModIcon
  /** The path the mod owns, one segment (`/status`); everything under it is the mod's (`ModProps.at`). */
  path: string
  /** The main view, drawn in the shell's pane. */
  Pane: ComponentType<ModProps>
  /** Optional controls, drawn at the end of the pane's top bar. */
  Bar?: ComponentType<ModProps>
  /** What the mod needs from the runtime. */
  capabilities?: readonly Capability[]
}

/** Top-level paths the shell answers itself (lib/host `place`, the host's own pages); a mod cannot take one. */
export const RESERVED: ReadonlySet<string> = new Set([
  '/', '/home', '/inbox', '/approvals', '/activity', '/briefing', '/schedule', '/chat', '/dev', '/studio',
  '/design', '/flow', '/tabs', '/terminal', '/terminals', '/beta', '/research', '/science', '/memory', '/cyber',
  '/learn', '/mail', '/dataroom', '/esign', '/sign', '/captable', '/wallet', '/defi', '/library', '/apps',
  '/settings', '/models', '/zoo', '/login', '/signup', '/auth', '/legal', '/pricing', '/oauth',
])

const ID = /^[a-z][a-z0-9-]*$/
const PATH = /^\/[a-z0-9][a-z0-9-]*$/

/** Why `mod` is not a mod the shell can mount, one reason per entry; empty when it is. */
export function validateMod(mod: unknown): string[] {
  const m = (mod ?? {}) as Partial<Mod>
  const why: string[] = []
  if (typeof m.id !== 'string' || !ID.test(m.id)) why.push('id must match [a-z][a-z0-9-]*')
  if (typeof m.title !== 'string' || m.title.trim() === '') why.push('title must be a non-empty string')
  if (!isComponent(m.icon)) why.push('icon must be a component')
  if (typeof m.path !== 'string' || !PATH.test(m.path)) why.push('path must be one lowercase segment, like /status')
  else if (RESERVED.has(m.path)) why.push(`path ${m.path} is the shell's own`)
  if (!isComponent(m.Pane)) why.push('Pane must be a component')
  if (m.Bar !== undefined && !isComponent(m.Bar)) why.push('Bar must be a component when given')
  if (m.capabilities !== undefined && !Array.isArray(m.capabilities)) why.push('capabilities must be an array when given')
  return why
}

/** A function component, or what memo/forwardRef/lazy return (an object React knows by `$$typeof`). */
function isComponent(c: unknown): boolean {
  return typeof c === 'function' || (typeof c === 'object' && c !== null && '$$typeof' in c)
}

/** `mod`, checked: throws naming every reason it cannot mount. Use it to type and check a descriptor where it is written. */
export function defineMod<M extends Mod>(mod: M): M {
  const why = validateMod(mod)
  if (why.length > 0) throw new TypeError(`@hanzo/mod: ${describe(mod)} is not a valid mod: ${why.join('; ')}`)
  return mod
}

function describe(mod: unknown): string {
  const id = (mod as { id?: unknown } | null)?.id
  return typeof id === 'string' && id ? `"${id}"` : 'descriptor'
}

// The registry. One array, replaced (never mutated) on every change, so a
// reader holding the last answer can compare by reference
// (React's useSyncExternalStore).
let registry: readonly Mod[] = []
const listeners = new Set<() => void>()

function publish(next: readonly Mod[]): void {
  registry = next
  for (const fn of listeners) fn()
}

/**
 * Mounts `mod` in the shell. Registering the same descriptor again is a no-op;
 * another descriptor with the same id replaces it. Throws when the descriptor
 * is invalid or its path is taken by another mod. Returns the unregister.
 */
export function registerMod(mod: Mod): () => void {
  defineMod(mod)
  const same = registry.find((m) => m.id === mod.id)
  if (same === mod) return () => unregisterMod(mod.id)
  const clash = registry.find((m) => m.path === mod.path && m.id !== mod.id)
  if (clash) throw new Error(`@hanzo/mod: "${mod.id}" wants ${mod.path}, which "${clash.id}" already has`)
  publish(same ? registry.map((m) => (m.id === mod.id ? mod : m)) : [...registry, mod])
  return () => unregisterMod(mod.id)
}

/** Takes the mod with `id` out of the shell. */
export function unregisterMod(id: string): void {
  if (registry.some((m) => m.id === id)) publish(registry.filter((m) => m.id !== id))
}

/** Every registered mod, in the order they were registered. The same array until the registry changes. */
export function registeredMods(): readonly Mod[] {
  return registry
}

/** The registered mod with `id`. */
export function findMod(id: string): Mod | undefined {
  return registry.find((m) => m.id === id)
}

/** Calls `fn` whenever the registry changes. Returns the unsubscribe. */
export function subscribeMods(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** The registered mod a pathname stands in, with the address under its path; null when it stands in none. */
export function modAt(pathname: string): { mod: Mod; at: string } | null {
  const p = pathname.replace(/\/+$/, '') || '/'
  for (const mod of registry) {
    if (p === mod.path) return { mod, at: '' }
    if (p.startsWith(`${mod.path}/`)) return { mod, at: p.slice(mod.path.length + 1) }
  }
  return null
}

/** The address of `at` inside `mod`: `/status`, `/status/nodes`. */
export function modHref(mod: Pick<Mod, 'path'>, at = ''): string {
  const rest = at.replace(/^\/+/, '')
  return rest ? `${mod.path}/${rest}` : mod.path
}
