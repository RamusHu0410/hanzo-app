// The shared parts of every Flow operations screen, drawn with the real kit.
import { act, createElement, useState } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { Button } from '@hanzo/ui'
import { mount, press, tap, type Mounted } from '../../../vitest.real'
import { GAPS, type Reply } from '../contract'
import { Failed, Loading, OutcomeMark, Stamp, Unavailable, useAct, useLoad } from './kit'
import { button, motion, settle, slot } from './testkit'

let at: Mounted
afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

describe('Unavailable', () => {
  for (const theme of ['dark', 'light'] as const)
    test(`names the control, the reason and the owning issue, and is not a button (${theme})`, async () => {
      at = await mount(theme)
      await at.draw(createElement(Unavailable, { gap: 'cancel' }))
      const note = slot('flow-ops-unavailable-cancel')!
      expect(note.getAttribute('role')).toBe('note')
      expect(note.textContent).toContain('Cancel')
      expect(note.textContent).toContain('Unavailable')
      expect(note.textContent).toContain(GAPS.cancel.reason)
      expect(note.textContent).toContain('hanzo-inc/cloud#1108')
      expect(note.querySelector('button, [role="button"]')).toBeNull()
    })

  test('every gap names a reason, an issue and an owner', () => {
    for (const gap of Object.values(GAPS)) {
      expect(gap.control.length).toBeGreaterThan(2)
      expect(gap.reason.length).toBeGreaterThan(20)
      expect(gap.issue).toMatch(/^hanzo-inc\/cloud#\d+$/)
      expect(gap.owner).toBe('zeekay')
    }
  })
})

describe('useAct', () => {
  test('a second press while the first is in flight sends nothing', async () => {
    let done: () => void = () => undefined
    const sent = vi.fn(() => new Promise<void>((r) => (done = r)))
    function Probe() {
      const { busy, run } = useAct()
      return createElement(Button, { onPress: () => void run('go', sent), disabled: busy !== null } as never, busy ? 'Working' : 'Go')
    }
    at = await mount()
    await at.draw(createElement(Probe))
    const go = button('Go')!
    await tap(go)
    await tap(button('Working') ?? go)
    expect(sent).toHaveBeenCalledTimes(1)
    await act(async () => {
      done()
      await settle()
    })
    expect(button('Go')).not.toBeNull()
  })

  test('Enter on the focused control acts, as a keyboard does', async () => {
    const sent = vi.fn(async () => undefined)
    function Probe() {
      const { run } = useAct()
      return createElement(Button, { onPress: () => void run('go', sent) } as never, 'Go')
    }
    at = await mount()
    await at.draw(createElement(Probe))
    button('Go')!.focus()
    await press('Enter')
    expect(sent).toHaveBeenCalledTimes(1)
  })
})

describe('useLoad', () => {
  function Probe({ read }: { read: () => Promise<Reply<string>> }) {
    const [subject, setSubject] = useState('a')
    const got = useLoad(() => read(), subject)
    return createElement(
      'div',
      null,
      got.state === 'loading' ? createElement(Loading, { label: 'Loading runs' }) : got.state === 'failed' ? createElement(Failed, { problem: got.problem, onRetry: got.reload }) : createElement('p', { 'data-slot': 'value' }, got.data),
      createElement('button', { onClick: () => setSubject('b') }, 'Next'),
    )
  }

  test('waits, then shows what the platform sent', async () => {
    at = await mount()
    await at.draw(createElement(Probe, { read: async () => ({ ok: true as const, data: 'seven runs' }) }))
    expect(slot('value')!.textContent).toBe('seven runs')
  })

  test('a failure says why in the platform\'s words, and Try again reads again', async () => {
    const read = vi
      .fn<() => Promise<Reply<string>>>()
      .mockResolvedValueOnce({ ok: false, problem: { status: 503, code: '', detail: 'the engine is not ready' } })
      .mockResolvedValueOnce({ ok: true, data: 'back' })
    at = await mount()
    await at.draw(createElement(Probe, { read }))
    const failed = slot('flow-ops-failed')!
    expect(failed.getAttribute('role')).toBe('alert')
    expect(failed.textContent).toContain('the engine is not ready')
    await tap(button('Try again')!)
    expect(slot('value')!.textContent).toBe('back')
    expect(read).toHaveBeenCalledTimes(2)
  })

  test('no answer at all is a failure, never an empty success', async () => {
    at = await mount()
    await at.draw(createElement(Probe, { read: async () => ({ ok: false as const, problem: { status: 0, code: '', detail: '' } }) }))
    expect(slot('flow-ops-failed')!.textContent).toContain('did not answer')
  })
})

describe('motion and marks', () => {
  test('loading announces itself and holds still when motion is reduced', async () => {
    const restore = motion(true)
    at = await mount()
    await at.draw(createElement(Loading, { label: 'Loading runs' }))
    const loading = slot('flow-ops-loading')!
    expect(loading.getAttribute('role')).toBe('status')
    expect(loading.getAttribute('aria-label')).toBe('Loading runs')
    await at.draw(createElement(OutcomeMark, { outcome: 'running' }))
    expect(slot('flow-ops-outcome')!.querySelector('.animate-spin')).toBeNull()
    restore()
  })

  test('a running mark turns when motion is allowed, and every outcome is a word as well as an icon', async () => {
    const restore = motion(false)
    at = await mount()
    await at.draw(createElement(OutcomeMark, { outcome: 'running' }))
    expect(slot('flow-ops-outcome')!.querySelector('.animate-spin')).not.toBeNull()
    await at.draw(createElement(OutcomeMark, { outcome: 'unknown', said: 'MEMORY_LIMIT_EXCEEDED' }))
    expect(slot('flow-ops-outcome')!.textContent).toContain('Unknown')
    expect(slot('flow-ops-outcome')!.textContent).toContain('MEMORY_LIMIT_EXCEEDED')
    restore()
  })

  // Lucide writes `color` straight into the SVG stroke, so a theme name such as `$ink`
  // there is not a colour at all: the running, waiting, queued and unknown icons drew nothing.
  test('every outcome icon is drawn in a colour a browser can paint', async () => {
    at = await mount()
    for (const outcome of ['queued', 'running', 'waiting', 'succeeded', 'failed', 'canceled', 'timed_out', 'skipped', 'refused', 'unknown'] as const) {
      await at.draw(createElement(OutcomeMark, { outcome }))
      const stroke = slot('flow-ops-outcome')!.querySelector('svg')!.getAttribute('stroke') ?? ''
      expect(stroke, outcome).toMatch(/^(var\(--[a-z-]+\)|currentColor)$/)
    }
  })

  test('a moment the platform did not report says so', async () => {
    at = await mount()
    await at.draw(createElement(Stamp, { at: null, label: 'Finished' }))
    expect(slot('flow-ops-stamp')!.textContent).toContain('not reported')
  })
})
