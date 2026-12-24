import { afterEach, describe, expect, test } from 'vitest'
import { registerMod, unregisterMod, type Mod } from '@hanzo/mod'
import { page, place } from './host'

const Icon = () => null
const Pane = () => null
const status: Mod = { id: 'status', title: 'Status', icon: Icon, path: '/status', Pane }

afterEach(() => unregisterMod(status.id))

describe('a registered App Mod is a place of the app', () => {
  test('its path and every path under it read back as the mod', () => {
    expect(place('/status')).toBeNull()
    registerMod(status)
    expect(place('/status')).toEqual({ mode: 'mod', id: 'status', at: '' })
    expect(place('/status/')).toEqual({ mode: 'mod', id: 'status', at: '' })
    expect(place('/status/nodes/a1')).toEqual({ mode: 'mod', id: 'status', at: 'nodes/a1' })
    unregisterMod(status.id)
    expect(place('/status')).toBeNull()
  })

  test("the shell's own places come first", () => {
    registerMod(status)
    expect(place('/chat')).toEqual({ mode: 'chat', thread: null })
    expect(place('/dev')?.mode).toBe('dev')
    expect(place('/apps/status')).toBeNull()
  })

  test('analytics folds every address of a mod to its path', () => {
    registerMod(status)
    expect(page('/status/nodes/a1')).toBe('/status')
  })
})
