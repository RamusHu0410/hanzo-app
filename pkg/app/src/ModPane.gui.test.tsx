// @vitest-environment happy-dom
// A registered App Mod drawn in the shell's pane with the real kit: its title and
// Bar in the top bar, its Pane below, and a mod that throws kept inside its pane.
import { createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, tap, type Mounted } from '../vitest.real'
import type { Mod, ModProps } from '@hanzo/mod'
import { ModPane } from './ModPane'

let at: Mounted
afterEach(() => at?.done())

const Icon = () => null
const Pane = ({ at, go }: ModProps) => createElement('button', { 'data-slot': 'probe', onClick: () => go('/status/nodes') }, `pane at "${at}"`)
const Bar = ({ at }: ModProps) => createElement('span', { 'data-slot': 'probe-bar' }, `bar at "${at}"`)
const status: Mod = { id: 'status', title: 'Cluster Status', icon: Icon, path: '/status', Pane, Bar }

describe('ModPane', () => {
  test("draws the mod's title, Bar and Pane, with the address under its path", async () => {
    const go = vi.fn()
    at = await mount()
    await at.draw(createElement(ModPane, { mod: status, at: 'nodes', go }))
    const root = document.querySelector('[data-slot="mod"]')!
    expect(root.getAttribute('data-mod')).toBe('status')
    expect(document.querySelector('[data-slot="mod-bar"]')?.textContent).toContain('Cluster Status')
    expect(document.querySelector('[data-slot="mod-controls"]')?.textContent).toBe('bar at "nodes"')
    expect(document.querySelector('[data-slot="probe"]')?.textContent).toBe('pane at "nodes"')
    await tap(document.querySelector<HTMLElement>('[data-slot="probe"]')!)
    expect(go).toHaveBeenCalledWith('/status/nodes')
  })

  test('a Pane that throws is caught in the pane, and the Bar still draws', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const Broken = () => {
      throw new Error('cluster unreachable')
    }
    at = await mount()
    await at.draw(createElement(ModPane, { mod: { ...status, Pane: Broken }, at: '', go: () => {} }))
    const broke = document.querySelector('[data-slot="mod-broke"]')
    expect(broke?.textContent).toContain('Cluster Status hit an error.')
    expect(broke?.textContent).toContain('cluster unreachable')
    expect(document.querySelector('[data-slot="mod-controls"]')?.textContent).toBe('bar at ""')
    quiet.mockRestore()
  })
})
