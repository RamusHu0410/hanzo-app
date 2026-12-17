// The Operations frame: which screen is open and which flow is in view both live in the address.
import { act, createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, press, tap, type Mounted } from '../../../vitest.real'
import { FlowOps } from './FlowOps'
import { fake, ok, refuse, settle, slot } from './testkit'

let at: Mounted
afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

const FLOWS = { data: [{ id: 'flow_a', status: 'ENABLED' }, { id: 'flow_b', status: 'DISABLED' }] }

const cloud = () =>
  fake({
    'GET /v1/auto/flows': ok(FLOWS),
    'GET /v1/auto/automations': ok({ data: [{ id: 'flow_a', name: 'Order follow-up', enabled: true }] }),
    'GET /v1/auto/flows/flow_b': ok({ id: 'flow_b', status: 'DISABLED', version: { id: 'v1', displayName: 'Stock report' } }),
    'GET /v1/auto/runs': ok({ data: [] }),
    'GET /v1/auto/jobs': ok({ data: [] }),
    'GET /v1/audit': refuse(501, 'audit trail is not configured'),
  })

const drawn = async (screen: 'inbox' | 'ledger', flowId: string | null, moved: string[]) => {
  const c = cloud()
  at = await mount()
  await at.draw(createElement(FlowOps, { screen, flowId, onNavigate: (to: string) => moved.push(to), send: c.send }))
  await act(() => settle(150))
  return c
}

describe('FlowOps', () => {
  test('the open screen is marked as the current page, and the others carry the flow in view', async () => {
    const moved: string[] = []
    await drawn('ledger', 'flow_a', moved)
    expect(slot('flow-ops-tab-ledger')!.getAttribute('aria-current')).toBe('page')
    expect(slot('flow-ops-tab-runs')!.getAttribute('aria-current')).toBeNull()
    await tap(slot('flow-ops-tab-triggers')!)
    expect(moved).toEqual(['/flow/ops/triggers/flow_a'])
  })

  test('the tabs are reached and opened from the keyboard', async () => {
    const moved: string[] = []
    await drawn('ledger', 'flow_a', moved)
    const runs = slot('flow-ops-tab-runs')!
    expect(runs.tagName).toBe('BUTTON')
    runs.focus()
    await press('Enter')
    expect(moved).toEqual(['/flow/ops/runs/flow_a'])
  })

  test('a flow screen names each flow, from the automations list and then the flow itself', async () => {
    const c = await drawn('ledger', 'flow_a', [])
    expect(slot('flow-ops-picker')).not.toBeNull()
    expect(c.count('GET /v1/auto/automations')).toBe(1)
    // flow_a is named by the automations list, so only flow_b is read one at a time.
    expect(c.count('GET /v1/auto/flows/flow_b')).toBe(1)
    expect(c.count('GET /v1/auto/flows/flow_a')).toBe(0)
  })

  test('the inbox spans every flow, so it draws no flow picker', async () => {
    const c = await drawn('inbox', null, [])
    expect(slot('flow-ops-inbox')).not.toBeNull()
    expect(slot('flow-ops-picker')).toBeNull()
    expect(c.count('GET /v1/auto/flows')).toBe(0)
  })

  test('flows that cannot be listed say why, never an empty list', async () => {
    const c = cloud()
    c.on('GET /v1/auto/flows', refuse(403, 'automations are not enabled for this organization'))
    at = await mount()
    await at.draw(createElement(FlowOps, { screen: 'ledger', flowId: null, onNavigate: () => {}, send: c.send }))
    await act(() => settle(150))
    expect(slot('flow-ops-picker-failed')!.textContent).toContain('automations are not enabled for this organization')
    expect(slot('flow-ops-picker-empty')).toBeNull()
  })
})
