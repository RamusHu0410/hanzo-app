// The toolbar's service mark says what `/v1/flow/status` answered and nothing else.
// It once read "Active" in green whatever the service did; these are the cases that claim covered up.
import { act, createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, type Mounted } from '../../../vitest.real'
import { ServiceMark } from './ServiceMark'
import { down, fake, ok, refuse, settle, slot } from './testkit'

let at: Mounted
afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

const drawn = async (route: Parameters<typeof fake>[0]['x']) => {
  const cloud = fake({ 'GET /v1/flow/status': route })
  at = await mount()
  await at.draw(createElement(ServiceMark, { send: cloud.send }))
  await act(() => settle())
  return { cloud, mark: slot('flow-cloud-status')! }
}

describe('ServiceMark', () => {
  test('claims nothing until the service answers', async () => {
    const cloud = fake({ 'GET /v1/flow/status': ok({ reachable: true, version: '1.9.2' }) })
    const release = cloud.hold('GET /v1/flow/status')
    at = await mount()
    await at.draw(createElement(ServiceMark, { send: cloud.send }))
    const mark = slot('flow-cloud-status')!
    expect(mark.getAttribute('data-state')).toBe('checking')
    expect(mark.textContent).toBe('Checking the Flow service')
    await act(async () => {
      release()
      await settle()
    })
    expect(slot('flow-cloud-status')!.getAttribute('data-state')).toBe('reachable')
  })

  test('reachable, with the version the service reports', async () => {
    const { cloud, mark } = await drawn(ok({ reachable: true, version: '1.9.2' }))
    expect(mark.getAttribute('data-state')).toBe('reachable')
    expect(mark.textContent).toBe('Flow service reachable, version 1.9.2')
    expect(cloud.count('GET /v1/flow/status')).toBe(1)
  })

  test('a service that says it is not reachable is drawn as not reachable', async () => {
    const { mark } = await drawn(ok({ reachable: false, version: '' }))
    expect(mark.getAttribute('data-state')).toBe('unreachable')
    expect(mark.textContent).toBe('Flow service not reachable')
  })

  test('a refusal is unknown, with the reason the platform gave', async () => {
    const { mark } = await drawn(refuse(403, 'flow is not enabled for this organization'))
    expect(mark.getAttribute('data-state')).toBe('unknown')
    expect(mark.textContent).toContain('flow is not enabled for this organization')
  })

  test('no answer is unknown, never reachable', async () => {
    const { mark } = await drawn(down)
    expect(mark.getAttribute('data-state')).toBe('unknown')
    expect(mark.textContent).toContain('did not answer')
  })

  test('an answer with no `reachable` in it is not read as reachable', async () => {
    const { mark } = await drawn(ok({ status: 'ok' }))
    expect(mark.getAttribute('data-state')).toBe('unreachable')
  })
})
