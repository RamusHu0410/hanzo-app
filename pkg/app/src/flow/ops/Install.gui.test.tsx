// Install, drawn with the real kit against a platform that answers from a table:
// what can be installed and what already is, the confirm in front of an install,
// a flow's versions, what changed between two of them, and which one runs.
import { act, createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, press, tap, type Mounted } from '../../../vitest.real'
import { GAPS, flowClient, type Call } from '../contract'
import { Install } from './Install'
import { button, down, fake, motion, ok, refuse, settle, slot, type Fake, type Route } from './testkit'

let at: Mounted
afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

// ── Fixtures, shaped as apps/auto marshals them ─────────────────────────────

const STARTERS = {
  data: [
    { key: 'starter_test_a', name: 'Test starter alpha', description: 'A synthetic starter that is installed.', instructions: 'Synthetic instructions alpha.', schedule: { kind: 'weekdays', at: '08:00' }, icon: 'sunrise' },
    { key: 'starter_test_b', name: 'Test starter beta', description: 'A synthetic starter whose copy was edited.', instructions: 'Synthetic instructions beta.', schedule: { kind: 'weekly', day: 'fri', at: '16:00' }, icon: 'list-checks' },
    { key: 'starter_test_c', name: 'Test starter gamma', description: 'A synthetic starter nobody installed.', instructions: 'Synthetic instructions gamma.', schedule: { kind: 'daily', at: '09:00' }, icon: 'radar' },
  ],
}

const automation = (id: string, name: string, instructions: string, schedule: Record<string, string>) => ({
  id,
  name,
  instructions,
  project: null,
  model: null,
  schedule,
  permissions: 'ask',
  notify: false,
  postTo: [],
  enabled: false,
  draft: false,
  source: 'workflow',
  next: null,
  last: null,
  created: '2026-01-05T08:00:00Z',
  updated: '2026-01-05T08:00:00Z',
})

const ALPHA = automation('flow_test_1', 'Test starter alpha', 'Synthetic instructions alpha.', { kind: 'weekdays', at: '08:00', tz: 'UTC' })
const BETA = automation('flow_test_2', 'Test starter beta', 'Synthetic instructions beta, edited by a test.', { kind: 'weekly', day: 'fri', at: '16:00', tz: 'UTC' })
const GAMMA = automation('flow_test_9', 'Test starter gamma', 'Synthetic instructions gamma.', { kind: 'daily', at: '09:00', tz: 'UTC' })
const AUTOMATIONS = { data: [ALPHA, BETA] }

type Step = { name: string; type: string; displayName: string; valid: boolean; settings: Record<string, unknown>; nextAction?: Step }

const step = (name: string, displayName: string, actionName: string, input: Record<string, unknown>, nextAction?: Step): Step => ({
  name,
  type: 'PIECE',
  displayName,
  valid: true,
  settings: { pieceName: 'piece_test', pieceVersion: '0.1.0', actionName, input },
  ...(nextAction ? { nextAction } : {}),
})

const version = (id: string, created: number, chain: Step | undefined, over: Record<string, unknown> = {}) => ({
  id,
  flowId: 'flow_test_1',
  displayName: 'Test flow',
  trigger: {
    name: 'trigger',
    type: 'PIECE_TRIGGER',
    displayName: 'Test trigger',
    valid: true,
    strategy: 'POLLING',
    settings: { pieceName: 'piece_test', pieceVersion: '0.1.0', triggerName: 'tick', input: { every: 'hour' } },
    ...(chain ? { nextAction: chain } : {}),
  },
  valid: true,
  state: 'DRAFT',
  schemaVersion: '21',
  created,
  updated: created,
  ...over,
})

// The older version: trigger → step_1 (to: first) → step_2.
const OLD = version('ver_test_1', 1767600000000, step('step_1', 'Send a test note', 'send', { to: 'first@test.invalid' }, step('step_2', 'File a test copy', 'file', { folder: 'test' })), { state: 'LOCKED' })
// The newer one: trigger → step_1 (to: second) → step_3. step_2 is gone, step_3 is new.
const NEW = version('ver_test_2', 1767686400000, step('step_1', 'Send a test note', 'send', { to: 'second@test.invalid' }, step('step_3', 'Count the test notes', 'count', { unit: 'note' })), { valid: false })
const VERSIONS = { data: [NEW, OLD] }

const flow = (publishedVersionId: string, latest: unknown = NEW) => ({
  id: 'flow_test_1',
  projectId: 'org_test',
  externalId: '',
  folderId: '',
  status: 'DISABLED',
  publishedVersionId,
  created: 1767600000000,
  updated: 1767686400000,
  version: latest,
})

/** A flow as PATCH answers it: the flow alone, with no version. */
const patched = (publishedVersionId: string) => {
  const { version: _, ...rest } = flow(publishedVersionId)
  return rest
}

const T = 'GET /v1/auto/templates'
const A = 'GET /v1/auto/automations'
const F = 'GET /v1/auto/flows/flow_test_1'
const V = 'GET /v1/auto/flows/flow_test_1/versions'
const POST = 'POST /v1/auto/automations'
const PATCH = 'PATCH /v1/auto/flows/flow_test_1'

const platform = (over: Record<string, Route> = {}): Fake => fake({ [T]: ok(STARTERS), [A]: ok(AUTOMATIONS), [F]: ok(flow('ver_test_1')), [V]: ok(VERSIONS), ...over })

async function draw(f: Fake, props: { flowId?: string | null; onInstalled?: (id: string) => void } = {}, theme?: 'dark' | 'light') {
  at = await mount(theme)
  await at.draw(createElement(Install, { client: flowClient(f.send), flowId: null, ...props }))
}

const wait = () => act(() => settle())
const state = (key: string) => slot('flow-ops-install-starter-state', slot(`flow-ops-install-starter-${key}`)!)!.getAttribute('data-state')
const go = (key: string) => slot(`flow-ops-install-go-${key}`)!
const picker = (name: string) => {
  const el = slot(name)!
  return (el.tagName === 'SELECT' ? el : el.querySelector('select')!) as HTMLSelectElement
}
const choose = (el: HTMLSelectElement, value: string) =>
  act(async () => {
    el.value = value
    el.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
  })
const change = (name: string) => slot(`flow-ops-install-diff-${name}`)!.getAttribute('data-change')

// ── The screen ──────────────────────────────────────────────────────────────

describe('Install: reading', () => {
  test('waits, then shows the starters; with no flow chosen it asks for one and reads no flow', async () => {
    const f = platform()
    const release = f.hold(T)
    await draw(f)
    const root = slot('flow-ops-install')!
    expect(root.querySelector('h2')!.textContent).toBe('Install')
    const loading = slot('flow-ops-loading', slot('flow-ops-install-starters')!)!
    expect(loading.getAttribute('role')).toBe('status')
    expect(loading.getAttribute('aria-label')).toBe('Loading starters')
    release()
    await wait()
    expect(slot('flow-ops-loading')).toBeNull()
    expect(slot('flow-ops-install-starter-starter_test_a')!.textContent).toContain('Test starter alpha')
    expect(slot('flow-ops-install-starter-starter_test_c')!.textContent).toContain('A synthetic starter nobody installed.')
    expect(slot('flow-ops-empty', slot('flow-ops-install-versions')!)!.textContent).toContain('Choose a flow')
    // Exactly the two reads this section owns, and nothing about a flow nobody chose.
    expect([...f.calls].sort()).toEqual([A, T])
  })

  for (const theme of ['dark', 'light'] as const)
    test(`ready, with a flow: starters, versions and the comparison (${theme})`, async () => {
      const f = platform()
      await draw(f, { flowId: 'flow_test_1' }, theme)
      expect(slot('flow-ops-install-starter-starter_test_b')).not.toBeNull()
      expect(slot('flow-ops-install-version-ver_test_2')).not.toBeNull()
      expect(slot('flow-ops-install-version-ver_test_1')).not.toBeNull()
      expect(slot('flow-ops-install-diff')).not.toBeNull()
      expect(slot('flow-ops-failed')).toBeNull()
      expect([...f.calls].sort()).toEqual([A, F, V, T].sort())
    })

  test('empty: a platform with no starters and a flow with no versions say so', async () => {
    const f = platform({ [T]: ok({ data: [] }), [A]: ok({ data: [] }), [V]: ok({ data: [] }), [F]: ok(flow('', undefined)) })
    await draw(f, { flowId: 'flow_test_1' })
    expect(slot('flow-ops-empty', slot('flow-ops-install-starters')!)!.textContent).toContain('No starters')
    expect(slot('flow-ops-empty', slot('flow-ops-install-versions')!)!.textContent).toContain('No versions')
    expect(document.querySelector('[data-slot^="flow-ops-install-go-"]')).toBeNull()
    expect(document.querySelector('[data-slot^="flow-ops-install-publish-"]')).toBeNull()
  })

  test('the starters fail in the platform\'s words, and Try again reads them again', async () => {
    const f = platform({ [T]: refuse(503, 'the starter list is not ready') })
    await draw(f)
    const failed = slot('flow-ops-failed', slot('flow-ops-install-starters')!)!
    expect(failed.getAttribute('role')).toBe('alert')
    expect(failed.textContent).toContain('the starter list is not ready')
    f.on(T, ok(STARTERS))
    await tap(button('Try again', failed)!)
    expect(slot('flow-ops-failed')).toBeNull()
    expect(slot('flow-ops-install-starter-starter_test_a')).not.toBeNull()
    expect(f.count(T)).toBe(2)
  })

  test('the versions fail on their own, and Try again reads the flow and its versions again', async () => {
    const f = platform({ [V]: down })
    await draw(f, { flowId: 'flow_test_1' })
    const failed = slot('flow-ops-failed', slot('flow-ops-install-versions')!)!
    expect(failed.textContent).toContain('did not answer')
    // The starters are not taken down with it.
    expect(slot('flow-ops-install-starter-starter_test_a')).not.toBeNull()
    f.on(V, ok(VERSIONS))
    await tap(button('Try again', failed)!)
    expect(slot('flow-ops-failed')).toBeNull()
    expect(slot('flow-ops-install-version-ver_test_1')).not.toBeNull()
    expect(f.count(V)).toBe(2)
    expect(f.count(F)).toBe(2)
  })

  test('when the installed list cannot be read, no starter is called installed or not installed', async () => {
    const f = platform({ [A]: refuse(403, 'automations are not yours to list') })
    await draw(f)
    expect(slot('flow-ops-failed', slot('flow-ops-install-starters')!)!.textContent).toContain('automations are not yours to list')
    for (const key of ['starter_test_a', 'starter_test_b', 'starter_test_c']) expect(state(key)).toBe('unknown')
    expect(slot('flow-ops-install-starters')!.textContent).not.toContain('Not installed')
    f.on(A, ok(AUTOMATIONS))
    await tap(button('Try again', slot('flow-ops-failed')!)!)
    expect(state('starter_test_a')).toBe('installed')
  })
})

describe('Install: starters', () => {
  test('tells installed, installed with other instructions, and not installed apart, in words', async () => {
    await draw(platform())
    expect(state('starter_test_a')).toBe('installed')
    const alpha = slot('flow-ops-install-starter-starter_test_a')!
    expect(slot('flow-ops-install-starter-state', alpha)!.textContent).toBe('Installed')
    expect(slot('flow-ops-install-starter-state', alpha)!.querySelector('svg')).not.toBeNull()
    expect(alpha.textContent).toContain('flow_test_1')

    expect(state('starter_test_b')).toBe('differs')
    const beta = slot('flow-ops-install-starter-starter_test_b')!
    expect(slot('flow-ops-install-starter-state', beta)!.textContent).toBe('Installed, instructions differ')
    const both = [...beta.querySelectorAll('[data-slot="flow-ops-raw"]')].map((r) => r.textContent)
    expect(both).toEqual(['Synthetic instructions beta.', 'Synthetic instructions beta, edited by a test.'])

    expect(state('starter_test_c')).toBe('absent')
    expect(slot('flow-ops-install-starter-state', slot('flow-ops-install-starter-starter_test_c')!)!.textContent).toBe('Not installed')
  })

  test('a name that matches with other instructions is not an exact copy, and the same instructions under another name is nothing', async () => {
    const f = platform({ [A]: ok({ data: [automation('flow_test_3', 'Test starter renamed', 'Synthetic instructions gamma.', { kind: 'manual', tz: 'UTC' })] }) })
    await draw(f)
    expect(state('starter_test_a')).toBe('absent')
    expect(state('starter_test_c')).toBe('absent')
  })

  test('the schedule is said from the fields sent, with no next run and no zone made up', async () => {
    await draw(platform())
    const alpha = slot('flow-ops-install-starter-starter_test_a')!
    expect(alpha.textContent).toContain('Every weekday at 08:00')
    expect(alpha.textContent).toContain('Time zonenot reported')
    expect(slot('flow-ops-install-starter-starter_test_b')!.textContent).toContain('Every week on Friday at 16:00')
    expect(slot('flow-ops-install-starter-starter_test_c')!.textContent).toContain('Every day at 09:00')
    expect(slot('flow-ops-install-starters')!.textContent).not.toMatch(/next run/i)
  })

  test('instructions stay behind a disclosure, which the keyboard opens and closes', async () => {
    await draw(platform())
    const row = slot('flow-ops-install-starter-starter_test_c')!
    const toggle = slot('flow-ops-install-expand-starter_test_c')!
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(row.textContent).not.toContain('Synthetic instructions gamma.')
    toggle.focus()
    await press('Enter')
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(slot('flow-ops-raw', row)!.textContent).toBe('Synthetic instructions gamma.')
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).not.toBeNull()
    await press('Enter')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(slot('flow-ops-raw', row)).toBeNull()
  })

  test('the confirm says exactly what will be created, and Cancel sends nothing', async () => {
    const f = platform()
    const installed = vi.fn()
    await draw(f, { onInstalled: installed })
    const before = f.calls.length
    await tap(go('starter_test_c'))
    const dialog = slot('flow-ops-install-confirm')!
    expect(dialog.getAttribute('role')).toMatch(/dialog/)
    expect(dialog.textContent).toContain('Install Test starter gamma?')
    expect(dialog.textContent).toContain('Synthetic instructions gamma.')
    expect(dialog.textContent).toContain('Every day at 09:00')
    expect(dialog.textContent).toContain('Off (enabled: false)')
    expect(dialog.textContent).toContain('ask')
    expect(dialog.textContent).toContain('Nothing runs until someone turns it on in Triggers.')
    expect(slot('flow-ops-install-confirm-zone')!.textContent).toContain('UTC')
    // Cancel holds the focus the dialog opens with, so Enter never says yes by accident.
    expect(document.activeElement?.getAttribute('data-slot')).toBe('flow-ops-install-confirm-cancel')
    await press('Enter')
    expect(slot('flow-ops-install-confirm')).toBeNull()
    await tap(go('starter_test_c'))
    await press('Escape')
    expect(slot('flow-ops-install-confirm')).toBeNull()
    expect(f.calls.length).toBe(before)
    expect(f.count(POST)).toBe(0)
    expect(installed).not.toHaveBeenCalled()
    expect(slot('flow-ops-notice')).toBeNull()
    expect(state('starter_test_c')).toBe('absent')
  })

  test('install sends one POST, created off and asking, and success is the platform\'s own answer', async () => {
    const bodies: unknown[] = []
    const f = platform({
      [POST]: (call: Call) => {
        bodies.push(call.body)
        return ok(GAMMA, 201)
      },
    })
    const installed = vi.fn()
    await draw(f, { onInstalled: installed })
    await tap(go('starter_test_c'))
    // What the platform lists once the automation exists.
    f.on(A, ok({ data: [ALPHA, BETA, GAMMA] }))
    await tap(slot('flow-ops-install-confirm-yes')!)
    await wait()
    expect(f.count(POST)).toBe(1)
    expect(bodies).toEqual([{ name: 'Test starter gamma', instructions: 'Synthetic instructions gamma.', source: 'workflow', permissions: 'ask', enabled: false, schedule: { kind: 'daily', at: '09:00' } }])
    const notice = slot('flow-ops-notice')!
    expect(notice.getAttribute('role')).toBe('status')
    expect(notice.getAttribute('data-tone')).toBe('done')
    expect(notice.textContent).toContain('flow_test_9')
    expect(notice.textContent).toContain('It is off: turn it on in Triggers.')
    expect(installed).toHaveBeenCalledTimes(1)
    expect(installed).toHaveBeenCalledWith('flow_test_9')
    // The installed list was read again, and the row follows that second answer.
    expect(f.count(A)).toBe(2)
    expect(state('starter_test_c')).toBe('installed')
    expect(f.calls.filter((c) => !c.startsWith('GET '))).toEqual([POST])
  })

  test('a second press while the install is in flight sends nothing more, and nothing is shown as installed meanwhile', async () => {
    const f = platform({ [POST]: ok(GAMMA, 201) })
    const installed = vi.fn()
    await draw(f, { onInstalled: installed })
    const release = f.hold(POST)
    await tap(go('starter_test_c'))
    const yes = slot('flow-ops-install-confirm-yes')!
    await tap(yes)
    if (yes.isConnected) await tap(yes)
    expect(go('starter_test_c').textContent).toContain('Installing')
    expect(go('starter_test_c').hasAttribute('disabled') || go('starter_test_c').getAttribute('aria-disabled') === 'true').toBe(true)
    // Its siblings wait too: another starter cannot be asked for while this one is in flight.
    await tap(go('starter_test_c'))
    await tap(go('starter_test_a'))
    expect(slot('flow-ops-install-confirm')).toBeNull()
    expect(f.count(POST)).toBe(1)
    expect(state('starter_test_c')).toBe('absent')
    expect(slot('flow-ops-notice')).toBeNull()
    expect(installed).not.toHaveBeenCalled()
    await act(async () => {
      release()
      await settle()
    })
    expect(f.count(POST)).toBe(1)
    expect(slot('flow-ops-notice')!.textContent).toContain('flow_test_9')
    expect(go('starter_test_c').textContent).not.toContain('Installing')
  })

  test('a refusal shows the platform\'s sentence and changes nothing', async () => {
    const f = platform({ [POST]: refuse(422, 'this organization keeps 100 automations, the most it may; delete one first', 'automation_limit') })
    const installed = vi.fn()
    await draw(f, { onInstalled: installed })
    await tap(go('starter_test_c'))
    await tap(slot('flow-ops-install-confirm-yes')!)
    await wait()
    const notice = slot('flow-ops-notice')!
    expect(notice.getAttribute('role')).toBe('alert')
    expect(notice.textContent).toContain('this organization keeps 100 automations, the most it may; delete one first')
    expect(installed).not.toHaveBeenCalled()
    expect(f.count(POST)).toBe(1)
    expect(f.count(A)).toBe(1)
    expect(state('starter_test_c')).toBe('absent')
    expect(state('starter_test_a')).toBe('installed')
  })

  test('the keyboard installs: Enter on Install asks, Enter on the yes sends', async () => {
    const f = platform({ [POST]: ok(GAMMA, 201) })
    await draw(f)
    go('starter_test_c').focus()
    await press('Enter')
    expect(slot('flow-ops-install-confirm')).not.toBeNull()
    expect(f.count(POST)).toBe(0)
    slot('flow-ops-install-confirm-yes')!.focus()
    await press('Enter')
    await wait()
    expect(f.count(POST)).toBe(1)
    expect(slot('flow-ops-notice')!.textContent).toContain('flow_test_9')
  })

  test('a starter that is already there says the install makes another copy', async () => {
    await draw(platform())
    expect(go('starter_test_a').textContent).toContain('Install another copy')
    await tap(go('starter_test_a'))
    expect(slot('flow-ops-install-confirm-again')!.textContent).toContain('already exists')
  })
})

describe('Install: versions', () => {
  test('lists each version with its state, whether it is valid, and which one runs', async () => {
    await draw(platform(), { flowId: 'flow_test_1' })
    const rows = [...document.querySelectorAll('[data-slot^="flow-ops-install-version-ver_"]')].map((r) => r.getAttribute('data-slot'))
    expect(rows).toEqual(['flow-ops-install-version-ver_test_2', 'flow-ops-install-version-ver_test_1'])

    const old = slot('flow-ops-install-version-ver_test_1')!
    expect(old.textContent).toContain('Test flow')
    expect(old.textContent).toContain('LOCKED')
    expect(slot('flow-ops-install-version-valid', old)!.textContent).toBe('Valid')
    expect(slot('flow-ops-install-version-valid', old)!.querySelector('svg')).not.toBeNull()
    expect(slot('flow-ops-install-version-runs', old)!.textContent).toBe('Published — runs execute this')
    expect(slot('flow-ops-install-publish-ver_test_1')).toBeNull()
    expect(old.querySelectorAll('[data-slot="flow-ops-stamp"] time').length).toBe(2)

    const latest = slot('flow-ops-install-version-ver_test_2')!
    expect(latest.textContent).toContain('DRAFT')
    expect(slot('flow-ops-install-version-valid', latest)!.textContent).toBe('Not valid')
    expect(slot('flow-ops-install-version-runs', latest)).toBeNull()
    expect(slot('flow-ops-install-publish-ver_test_2')).not.toBeNull()
    expect(slot('flow-ops-install-runs')!.textContent).toContain('ver_test_1')
  })

  test('with no published version it says plainly that runs execute the latest', async () => {
    await draw(platform({ [F]: ok(flow('')) }), { flowId: 'flow_test_1' })
    expect(slot('flow-ops-install-runs')!.textContent).toBe('No version is published. Runs execute the latest version.')
    expect(slot('flow-ops-install-version-runs', slot('flow-ops-install-version-ver_test_2')!)!.textContent).toBe('Latest — runs execute this')
    expect(slot('flow-ops-install-unpin')).toBeNull()
    expect(slot('flow-ops-install-publish-ver_test_1')).not.toBeNull()
    expect(slot('flow-ops-install-publish-ver_test_2')).not.toBeNull()
  })

  test('a moment the platform did not send is not reported, not invented', async () => {
    const bare = version('ver_test_5', 0, undefined)
    await draw(platform({ [V]: ok({ data: [bare] }), [F]: ok(flow('', bare)) }), { flowId: 'flow_test_1' })
    const row = slot('flow-ops-install-version-ver_test_5')!
    expect(row.querySelector('time')).toBeNull()
    expect(row.textContent).toContain('not reported')
  })

  test('the comparison shows the added, removed, changed and unchanged steps of two versions', async () => {
    await draw(platform(), { flowId: 'flow_test_1' })
    // Published against newest, by default.
    expect(picker('flow-ops-install-compare-before').value).toBe('ver_test_1')
    expect(picker('flow-ops-install-compare-after').value).toBe('ver_test_2')
    expect(picker('flow-ops-install-compare-before').getAttribute('aria-label')).toBe('Compare')
    expect(picker('flow-ops-install-compare-after').getAttribute('aria-label')).toBe('With')

    expect(change('trigger')).toBe('same')
    expect(change('step_1')).toBe('changed')
    expect(change('step_3')).toBe('added')
    expect(change('step_2')).toBe('removed')
    const word = (name: string) => slot('flow-ops-install-diff-change', slot(`flow-ops-install-diff-${name}`)!)!
    expect(word('trigger').textContent).toBe('Unchanged')
    expect(word('step_1').textContent).toBe('Changed')
    expect(word('step_3').textContent).toBe('Added')
    expect(word('step_2').textContent).toBe('Removed')
    for (const name of ['trigger', 'step_1', 'step_2', 'step_3']) expect(word(name).querySelector('svg')).not.toBeNull()

    // The changed step names the field and shows both values as they were sent.
    const fields = [...slot('flow-ops-install-diff-step_1')!.querySelectorAll('[data-slot="flow-ops-install-diff-field"]')]
    expect(fields.map((x) => x.getAttribute('data-field'))).toEqual(['input.to'])
    expect([...fields[0].querySelectorAll('[data-slot="flow-ops-raw"]')].map((r) => r.textContent)).toEqual(['first@test.invalid', 'second@test.invalid'])
    // Added, removed and unchanged steps carry no field list: nothing is read into them.
    for (const name of ['trigger', 'step_2', 'step_3']) expect(slot(`flow-ops-install-diff-${name}`)!.querySelector('[data-slot="flow-ops-install-diff-field"]')).toBeNull()
  })

  test('choosing other sides compares those: turned round, the added step is the removed one', async () => {
    await draw(platform(), { flowId: 'flow_test_1' })
    await choose(picker('flow-ops-install-compare-before'), 'ver_test_2')
    await choose(picker('flow-ops-install-compare-after'), 'ver_test_1')
    expect(change('step_3')).toBe('removed')
    expect(change('step_2')).toBe('added')
    expect(change('step_1')).toBe('changed')
    expect([...slot('flow-ops-install-diff-step_1')!.querySelectorAll('[data-slot="flow-ops-raw"]')].map((r) => r.textContent)).toEqual(['second@test.invalid', 'first@test.invalid'])
    await choose(picker('flow-ops-install-compare-before'), 'ver_test_1')
    for (const name of ['trigger', 'step_1', 'step_2']) expect(change(name)).toBe('same')
    expect(slot('flow-ops-install-diff-step_3')).toBeNull()
  })

  test('with one version there is nothing to compare, and it says so', async () => {
    await draw(platform({ [V]: ok({ data: [NEW] }), [F]: ok(flow('')) }), { flowId: 'flow_test_1' })
    expect(slot('flow-ops-install-compare-none')!.textContent).toContain('nothing to compare')
    expect(slot('flow-ops-install-diff')).toBeNull()
    expect(slot('flow-ops-install-compare-before')).toBeNull()
  })

  test('publish asks first; Cancel sends nothing', async () => {
    const f = platform()
    await draw(f, { flowId: 'flow_test_1' })
    await tap(slot('flow-ops-install-publish-ver_test_2')!)
    const dialog = slot('flow-ops-install-publish-confirm')!
    expect(dialog.textContent).toContain('Runs of this flow will execute this version from now on.')
    expect(dialog.textContent).toContain('ver_test_2')
    expect(dialog.textContent).toContain('not valid')
    expect(document.activeElement?.getAttribute('data-slot')).toBe('flow-ops-install-publish-confirm-cancel')
    await tap(slot('flow-ops-install-publish-confirm-cancel')!)
    expect(slot('flow-ops-install-publish-confirm')).toBeNull()
    expect(f.count(PATCH)).toBe(0)
    expect(slot('flow-ops-install-version-runs', slot('flow-ops-install-version-ver_test_1')!)).not.toBeNull()
  })

  test('publish sends one PATCH naming the version, and the mark moves only on the platform\'s answer', async () => {
    const bodies: unknown[] = []
    const f = platform({
      [PATCH]: (call: Call) => {
        bodies.push(call.body)
        return ok(patched('ver_test_2'))
      },
    })
    await draw(f, { flowId: 'flow_test_1' })
    const release = f.hold(PATCH)
    await tap(slot('flow-ops-install-publish-ver_test_2')!)
    const yes = slot('flow-ops-install-publish-confirm-yes')!
    await tap(yes)
    if (yes.isConnected) await tap(yes)
    // In flight: one request, its control says so, and nothing has moved yet.
    await tap(slot('flow-ops-install-publish-ver_test_2')!)
    await tap(slot('flow-ops-install-unpin')!)
    expect(slot('flow-ops-install-publish-confirm')).toBeNull()
    expect(f.count(PATCH)).toBe(1)
    expect(slot('flow-ops-install-publish-ver_test_2')!.textContent).toContain('Publishing')
    expect(slot('flow-ops-install-version-runs', slot('flow-ops-install-version-ver_test_1')!)).not.toBeNull()
    expect(slot('flow-ops-notice')).toBeNull()

    f.on(F, ok(flow('ver_test_2')))
    await act(async () => {
      release()
      await settle()
    })
    expect(f.count(PATCH)).toBe(1)
    expect(bodies).toEqual([{ publishedVersionId: 'ver_test_2' }])
    const notice = slot('flow-ops-notice')!
    expect(notice.getAttribute('role')).toBe('status')
    expect(notice.textContent).toContain('ver_test_2')
    // The flow and its versions were read again; the mark follows that second answer.
    expect(f.count(F)).toBe(2)
    expect(f.count(V)).toBe(2)
    expect(slot('flow-ops-install-version-runs', slot('flow-ops-install-version-ver_test_2')!)!.textContent).toBe('Published — runs execute this')
    expect(slot('flow-ops-install-version-runs', slot('flow-ops-install-version-ver_test_1')!)).toBeNull()
    expect(slot('flow-ops-install-publish-ver_test_2')).toBeNull()
  })

  test('running the latest instead clears the pin with an empty id', async () => {
    const bodies: unknown[] = []
    const f = platform({
      [PATCH]: (call: Call) => {
        bodies.push(call.body)
        return ok(patched(''))
      },
    })
    await draw(f, { flowId: 'flow_test_1' })
    await tap(button('Run the latest version instead')!)
    expect(slot('flow-ops-install-publish-confirm')!.textContent).toContain('Runs of this flow will execute the latest version from now on.')
    f.on(F, ok(flow('')))
    await tap(slot('flow-ops-install-publish-confirm-yes')!)
    await wait()
    expect(bodies).toEqual([{ publishedVersionId: '' }])
    expect(f.count(PATCH)).toBe(1)
    expect(slot('flow-ops-notice')!.textContent).toContain('runs execute the latest version')
    expect(slot('flow-ops-install-runs')!.getAttribute('data-state')).toBe('latest')
    expect(slot('flow-ops-install-unpin')).toBeNull()
  })

  test('a refused publish shows the platform\'s sentence and leaves the published mark where it was', async () => {
    const f = platform({ [PATCH]: refuse(422, 'publishedVersionId must name a version of this flow') })
    await draw(f, { flowId: 'flow_test_1' })
    await tap(slot('flow-ops-install-publish-ver_test_2')!)
    await tap(slot('flow-ops-install-publish-confirm-yes')!)
    await wait()
    const notice = slot('flow-ops-notice')!
    expect(notice.getAttribute('role')).toBe('alert')
    expect(notice.textContent).toContain('publishedVersionId must name a version of this flow')
    expect(f.count(PATCH)).toBe(1)
    expect(f.count(F)).toBe(1)
    expect(f.count(V)).toBe(1)
    expect(slot('flow-ops-install-version-runs', slot('flow-ops-install-version-ver_test_1')!)!.textContent).toBe('Published — runs execute this')
    expect(slot('flow-ops-install-publish-ver_test_2')).not.toBeNull()
  })

  test('the keyboard publishes: Enter on the control asks, Enter on the yes sends', async () => {
    const f = platform({ [PATCH]: ok(patched('ver_test_2')) })
    await draw(f, { flowId: 'flow_test_1' })
    slot('flow-ops-install-publish-ver_test_2')!.focus()
    await press('Enter')
    expect(slot('flow-ops-install-publish-confirm')).not.toBeNull()
    expect(f.count(PATCH)).toBe(0)
    slot('flow-ops-install-publish-confirm-yes')!.focus()
    await press('Enter')
    await wait()
    expect(f.count(PATCH)).toBe(1)
  })
})

describe('Install: what the platform cannot serve, and motion', () => {
  test('the template version and the canvas link are drawn as unavailable, once each, and neither is a button', async () => {
    await draw(platform(), { flowId: 'flow_test_1' })
    const template = document.querySelectorAll('[data-slot="flow-ops-unavailable-templateVersion"]')
    expect(template.length).toBe(1)
    expect(slot('flow-ops-install-starters')!.contains(template[0])).toBe(true)
    expect(template[0].getAttribute('role')).toBe('note')
    expect(template[0].textContent).toContain(GAPS.templateVersion.reason)
    expect(template[0].querySelector('button, [role="button"]')).toBeNull()

    const canvas = document.querySelectorAll('[data-slot="flow-ops-unavailable-canvasLink"]')
    expect(canvas.length).toBe(1)
    expect(slot('flow-ops-install-versions')!.contains(canvas[0])).toBe(true)
    expect(canvas[0].textContent).toContain(GAPS.canvasLink.reason)
    expect(canvas[0].querySelector('button, [role="button"]')).toBeNull()

    // No control anywhere offers what the platform cannot do.
    expect(button('Open on canvas')).toBeNull()
    expect(button('Template version')).toBeNull()
    expect(button('Update')).toBeNull()
  })

  test('every control has a name', async () => {
    await draw(platform(), { flowId: 'flow_test_1' })
    for (const control of slot('flow-ops-install')!.querySelectorAll<HTMLElement>('button, [role="button"], select')) expect((control.getAttribute('aria-label') ?? control.textContent ?? '').trim().length).toBeGreaterThan(2)
  })

  test('with reduced motion nothing on the screen turns, loading or ready', async () => {
    const restore = motion(true)
    const f = platform({ [POST]: ok(GAMMA, 201) })
    const release = f.hold(T)
    await draw(f, { flowId: 'flow_test_1' })
    expect(slot('flow-ops-loading')).not.toBeNull()
    expect(slot('flow-ops-install')!.querySelector('.animate-spin')).toBeNull()
    await act(async () => {
      release()
      await settle()
    })
    expect(slot('flow-ops-install')!.querySelector('.animate-spin')).toBeNull()
    // In flight, too.
    const held = f.hold(POST)
    await tap(go('starter_test_c'))
    await tap(slot('flow-ops-install-confirm-yes')!)
    expect(go('starter_test_c').textContent).toContain('Installing')
    expect(document.querySelector('.animate-spin')).toBeNull()
    await act(async () => {
      held()
      await settle()
    })
    restore()
  })
})
