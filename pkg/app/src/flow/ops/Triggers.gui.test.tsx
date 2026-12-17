// The Triggers screen, drawn with the real kit over a platform that answers from a table.
import { act, createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, press, tap, type Mounted } from '../../../vitest.real'
import { flowClient, GAPS, type Call } from '../contract'
import { Triggers } from './Triggers'
import { button, down, fake, motion, ok, refuse, settle, slot, type Fake, type Route } from './testkit'

let at: Mounted
afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

// ── A synthetic platform, shaped as the Go structs marshal ──────────────────

const FLOW = 'flow_test_1'
const P = `/v1/auto/flows/${FLOW}`
const T0 = 1765000000000

const step = { name: 'step_1', type: 'PIECE', displayName: 'Test step', valid: true, settings: { pieceName: 'testpost', pieceVersion: '0.1.0', actionName: 'send', input: {} } }

const trigger = (over: Record<string, unknown> = {}) => ({
  name: 'trigger',
  type: 'PIECE_TRIGGER',
  displayName: 'Test hourly check',
  valid: true,
  strategy: 'POLLING',
  settings: { pieceName: 'testclock', pieceVersion: '0.1.0', triggerName: 'tick', input: { cron: '0 * * * *' } },
  nextAction: step,
  ...over,
})

const version = (trig: unknown = trigger()) => ({ id: 'ver_test_1', flowId: FLOW, displayName: 'Test flow one', trigger: trig, valid: true, state: 'DRAFT', schemaVersion: '21', created: T0, updated: T0 })

const row = (status: string, over: Record<string, unknown> = {}) => ({ id: FLOW, projectId: 'org_test', externalId: '', folderId: '', status, publishedVersionId: '', created: T0, updated: T0, ...over })

const populated = (status = 'DISABLED', trig: unknown = trigger(), over: Record<string, unknown> = {}) => ({ ...row(status, over), version: version(trig) })

const CATALOG = {
  connectorCount: 4,
  runnableCount: 3,
  connectors: [
    {
      name: 'testclock',
      displayName: 'Test clock',
      description: 'A synthetic schedule',
      logoUrl: '',
      version: '0.1.0',
      categories: ['core'],
      auth: { type: 'none', required: false },
      actions: [{ name: 'noop', displayName: 'No-op', description: '', props: [] }],
      triggers: [
        {
          name: 'tick',
          displayName: 'Every tick',
          description: 'Fires on a schedule',
          strategy: 'POLLING',
          props: [
            { name: 'cron', displayName: 'Cron', type: 'string', required: true, description: 'Five fields' },
            { name: 'limit', displayName: 'Limit', type: 'number' },
            { name: 'strict', displayName: 'Strict', type: 'boolean' },
            { name: 'filter', displayName: 'Filter', type: 'object' },
            { name: 'tags', displayName: 'Tags', type: 'array' },
          ],
        },
      ],
      runnable: true,
    },
    {
      name: 'testhook',
      displayName: 'Test hook',
      description: '',
      logoUrl: '',
      version: '2.0.0',
      categories: ['test'],
      auth: { type: 'oauth2', required: true },
      actions: [{ name: 'noop', displayName: 'No-op', description: '', props: [] }],
      triggers: [{ name: 'arrived', displayName: 'Event arrived', description: '', strategy: 'WEBHOOK', props: [] }],
      runnable: true,
    },
    {
      name: 'testdark',
      displayName: 'Test dark',
      description: '',
      logoUrl: '',
      version: '0.0.1',
      categories: ['test'],
      auth: { type: 'none', required: false },
      actions: [],
      triggers: [{ name: 'ping', displayName: 'Ping', description: '', strategy: 'WEBHOOK', props: [] }],
      runnable: false,
    },
    { name: 'testplain', displayName: 'Test plain', description: '', logoUrl: '', version: '0.0.1', categories: ['test'], auth: { type: 'none', required: false }, actions: [{ name: 'noop', displayName: 'No-op', description: '', props: [] }], triggers: [], runnable: true },
  ],
}

const connection = (provider: string, label: string, over: Record<string, unknown> = {}) => ({ account: `test-account-${provider}`, externalId: `ext_${provider}`, scopes: ['read', 'write'], connectedAt: '2026-01-02T03:04:05Z', id: `${provider}:${label}`, provider, label, ...over })

const CONNECTIONS = {
  connections: [
    connection('testclock', 'default', { expiresAt: '2020-01-01T00:00:00Z' }), // long past
    connection('testpost', 'work'), // no expiresAt: a credential that does not expire
    connection('testfar', 'default', { expiresAt: '2999-01-01T00:00:00Z', scopes: [] }), // far ahead
  ],
}

const REFRESH = 'POST /v1/connection/testclock%3Adefault/refresh'

const routes = (over: Record<string, Route> = {}): Record<string, Route> => ({
  [`GET ${P}`]: ok(populated()),
  'GET /v1/auto/provider': ok(CATALOG),
  'GET /v1/flow/status': ok({ reachable: true, version: '9.9.9-test' }),
  'GET /v1/connection': ok(CONNECTIONS),
  ...over,
})

async function draw(f: Fake, props: Record<string, unknown> = {}, theme?: 'dark' | 'light') {
  at = await mount(theme)
  await at.draw(createElement(Triggers, { client: flowClient(f.send), flowId: FLOW, ...props } as never))
  await act(async () => settle())
}

const screen = () => slot('flow-ops-triggers')!
const status = () => slot('flow-ops-triggers-status')!
const wait = () => act(async () => settle(160))

/** Types into a field as a person does. */
async function type(el: Element, text: string) {
  await act(async () => {
    const box = el.matches('input, textarea') ? (el as HTMLInputElement) : (el.querySelector('input, textarea') as HTMLInputElement)
    box.focus()
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value')!.set!.call(box, text)
    box.dispatchEvent(new Event('input', { bubbles: true }))
    box.dispatchEvent(new Event('change', { bubbles: true }))
    await settle(120)
  })
}

const isOff = (el: HTMLElement | null) => !!el && (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true')

/** Opens the chooser and picks the synthetic clock's one trigger. */
async function chooseTick() {
  await tap(slot('flow-ops-triggers-change-open')!)
  await tap(slot('flow-ops-triggers-connector-testclock')!)
  await tap(slot('flow-ops-triggers-trigger-tick')!)
}

// ── Reading ─────────────────────────────────────────────────────────────────

describe('reading', () => {
  test('waits for the flow, then shows what the platform sent', async () => {
    const f = fake(routes())
    const release = f.hold(`GET ${P}`)
    await draw(f)
    const waiting = [...document.querySelectorAll('[data-slot="flow-ops-loading"]')].map((n) => n.getAttribute('aria-label'))
    expect(waiting).toContain('Loading this flow')
    expect(slot('flow-ops-triggers-status')).toBeNull()
    await act(async () => {
      release()
      await settle()
    })
    expect(status().textContent).toContain('Paused: its trigger is not armed')
    expect(status().getAttribute('data-state')).toBe('DISABLED')
    expect(status().querySelector('svg')).not.toBeNull()
  })

  for (const theme of ['dark', 'light'] as const)
    test(`ready: state, trigger, health and the three unavailable controls (${theme})`, async () => {
      const f = fake(routes())
      await draw(f, {}, theme)
      expect(screen().querySelector('h2')!.textContent).toBe('Triggers')
      expect([...screen().querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['State', 'Trigger setup', 'Connection health', 'Test run'])

      const current = slot('flow-ops-triggers-current')!
      expect(current.textContent).toContain('Test hourly check')
      expect(current.textContent).toContain('testclock')
      expect(current.textContent).toContain('tick')
      expect(current.textContent).toContain('Checks on a schedule')
      expect(slot('flow-ops-raw', current)!.textContent).toContain('"cron": "0 * * * *"')

      expect(slot('flow-ops-triggers-canvas')!.textContent).toContain('Canvas service: reachable, version 9.9.9-test')
      expect(slot('flow-ops-triggers-arming')!.getAttribute('data-arming')).toBe('schedule')
      expect(slot('flow-ops-triggers-arming')!.textContent).toContain('0 * * * *')

      for (const gap of ['triggerHealth', 'connectionHealth', 'dryRun'] as const) {
        const note = slot(`flow-ops-unavailable-${gap}`)!
        expect(note.getAttribute('role')).toBe('note')
        expect(note.textContent).toContain(GAPS[gap].reason)
        expect(note.querySelector('button, [role="button"]')).toBeNull()
        expect(button(GAPS[gap].control)).toBeNull()
      }
      // Exactly the four reads, and nothing else.
      expect([...f.calls].sort()).toEqual(['GET /v1/auto/provider', `GET ${P}`, 'GET /v1/connection', 'GET /v1/flow/status'].sort())
    })

  test('a strategy and a status this screen does not know are shown as sent', async () => {
    const f = fake(routes({ [`GET ${P}`]: ok(populated('ARCHIVED_TEST', trigger({ strategy: 'TEST_STRATEGY' }))) }))
    await draw(f)
    expect(status().textContent).toContain('Unknown state')
    expect(status().textContent).toContain('ARCHIVED_TEST')
    expect(slot('flow-ops-triggers-current')!.textContent).toContain('TEST_STRATEGY')
    // Neither is assumed, so both ways out are offered.
    expect(slot('flow-ops-triggers-enable')).not.toBeNull()
    expect(slot('flow-ops-triggers-disable')).not.toBeNull()
  })

  test('empty: no trigger, no connector with a trigger, no connections', async () => {
    const f = fake(
      routes({
        [`GET ${P}`]: ok(populated('DISABLED', null)),
        'GET /v1/auto/provider': ok({ connectorCount: 1, runnableCount: 1, connectors: [CATALOG.connectors[3]] }),
        'GET /v1/connection': ok({ connections: [] }),
      }),
    )
    await draw(f)
    const empties = [...document.querySelectorAll('[data-slot="flow-ops-empty"]')].map((n) => n.textContent)
    expect(empties.some((e) => e!.includes('No trigger'))).toBe(true)
    expect(empties.some((e) => e!.includes('No connector offers a trigger') && e!.includes('1 connectors'))).toBe(true)
    expect(empties.some((e) => e!.includes('You have no connections'))).toBe(true)
    expect(slot('flow-ops-triggers-current')).toBeNull()
    expect(slot('flow-ops-triggers-change-open')).toBeNull()
    // The server refuses to turn on a flow with no trigger (auto.go setEnabled): said before the press.
    expect(slot('flow-ops-triggers-arming')!.getAttribute('data-arming')).toBe('none')
    expect(slot('flow-ops-triggers-arming')!.textContent).toContain('Turning on will be refused')
  })

  test('failed: the flow read says why, and Try again reads again', async () => {
    const f = fake(routes({ [`GET ${P}`]: refuse(503, 'the store is not ready') }))
    await draw(f)
    const failed = slot('flow-ops-failed')!
    expect(failed.getAttribute('role')).toBe('alert')
    expect(failed.textContent).toContain('This flow could not be loaded')
    expect(failed.textContent).toContain('the store is not ready')
    // Connection health does not wait on the flow.
    expect(slot('flow-ops-triggers-canvas')!.textContent).toContain('reachable')
    f.on(`GET ${P}`, ok(populated('ENABLED')))
    await tap(button('Try again', failed)!)
    await wait()
    expect(status().textContent).toContain('On: its trigger is armed')
    expect(f.count(`GET ${P}`)).toBe(2)
  })

  test('failed: the catalogue and the connections each fail on their own, and each reads again', async () => {
    const f = fake(routes({ 'GET /v1/auto/provider': refuse(500, 'catalogue test failure'), 'GET /v1/connection': refuse(503, 'credential store test failure') }))
    await draw(f)
    expect(status().textContent).toContain('Paused')
    const change = slot('flow-ops-triggers-change')!
    expect(slot('flow-ops-failed', change)!.textContent).toContain('catalogue test failure')
    const health = slot('flow-ops-triggers-health')!
    expect(slot('flow-ops-failed', health)!.textContent).toContain('credential store test failure')

    f.on('GET /v1/auto/provider', ok(CATALOG))
    await tap(button('Try again', change)!)
    await wait()
    expect(slot('flow-ops-triggers-change-open')).not.toBeNull()
    expect(f.count('GET /v1/auto/provider')).toBe(2)

    f.on('GET /v1/connection', ok(CONNECTIONS))
    await tap(button('Try again', health)!)
    await wait()
    expect(slot('flow-ops-triggers-connection-testclock:default')).not.toBeNull()
    expect(f.count('GET /v1/connection')).toBe(2)
  })

  test('with no flow chosen it asks for one, reads connection health, and calls nothing that needs a flow', async () => {
    const f = fake({ 'GET /v1/flow/status': ok({ reachable: true, version: '9.9.9-test' }), 'GET /v1/connection': ok(CONNECTIONS) })
    await draw(f, { flowId: null })
    expect(slot('flow-ops-empty')!.textContent).toContain('Choose a flow')
    expect(f.calls.some((c) => c.includes('/v1/auto/'))).toBe(false)
    expect([...f.calls].sort()).toEqual(['GET /v1/connection', 'GET /v1/flow/status'])
    expect(slot('flow-ops-triggers-canvas')!.textContent).toContain('reachable')
    expect(slot('flow-ops-triggers-connection-testpost:work')).not.toBeNull()
    expect(slot('flow-ops-unavailable-connectionHealth')).not.toBeNull()
    expect(slot('flow-ops-triggers-enable')).toBeNull()
    expect(slot('flow-ops-triggers-run-start')).toBeNull()
  })
})

// ── 1. State ────────────────────────────────────────────────────────────────

describe('turning on and pausing', () => {
  test('Turn on asks the platform once, and the state shown is the one it answered with', async () => {
    const f = fake(routes({ [`POST ${P}/enable`]: ok(row('ENABLED')) }))
    await draw(f)
    await tap(slot('flow-ops-triggers-enable')!)
    await wait()
    expect(f.count(`POST ${P}/enable`)).toBe(1)
    expect(f.count(`POST ${P}/disable`)).toBe(0)
    expect(status().textContent).toContain('On: its trigger is armed')
    expect(slot('flow-ops-notice', slot('flow-ops-triggers-state')!)!.getAttribute('role')).toBe('status')
    expect(slot('flow-ops-triggers-enable')).toBeNull()
    expect(slot('flow-ops-triggers-disable')).not.toBeNull()
  })

  test('the platform answering DISABLED to a turn-on leaves the screen saying Paused, not On', async () => {
    const f = fake(routes({ [`POST ${P}/enable`]: ok(row('DISABLED')) }))
    await draw(f)
    await tap(slot('flow-ops-triggers-enable')!)
    await wait()
    expect(f.count(`POST ${P}/enable`)).toBe(1)
    expect(status().textContent).toContain('Paused: its trigger is not armed')
    expect(status().textContent).not.toContain('On:')
    expect(slot('flow-ops-triggers-state')!.textContent).toContain('this flow is paused')
    expect(slot('flow-ops-triggers-state')!.textContent).not.toContain('this flow is on')
  })

  test('a double press sends one request, and every other control waits while it is in flight', async () => {
    const f = fake(routes({ [`POST ${P}/enable`]: ok(row('ENABLED')) }))
    await draw(f)
    const release = f.hold(`POST ${P}/enable`)
    const on = slot('flow-ops-triggers-enable')!
    await tap(on)
    await tap(slot('flow-ops-triggers-enable') ?? on)
    expect(f.count(`POST ${P}/enable`)).toBe(1)
    expect(slot('flow-ops-triggers-enable')!.textContent).toContain('Turning on')
    expect(status().textContent).toContain('Paused')
    for (const sibling of ['flow-ops-triggers-run-start', 'flow-ops-triggers-change-open', 'flow-ops-triggers-refresh-testclock:default']) expect(isOff(slot(sibling))).toBe(true)
    await act(async () => {
      release()
      await settle()
    })
    expect(status().textContent).toContain('On: its trigger is armed')
    expect(isOff(slot('flow-ops-triggers-run-start'))).toBe(false)
  })

  test('Enter on the focused control acts, as a keyboard does', async () => {
    const f = fake(routes({ [`POST ${P}/enable`]: ok(row('ENABLED')) }))
    await draw(f)
    slot('flow-ops-triggers-enable')!.focus()
    await press('Enter')
    await wait()
    expect(f.count(`POST ${P}/enable`)).toBe(1)
    expect(status().textContent).toContain('On')
  })

  test.each([
    [422, 'flow flow_test_1 does nothing yet; give it instructions at /v1/auto/automations/flow_test_1, or a step, before turning it on', 'nothing_to_run', 'Add a step, or choose another trigger, first.'],
    [409, 'flow flow_test_1 is an automation; change it at /v1/auto/automations/flow_test_1', 'automation', 'This flow is an automation'],
    [422, 'cron "* * * * * *" is not five fields, once a minute at most', '', ''],
    [503, 'automation engine not ready', '', ''],
  ])('a refused turn-on (%i) shows the platform\'s sentence and the state stays as the platform has it', async (code, sentence, token, hint) => {
    const f = fake(routes({ [`POST ${P}/enable`]: refuse(code, sentence, token) }))
    await draw(f)
    await tap(slot('flow-ops-triggers-enable')!)
    await wait()
    const notice = slot('flow-ops-notice', slot('flow-ops-triggers-state')!)!
    expect(notice.getAttribute('role')).toBe('alert')
    expect(notice.textContent).toContain('The flow was not turned on.')
    expect(notice.textContent).toContain(sentence)
    if (hint) expect(notice.textContent).toContain(hint)
    expect(status().textContent).toContain('Paused: its trigger is not armed')
    expect(slot('flow-ops-triggers-enable')).not.toBeNull()
    // The server stores the state before it arms the trigger, so a refusal is followed by a fresh read.
    expect(f.count(`GET ${P}`)).toBe(2)
  })

  test('no answer at all is not a turn-on, and nothing is read again', async () => {
    const f = fake(routes({ [`POST ${P}/enable`]: down }))
    await draw(f)
    await tap(slot('flow-ops-triggers-enable')!)
    await wait()
    expect(slot('flow-ops-notice', slot('flow-ops-triggers-state')!)!.textContent).toContain('did not answer')
    expect(status().textContent).toContain('Paused')
    expect(f.count(`GET ${P}`)).toBe(1)
  })

  test('Pause asks first; Cancel sends nothing; yes pauses once and the state follows the answer', async () => {
    const f = fake(routes({ [`GET ${P}`]: ok(populated('ENABLED')), [`POST ${P}/disable`]: ok(row('DISABLED')) }))
    await draw(f)
    expect(status().textContent).toContain('On: its trigger is armed')
    expect(slot('flow-ops-triggers-enable')).toBeNull()
    const pause = slot('flow-ops-triggers-disable')!
    pause.focus()
    await tap(pause)
    const dialog = slot('flow-ops-triggers-pause')!
    expect(dialog.textContent).toContain('Its schedule and event subscriptions are dropped.')
    expect(dialog.textContent).toContain('Runs already in flight are not stopped.')
    expect(dialog.textContent).toContain('It can still be started by hand.')
    expect(document.activeElement?.getAttribute('data-slot')).toBe('flow-ops-triggers-pause-cancel')
    await tap(slot('flow-ops-triggers-pause-cancel')!)
    expect(slot('flow-ops-triggers-pause')).toBeNull()
    expect(f.calls.some((c) => c.startsWith('POST'))).toBe(false)
    expect(status().textContent).toContain('On')
    expect(document.activeElement).toBe(pause)

    await tap(slot('flow-ops-triggers-disable')!)
    await press('Escape')
    expect(slot('flow-ops-triggers-pause')).toBeNull()
    expect(f.calls.some((c) => c.startsWith('POST'))).toBe(false)

    await tap(slot('flow-ops-triggers-disable')!)
    await tap(slot('flow-ops-triggers-pause-yes')!)
    await wait()
    expect(f.count(`POST ${P}/disable`)).toBe(1)
    expect(f.count(`POST ${P}/enable`)).toBe(0)
    expect(status().textContent).toContain('Paused: its trigger is not armed')
  })

  test('a refused pause shows the platform\'s sentence and the flow stays on', async () => {
    const f = fake(routes({ [`GET ${P}`]: ok(populated('ENABLED')), [`POST ${P}/disable`]: refuse(404, 'flow not found') }))
    await draw(f)
    await tap(slot('flow-ops-triggers-disable')!)
    await tap(slot('flow-ops-triggers-pause-yes')!)
    await wait()
    const notice = slot('flow-ops-notice', slot('flow-ops-triggers-state')!)!
    expect(notice.textContent).toContain('The flow was not paused.')
    expect(notice.textContent).toContain('flow not found')
    expect(status().textContent).toContain('On: its trigger is armed')
  })

  test('what turning on does is said from the trigger, as the server decides it', async () => {
    const cases: [unknown, Record<string, unknown>, string, string][] = [
      // A manual core trigger with no step after it: refused (automation.go bare).
      [trigger({ strategy: 'MANUAL', settings: { pieceName: 'core', triggerName: 'manual' }, nextAction: undefined }), {}, 'bare', 'Turning on will be refused'],
      // The same trigger with a step: accepted, arms nothing.
      [trigger({ strategy: 'MANUAL', settings: { pieceName: 'core', triggerName: 'manual' } }), {}, 'manual', 'Turning on arms nothing'],
      // An empty trigger: accepted, arms nothing.
      [trigger({ type: 'EMPTY', strategy: undefined, valid: false, settings: {} }), {}, 'nothing', 'The trigger is empty'],
      // A schedule with no cron: accepted, arms no schedule (auto.go pollingCron).
      [trigger({ settings: { pieceName: 'testclock', triggerName: 'tick', input: {} } }), {}, 'nothing', 'no cron expression'],
      // An event trigger: a subscription keyed connector/event (auto.go webhookKey).
      [trigger({ strategy: 'WEBHOOK', settings: { pieceName: 'testhook', triggerName: 'arrived' } }), {}, 'events', 'testhook/arrived'],
    ]
    for (const [trig, over, kind, words] of cases) {
      const f = fake(routes({ [`GET ${P}`]: ok(populated('DISABLED', trig, over)) }))
      await draw(f)
      const note = slot('flow-ops-triggers-arming')!
      expect(note.getAttribute('data-arming')).toBe(kind)
      expect(note.textContent).toContain(words)
      await at.done()
    }
  })

  test('an invalid trigger and a pinned published version are both said', async () => {
    const f = fake(routes({ [`GET ${P}`]: ok(populated('DISABLED', trigger({ valid: false }), { publishedVersionId: 'ver_test_0' })) }))
    await draw(f)
    expect(slot('flow-ops-triggers-invalid')!.textContent).toContain('not valid')
    expect(slot('flow-ops-triggers-pinned')!.textContent).toContain('ver_test_0')
  })
})

// ── 2. Trigger setup ────────────────────────────────────────────────────────

describe('changing the trigger', () => {
  test('only connectors with a trigger are offered, and one this deployment cannot run cannot be chosen', async () => {
    const f = fake(routes())
    await draw(f)
    const open = slot('flow-ops-triggers-change-open')!
    expect(open.getAttribute('aria-expanded')).toBe('false')
    await tap(open)
    expect(slot('flow-ops-triggers-change-open')!.getAttribute('aria-expanded')).toBe('true')
    expect(slot('flow-ops-triggers-connector-testclock')).not.toBeNull()
    expect(slot('flow-ops-triggers-connector-testhook')).not.toBeNull()
    // No trigger: not offered at all.
    expect(slot('flow-ops-triggers-connector-testplain')).toBeNull()

    const dark = slot('flow-ops-triggers-connector-testdark')!
    expect(dark.textContent).toContain('Test dark')
    expect(dark.textContent).toContain('Not runnable on this deployment')
    expect(dark.querySelector('svg')).not.toBeNull()
    expect(dark.matches('button, [role="button"]')).toBe(false)
    expect(dark.querySelector('button, [role="button"]')).toBeNull()
    await tap(dark)
    expect(slot('flow-ops-triggers-trigger-ping')).toBeNull()
    expect(slot('flow-ops-triggers-form')).toBeNull()

    // The filter narrows the list and can empty it.
    await type(slot('flow-ops-triggers-find')!, 'hook')
    expect(slot('flow-ops-triggers-connector-testhook')).not.toBeNull()
    expect(slot('flow-ops-triggers-connector-testclock')).toBeNull()
    await type(slot('flow-ops-triggers-find')!, 'zzz-no-such')
    expect(slot('flow-ops-triggers-chooser')!.textContent).toContain('No connector with a trigger matches this.')
  })

  test('Save stays off until every required input is filled', async () => {
    const f = fake(routes())
    await draw(f)
    await tap(slot('flow-ops-triggers-change-open')!)
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(true)
    await tap(slot('flow-ops-triggers-connector-testclock')!)
    expect(slot('flow-ops-triggers-connector-testclock')!.getAttribute('aria-pressed')).toBe('true')
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(true)
    await tap(slot('flow-ops-triggers-trigger-tick')!)
    expect(slot('flow-ops-triggers-form')!.textContent).toContain('Required')
    expect(slot('flow-ops-triggers-missing')!.textContent).toContain('Cron')
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(true)
    await tap(slot('flow-ops-triggers-save')!)
    expect(f.calls.some((c) => c.startsWith('POST'))).toBe(false)

    await type(slot('flow-ops-triggers-prop-cron')!, '*/5 * * * *')
    expect(slot('flow-ops-triggers-missing')).toBeNull()
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(false)

    // The name is required too.
    await type(slot('flow-ops-triggers-name')!, '  ')
    expect(slot('flow-ops-triggers-missing')!.textContent).toContain('Name')
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(true)
  })

  test('JSON that does not parse, or is the wrong kind, says so beside the field and blocks Save', async () => {
    const f = fake(routes())
    await draw(f)
    await chooseTick()
    await type(slot('flow-ops-triggers-prop-cron')!, '*/5 * * * *')
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(false)

    const form = slot('flow-ops-triggers-form')!
    await type(slot('flow-ops-triggers-prop-filter')!, '{"a": ')
    let alerts = [...form.querySelectorAll('[role="alert"]')].map((n) => n.textContent)
    expect(alerts).toEqual(['This is not valid JSON.'])
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(true)
    await tap(slot('flow-ops-triggers-save')!)
    expect(f.calls.some((c) => c.startsWith('POST'))).toBe(false)

    await type(slot('flow-ops-triggers-prop-filter')!, '[1, 2]')
    alerts = [...form.querySelectorAll('[role="alert"]')].map((n) => n.textContent)
    expect(alerts).toEqual(['This must be a JSON object, in braces.'])
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(true)

    await type(slot('flow-ops-triggers-prop-filter')!, '{"a": 1}')
    await type(slot('flow-ops-triggers-prop-tags')!, '{"not": "a list"}')
    alerts = [...form.querySelectorAll('[role="alert"]')].map((n) => n.textContent)
    expect(alerts).toEqual(['This must be a JSON array, in square brackets.'])

    await type(slot('flow-ops-triggers-prop-tags')!, '')
    await type(slot('flow-ops-triggers-prop-limit')!, 'three')
    alerts = [...form.querySelectorAll('[role="alert"]')].map((n) => n.textContent)
    expect(alerts).toEqual(['This must be a number.'])
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(true)

    await type(slot('flow-ops-triggers-prop-limit')!, '3')
    expect(form.querySelector('[role="alert"]')).toBeNull()
    expect(isOff(slot('flow-ops-triggers-save'))).toBe(false)
  })

  test('Save sends exactly the UPDATE_TRIGGER operation, once, and shows the version the platform answered with', async () => {
    const sent: Call[] = []
    const answered = version(trigger({ displayName: 'Test five-minute check', settings: { pieceName: 'testclock', pieceVersion: '0.1.0', triggerName: 'tick', input: { cron: '*/5 * * * *', limit: 3, strict: true, filter: { a: 1 } } } }))
    const f = fake(
      routes({
        [`POST ${P}/operations`]: (call) => {
          sent.push(call)
          return ok(answered)
        },
      }),
    )
    await draw(f)
    await chooseTick()
    await type(slot('flow-ops-triggers-name')!, 'Test five-minute check')
    await type(slot('flow-ops-triggers-prop-cron')!, '*/5 * * * *')
    await type(slot('flow-ops-triggers-prop-limit')!, '3')
    await tap(slot('flow-ops-triggers-prop-strict')!)
    await type(slot('flow-ops-triggers-prop-filter')!, '{"a": 1}')

    const release = f.hold(`POST ${P}/operations`)
    const save = slot('flow-ops-triggers-save')!
    await tap(save)
    await tap(slot('flow-ops-triggers-save') ?? save)
    expect(f.count(`POST ${P}/operations`)).toBe(1)
    // Nothing is shown as saved before the platform says so.
    expect(slot('flow-ops-triggers-current')!.textContent).toContain('Test hourly check')
    await act(async () => {
      release()
      await settle()
    })

    expect(sent).toHaveLength(1)
    expect(sent[0].method).toBe('POST')
    expect(sent[0].path).toBe(`${P}/operations`)
    expect(sent[0].body).toEqual({
      type: 'UPDATE_TRIGGER',
      request: {
        name: 'trigger',
        type: 'PIECE_TRIGGER',
        displayName: 'Test five-minute check',
        valid: true,
        strategy: 'POLLING',
        // `tags` was left empty and is optional, so it is not sent.
        settings: { pieceName: 'testclock', pieceVersion: '0.1.0', triggerName: 'tick', input: { cron: '*/5 * * * *', limit: 3, strict: true, filter: { a: 1 } } },
      },
    })

    const current = slot('flow-ops-triggers-current')!
    expect(current.textContent).toContain('Test five-minute check')
    expect(slot('flow-ops-raw', current)!.textContent).toContain('"cron": "*/5 * * * *"')
    const setup = slot('flow-ops-triggers-setup')!
    const notice = slot('flow-ops-notice', setup)!
    expect(notice.getAttribute('role')).toBe('status')
    expect(notice.textContent).toContain('ver_test_1')
    expect(notice.textContent).toContain('A published version keeps running until it is republished on the Install screen.')
    // Saving a trigger does not turn anything on, and the screen does not pretend it did.
    expect(status().textContent).toContain('Paused')
    expect(f.count(`POST ${P}/enable`)).toBe(0)
    expect(slot('flow-ops-triggers-form')).toBeNull()
    expect(slot('flow-ops-triggers-change-open')!.getAttribute('aria-expanded')).toBe('false')
  })

  test('a trigger with no trigger step yet is saved under the name `trigger`, with an untouched switch sent as off', async () => {
    const sent: Call[] = []
    const f = fake(
      routes({
        [`GET ${P}`]: ok(populated('DISABLED', null)),
        [`POST ${P}/operations`]: (call) => {
          sent.push(call)
          return ok(version(trigger()))
        },
      }),
    )
    await draw(f)
    await chooseTick()
    await type(slot('flow-ops-triggers-prop-cron')!, '0 * * * *')
    await tap(slot('flow-ops-triggers-save')!)
    await wait()
    expect(sent[0].body).toEqual({
      type: 'UPDATE_TRIGGER',
      request: { name: 'trigger', type: 'PIECE_TRIGGER', displayName: 'Every tick', valid: true, strategy: 'POLLING', settings: { pieceName: 'testclock', pieceVersion: '0.1.0', triggerName: 'tick', input: { cron: '0 * * * *', strict: false } } },
    })
    expect(slot('flow-ops-triggers-current')!.textContent).toContain('Test hourly check')
  })

  test('a refused save shows the platform\'s sentence, keeps the form, and the trigger shown does not change', async () => {
    const f = fake(routes({ [`POST ${P}/operations`]: refuse(422, 'cron "bad" is not five fields, once a minute at most') }))
    await draw(f)
    await chooseTick()
    await type(slot('flow-ops-triggers-prop-cron')!, 'bad')
    await tap(slot('flow-ops-triggers-save')!)
    await wait()
    const chooser = slot('flow-ops-triggers-chooser')!
    const notice = slot('flow-ops-notice', chooser)!
    expect(notice.getAttribute('role')).toBe('alert')
    expect(notice.textContent).toContain('The trigger was not saved.')
    expect(notice.textContent).toContain('cron "bad" is not five fields, once a minute at most')
    expect(slot('flow-ops-triggers-current')!.textContent).toContain('Test hourly check')
    expect(slot('flow-ops-raw', slot('flow-ops-triggers-current')!)!.textContent).toContain('0 * * * *')
    expect(slot('flow-ops-triggers-form')).not.toBeNull()
    expect(f.count(`POST ${P}/operations`)).toBe(1)
  })

  test('Cancel closes the chooser and sends nothing', async () => {
    const f = fake(routes())
    await draw(f)
    await chooseTick()
    await tap(slot('flow-ops-triggers-change-cancel')!)
    expect(slot('flow-ops-triggers-form')).toBeNull()
    expect(slot('flow-ops-triggers-save')).toBeNull()
    expect(f.calls.some((c) => c.startsWith('POST'))).toBe(false)
  })
})

// ── 3. Connection health ────────────────────────────────────────────────────

describe('connection health', () => {
  test('a canvas service that says it is unreachable is not reachable; a check that failed is only unchecked', async () => {
    const f = fake(routes({ 'GET /v1/flow/status': ok({ reachable: false }) }))
    await draw(f)
    const canvas = slot('flow-ops-triggers-canvas')!
    expect(canvas.textContent).toContain('Canvas service: not reachable')
    expect(canvas.querySelector('svg')).not.toBeNull()
    await at.done()

    const g = fake(routes({ 'GET /v1/flow/status': refuse(502, 'gateway test failure') }))
    await draw(g)
    const unchecked = slot('flow-ops-triggers-canvas')!
    expect(unchecked.textContent).toContain('Canvas service: could not be checked')
    expect(unchecked.textContent).toContain('gateway test failure')
    expect(unchecked.textContent).not.toContain('not reachable')
    g.on('GET /v1/flow/status', ok({ reachable: true }))
    await tap(button('Try again', unchecked)!)
    await wait()
    expect(slot('flow-ops-triggers-canvas')!.textContent).toContain('Canvas service: reachable, version not reported')
    expect(g.count('GET /v1/flow/status')).toBe(2)
  })

  test('each connection says its provider, label, account, scopes, when it was made, and whether its token has expired', async () => {
    const f = fake(routes())
    await draw(f)
    const past = slot('flow-ops-triggers-connection-testclock:default')!
    expect(past.textContent).toContain('testclock')
    expect(past.textContent).toContain('default')
    expect(past.textContent).toContain('test-account-testclock')
    expect(past.textContent).toContain('2 granted')
    expect(past.querySelector('time')!.getAttribute('datetime')).toBeTruthy()
    const expired = slot('flow-ops-triggers-expiry', past)!
    expect(expired.getAttribute('data-state')).toBe('expired')
    expect(expired.textContent).toContain('Expired')
    expect(expired.querySelector('svg')).not.toBeNull()
    expect(expired.querySelector('time')!.getAttribute('datetime')).toBe('2020-01-01T00:00:00.000Z')

    const forever = slot('flow-ops-triggers-expiry', slot('flow-ops-triggers-connection-testpost:work')!)!
    expect(forever.getAttribute('data-state')).toBe('never')
    expect(forever.textContent).toBe('Does not expire')
    expect(forever.querySelector('time')).toBeNull()

    const ahead = slot('flow-ops-triggers-connection-testfar:default')!
    const later = slot('flow-ops-triggers-expiry', ahead)!
    expect(later.getAttribute('data-state')).toBe('expires')
    expect(later.textContent).toContain('Expires')
    expect(later.textContent).not.toContain('Expired')
    expect(later.querySelector('time')!.getAttribute('datetime')).toBe('2999-01-01T00:00:00.000Z')
    expect(ahead.textContent).toContain('Scopes')
    expect(ahead.textContent).toContain('none')
  })

  test('expiry is read against the clock at the time of drawing', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('3000-01-01T00:00:00Z'))
    try {
      const f = fake(routes())
      await draw(f)
      expect(slot('flow-ops-triggers-expiry', slot('flow-ops-triggers-connection-testfar:default')!)!.getAttribute('data-state')).toBe('expired')
      expect(slot('flow-ops-triggers-expiry', slot('flow-ops-triggers-connection-testpost:work')!)!.getAttribute('data-state')).toBe('never')
    } finally {
      vi.restoreAllMocks()
    }
  })

  test('Refresh token asks once, and the connections are read again for the new expiry', async () => {
    const f = fake(routes({ [REFRESH]: ok({ refreshed: true, connector: connection('testclock', 'default', { expiresAt: '2999-06-01T00:00:00Z' }) }) }))
    await draw(f)
    const release = f.hold(REFRESH)
    const refresh = button('Refresh token for testclock:default')!
    expect(refresh).toBe(slot('flow-ops-triggers-refresh-testclock:default'))
    f.on('GET /v1/connection', ok({ connections: [connection('testclock', 'default', { expiresAt: '2999-06-01T00:00:00Z' })] }))
    await tap(refresh)
    await tap(slot('flow-ops-triggers-refresh-testclock:default') ?? refresh)
    expect(f.count(REFRESH)).toBe(1)
    // Still the old answer: nothing is assumed about the token until the platform is asked again.
    expect(slot('flow-ops-triggers-expiry')!.getAttribute('data-state')).toBe('expired')
    await act(async () => {
      release()
      await settle()
    })
    await wait()
    expect(f.count('GET /v1/connection')).toBe(2)
    expect(slot('flow-ops-triggers-expiry', slot('flow-ops-triggers-connection-testclock:default')!)!.getAttribute('data-state')).toBe('expires')
    expect(slot('flow-ops-notice', slot('flow-ops-triggers-health')!)!.getAttribute('role')).toBe('status')
  })

  test('a provider that cannot refresh says so in the platform\'s words, and nothing is read again', async () => {
    const f = fake(routes({ [REFRESH]: refuse(400, 'refresh not supported') }))
    await draw(f)
    await tap(slot('flow-ops-triggers-refresh-testclock:default')!)
    await wait()
    const notice = slot('flow-ops-notice', slot('flow-ops-triggers-health')!)!
    expect(notice.getAttribute('role')).toBe('alert')
    expect(notice.textContent).toContain('The token was not refreshed.')
    expect(notice.textContent).toContain('refresh not supported')
    expect(f.count('GET /v1/connection')).toBe(1)
    expect(slot('flow-ops-triggers-expiry', slot('flow-ops-triggers-connection-testclock:default')!)!.getAttribute('data-state')).toBe('expired')
  })

  test('a trigger whose connector requires a connection the reader lacks says so, about the reader only', async () => {
    const hook = trigger({ strategy: 'WEBHOOK', settings: { pieceName: 'testhook', pieceVersion: '2.0.0', triggerName: 'arrived' } })
    const f = fake(routes({ [`GET ${P}`]: ok(populated('DISABLED', hook)) }))
    await draw(f)
    const needs = slot('flow-ops-triggers-needs')!
    expect(needs.textContent).toContain('This trigger needs a connection to testhook, and you have none')
    expect(needs.textContent).toContain('Connections are your own')
    expect(needs.querySelector('svg')).not.toBeNull()
    await at.done()

    // With a connection to that provider, nothing is said.
    const g = fake(routes({ [`GET ${P}`]: ok(populated('DISABLED', hook)), 'GET /v1/connection': ok({ connections: [connection('testhook', 'default')] }) }))
    await draw(g)
    expect(slot('flow-ops-triggers-needs')).toBeNull()
    await at.done()

    // A connector that requires none: nothing is said either.
    const h = fake(routes({ 'GET /v1/connection': ok({ connections: [] }) }))
    await draw(h)
    expect(slot('flow-ops-triggers-needs')).toBeNull()
  })
})

// ── 4. Test run ─────────────────────────────────────────────────────────────

const RUN = { id: 'run_test_1', flowId: FLOW, flowVersionId: 'ver_test_1', status: 'RUNNING', startTime: T0, finishTime: 0, created: T0, updated: T0 }

describe('starting a real run', () => {
  test('it asks first and says plainly it is real; Cancel sends nothing', async () => {
    const started = vi.fn()
    const f = fake(routes({ [`POST ${P}/run`]: ok(RUN, 201) }))
    await draw(f, { onRunStarted: started })
    const start = button('Start a real run')!
    expect(start).toBe(slot('flow-ops-triggers-run-start'))
    start.focus()
    await tap(start)
    const dialog = slot('flow-ops-triggers-run-confirm')!
    expect(dialog.textContent).toContain('This is a real run, not a test.')
    expect(dialog.textContent).toContain('Its steps send messages, post, and may charge.')
    expect(dialog.textContent).toContain('There is no dry run.')
    expect(document.activeElement?.getAttribute('data-slot')).toBe('flow-ops-triggers-run-confirm-cancel')
    await tap(slot('flow-ops-triggers-run-confirm-cancel')!)
    expect(slot('flow-ops-triggers-run-confirm')).toBeNull()
    expect(f.count(`POST ${P}/run`)).toBe(0)
    expect(started).not.toHaveBeenCalled()
    expect(slot('flow-ops-triggers-run-result')).toBeNull()
    expect(document.activeElement).toBe(start)
  })

  test('a double press starts one run; the run shown is the one the platform answered with', async () => {
    const started = vi.fn()
    const f = fake(routes({ [`POST ${P}/run`]: ok(RUN, 201) }))
    await draw(f, { onRunStarted: started })
    const release = f.hold(`POST ${P}/run`)
    await tap(slot('flow-ops-triggers-run-start')!)
    const yes = slot('flow-ops-triggers-run-confirm-yes')!
    await tap(yes)
    if (yes.isConnected) await tap(yes)
    // A second try while the first is in flight: the control is off, and a forced confirm would still be dropped.
    expect(isOff(slot('flow-ops-triggers-run-start'))).toBe(true)
    await tap(slot('flow-ops-triggers-run-start')!)
    const again = slot('flow-ops-triggers-run-confirm-yes')
    if (again) await tap(again)
    expect(f.count(`POST ${P}/run`)).toBe(1)
    expect(slot('flow-ops-triggers-run-result')).toBeNull()
    expect(started).not.toHaveBeenCalled()
    await act(async () => {
      release()
      await settle()
    })
    expect(f.count(`POST ${P}/run`)).toBe(1)
    const result = slot('flow-ops-triggers-run-result')!
    const notice = slot('flow-ops-notice', result)!
    expect(notice.getAttribute('role')).toBe('status')
    expect(notice.textContent).toContain('run_test_1')
    expect(notice.textContent).toContain('RUNNING')
    expect(slot('flow-ops-outcome', result)!.getAttribute('data-outcome')).toBe('running')
    expect(started).toHaveBeenCalledTimes(1)
    expect(started).toHaveBeenCalledWith('run_test_1')
  })

  test('a status this app does not know is shown as unknown, with the word the platform sent', async () => {
    const f = fake(routes({ [`POST ${P}/run`]: ok({ ...RUN, status: 'TEST_LIMBO' }, 201) }))
    await draw(f)
    await tap(slot('flow-ops-triggers-run-start')!)
    await tap(slot('flow-ops-triggers-run-confirm-yes')!)
    await wait()
    const mark = slot('flow-ops-outcome', slot('flow-ops-triggers-run-result')!)!
    expect(mark.getAttribute('data-outcome')).toBe('unknown')
    expect(mark.textContent).toContain('TEST_LIMBO')
  })

  test.each([
    [429, 'automations: per-org run budget exceeded', ''],
    [429, 'automations: too many concurrent run-starts for this org', ''],
    [429, 'this plan\'s 100 automation runs this day are used; they start again at 00:00 UTC', 'plan_allowance_used'],
    [402, 'automations run on a paid plan; upgrade to run this one', 'paid_plan_required'],
    [503, 'automation engine not ready', ''],
    [409, 'flow flow_test_1 is an automation; change it at /v1/auto/automations/flow_test_1', 'automation'],
    [404, 'flow has no runnable version', ''],
  ])('a refused run (%i: %s) shows the platform\'s sentence and no run', async (code, sentence, token) => {
    const started = vi.fn()
    const f = fake(routes({ [`POST ${P}/run`]: refuse(code, sentence, token) }))
    await draw(f, { onRunStarted: started })
    await tap(slot('flow-ops-triggers-run-start')!)
    await tap(slot('flow-ops-triggers-run-confirm-yes')!)
    await wait()
    const notice = slot('flow-ops-notice', slot('flow-ops-triggers-run')!)!
    expect(notice.getAttribute('role')).toBe('alert')
    expect(notice.textContent).toContain('No run was started.')
    expect(notice.textContent).toContain(sentence)
    expect(slot('flow-ops-triggers-run-result')).toBeNull()
    expect(started).not.toHaveBeenCalled()
    expect(f.count(`POST ${P}/run`)).toBe(1)
    expect(status().textContent).toContain('Paused')
  })

  test('the keyboard starts a run through the same confirm', async () => {
    const f = fake(routes({ [`POST ${P}/run`]: ok(RUN, 201) }))
    await draw(f)
    slot('flow-ops-triggers-run-start')!.focus()
    await press('Enter')
    // Focus opens on Cancel, so Enter alone never says yes.
    await press('Enter')
    expect(f.count(`POST ${P}/run`)).toBe(0)
    slot('flow-ops-triggers-run-start')!.focus()
    await press('Enter')
    slot('flow-ops-triggers-run-confirm-yes')!.focus()
    await press('Enter')
    await wait()
    expect(f.count(`POST ${P}/run`)).toBe(1)
    expect(slot('flow-ops-triggers-run-result')).not.toBeNull()
  })
})

// ── Motion ──────────────────────────────────────────────────────────────────

describe('reduced motion', () => {
  test('nothing on the screen turns: waiting, ready, in flight, or with a running run', async () => {
    const restore = motion(true)
    const f = fake(routes({ [`POST ${P}/run`]: ok(RUN, 201) }))
    const release = f.hold(`GET ${P}`)
    await draw(f)
    expect(screen().querySelector('.animate-spin')).toBeNull()
    await act(async () => {
      release()
      await settle()
    })
    expect(screen().querySelector('.animate-spin')).toBeNull()
    const hold = f.hold(`POST ${P}/run`)
    await tap(slot('flow-ops-triggers-run-start')!)
    await tap(slot('flow-ops-triggers-run-confirm-yes')!)
    expect(screen().querySelector('.animate-spin')).toBeNull()
    await act(async () => {
      hold()
      await settle()
    })
    expect(slot('flow-ops-outcome')!.getAttribute('data-outcome')).toBe('running')
    expect(screen().querySelector('.animate-spin')).toBeNull()
    expect(document.querySelector('.animate-spin')).toBeNull()
    restore()
  })
})
