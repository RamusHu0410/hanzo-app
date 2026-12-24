import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  defineMod,
  findMod,
  modAt,
  modHref,
  registeredMods,
  registerMod,
  subscribeMods,
  unregisterMod,
  validateMod,
  type Mod,
} from './app'

const Icon = () => null
const Pane = () => null

const make = (over: Partial<Mod> = {}): Mod => ({ id: 'status', title: 'Status', icon: Icon, path: '/status', Pane, ...over })

afterEach(() => {
  for (const m of registeredMods()) unregisterMod(m.id)
})

describe('the App Mod contract', () => {
  it('accepts a well-formed descriptor', () => {
    expect(validateMod(make())).toEqual([])
    expect(validateMod(make({ Bar: Pane, capabilities: ['web', 'mcp'] }))).toEqual([])
  })

  it('names every reason a descriptor cannot mount', () => {
    const why = validateMod({ id: 'Bad Id', title: '', path: 'status' })
    expect(why).toEqual([
      'id must match [a-z][a-z0-9-]*',
      'title must be a non-empty string',
      'icon must be a component',
      'path must be one lowercase segment, like /status',
      'Pane must be a component',
    ])
    expect(validateMod(null).length).toBeGreaterThan(0)
  })

  it('accepts memo, forwardRef and lazy components (objects React knows by $$typeof)', () => {
    const memoLike = { $$typeof: Symbol.for('react.memo'), type: Pane }
    expect(validateMod(make({ Pane: memoLike as never, icon: memoLike as never }))).toEqual([])
  })

  it("refuses a path the shell answers itself", () => {
    expect(validateMod(make({ path: '/chat' }))).toEqual(["path /chat is the shell's own"])
    expect(() => defineMod(make({ path: '/dev' }))).toThrow(/"status" is not a valid mod: path \/dev/)
  })
})

describe('the registry', () => {
  it('registers once, in order, and hands back the same array until it changes', () => {
    const a = make()
    const b = make({ id: 'logs', title: 'Logs', path: '/logs' })
    registerMod(a)
    const first = registeredMods()
    registerMod(a)
    expect(registeredMods()).toBe(first)
    registerMod(b)
    expect(registeredMods().map((m) => m.id)).toEqual(['status', 'logs'])
    expect(findMod('logs')).toBe(b)
  })

  it('replaces a descriptor with the same id and refuses a path another mod holds', () => {
    registerMod(make())
    const next = make({ title: 'Status v2' })
    registerMod(next)
    expect(registeredMods()).toEqual([next])
    expect(() => registerMod(make({ id: 'other' }))).toThrow(/wants \/status, which "status" already has/)
  })

  it('tells subscribers about every change, and unregisters through the handle', () => {
    const fn = vi.fn()
    const stop = subscribeMods(fn)
    const off = registerMod(make())
    expect(fn).toHaveBeenCalledTimes(1)
    off()
    expect(registeredMods()).toEqual([])
    expect(fn).toHaveBeenCalledTimes(2)
    stop()
    registerMod(make())
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('resolves a pathname to its mod and the address under it', () => {
    const mod = make()
    registerMod(mod)
    expect(modAt('/status')).toEqual({ mod, at: '' })
    expect(modAt('/status/')).toEqual({ mod, at: '' })
    expect(modAt('/status/nodes/a1')).toEqual({ mod, at: 'nodes/a1' })
    expect(modAt('/statuses')).toBeNull()
    expect(modAt('/')).toBeNull()
  })

  it("writes a mod's addresses", () => {
    expect(modHref(make())).toBe('/status')
    expect(modHref(make(), 'nodes')).toBe('/status/nodes')
    expect(modHref(make(), '/nodes')).toBe('/status/nodes')
  })
})
