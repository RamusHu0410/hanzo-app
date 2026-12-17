// The Runs screen, drawn with the real kit against a platform that answers from a table.
import { act, createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, press, tap, type Mounted } from '../../../vitest.real'
import { GAPS, flowClient } from '../contract'
import { Timeline } from './Timeline'
import { button, fake, motion, ok, refuse, settle, slot, type Fake, type Route } from './testkit'

let at: Mounted
afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

// ── What the platform sends, as the Go structs marshal it ───────────────────

const T0 = 1_765_000_000_000

/** A durable run (apps/auto types.go FlowRun). A time the server has not set is 0. */
const run = (id: string, status: string, more: Record<string, unknown> = {}) => ({
  id,
  flowId: 'flow_test_1',
  flowVersionId: 'ver_test_1',
  status,
  startTime: T0,
  finishTime: 0,
  created: T0,
  updated: T0,
  ...more,
})

/** Every status the server documents, and one it does not. */
const EVERY = [
  run('run_test_queued', 'QUEUED', { startTime: 0 }),
  run('run_test_running', 'RUNNING'),
  run('run_test_paused', 'PAUSED'),
  run('run_test_succeeded', 'SUCCEEDED', { finishTime: T0 + 4_200 }),
  run('run_test_failed', 'FAILED', { finishTime: T0 + 250 }),
  run('run_test_canceled', 'CANCELED', { finishTime: T0 + 90_000 }),
  run('run_test_timeout', 'TIMEOUT', { finishTime: T0 + 3_600_000 }),
  run('run_test_skipped', 'SKIPPED'),
  run('run_test_refused', 'REFUSED'),
  run('run_test_odd', 'MEMORY_LIMIT_EXCEEDED'),
]

const WORDS: Record<string, [string, string]> = {
  run_test_queued: ['queued', 'Queued'],
  run_test_running: ['running', 'Running'],
  run_test_paused: ['waiting', 'Waiting for approval'],
  run_test_succeeded: ['succeeded', 'Succeeded'],
  run_test_failed: ['failed', 'Failed'],
  run_test_canceled: ['canceled', 'Canceled'],
  run_test_timeout: ['timed_out', 'Timed out'],
  run_test_skipped: ['skipped', 'Skipped'],
  run_test_refused: ['refused', 'Refused'],
  run_test_odd: ['unknown', 'Unknown'],
}

const GRAPH = { schema: 'hanzo.flow/v1', nodes: [], edges: [] }

/** A canvas workflow, as the canvas service lists it. */
const workflow = (id: string, name: string, data: unknown) => ({ id, name, description: '', updated_at: '2026-01-05T10:00:00Z', locked: false, data })

const WORKFLOWS = { items: [workflow('wf_test_traced', 'Traced test workflow', GRAPH), workflow('wf_test_legacy', 'Legacy test workflow', { nodes: [], edges: [] })], total: 2, page: 1, size: 100, pages: 1 }

/** One canvas run (apps/flow dag.go dagRunResponse). */
const canvasRun = (id: string, status: string, steps: unknown[], more: Record<string, unknown> = {}) => ({
  run_id: id,
  workflow_id: 'wf_test_traced',
  session_id: 'session_test_1',
  status,
  engine: 'hanzo-flow-go',
  schema: 'hanzo.flow/v1',
  steps,
  outputs: [],
  totalLatencyMs: 1234,
  startedAt: '2026-01-05T10:00:00.000000001Z',
  completedAt: '2026-01-05T10:00:01.234Z',
  ...more,
})

const STEPS = [
  { id: 'node_in', kind: 'input', label: 'Read the request', status: 'completed', latencyMs: 3, output: { text: 'synthetic input' } },
  { id: 'node_branch', kind: 'condition', status: 'completed', latencyMs: 1, branch: 'true', output: true },
  { id: 'node_quiet', kind: 'http', label: 'Not taken', status: 'skipped', latencyMs: 0 },
  { id: 'node_call', kind: 'http', label: 'Call the test endpoint', status: 'failed', latencyMs: 987, error: 'upstream answered 502 for the test endpoint' },
  { id: 'node_new', kind: 'ai', label: 'A status from the future', status: 'deferred', latencyMs: 5 },
]

const canvasRuns = (runs: unknown[]) => ({ vertex_builds: {}, engine: 'hanzo-flow-go', schema: 'hanzo.flow/v1', runs })

/** A platform with runs and no canvas workflows, unless a test says otherwise. */
const platform = (routes: Record<string, Route> = {}): Fake =>
  fake({
    'GET /v1/auto/runs': ok({ data: EVERY }),
    'GET /v1/flow/workflows': ok({ items: [], total: 0, page: 1, size: 100, pages: 0 }),
    ...routes,
  })

async function draw(f: Fake, props: { flowId?: string | null; focusRunId?: string | null } = {}, theme: 'dark' | 'light' = 'dark') {
  at = await mount(theme)
  await at.draw(createElement(Timeline, { client: flowClient(f.send), flowId: 'flow_test_1', ...props }))
  await act(() => settle())
}

const row = (id: string) => slot(`flow-ops-run-${id}`)
const toggle = (id: string) => slot(`flow-ops-run-toggle-${id}`)!
const checkButton = (id: string) => slot(`flow-ops-run-check-button-${id}`)!
const shownRuns = () => [...document.querySelectorAll('[data-slot^="flow-ops-run-toggle-"]')].map((el) => el.getAttribute('data-slot')!.replace('flow-ops-run-toggle-', ''))
const screen = () => slot('flow-ops-timeline')!
const expandAll = async () => {
  for (const r of EVERY) await tap(toggle(r.id))
}

/** Whether a control refuses a press: the kit says so with `aria-disabled`, a native control with `disabled`. */
const off = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true' || (el as HTMLButtonElement).disabled === true

/** The requests made for the durable list, in order. */
const listed = (f: Fake) => f.calls.filter((c) => c === 'GET /v1/auto/runs' || c.startsWith('GET /v1/auto/runs?'))

/** A working control named Retry or Cancel, however it is drawn. */
const acting = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('button, [role="button"], a[href], input[type="button"], input[type="submit"]')].filter((el) => {
    const said = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()
    return said === name || said.startsWith(`${name} `)
  })

// ── Durable runs ────────────────────────────────────────────────────────────

describe('durable runs: reading', () => {
  test('waits while the platform reads, then shows what it sent', async () => {
    const f = platform()
    const release = f.hold('GET /v1/auto/runs')
    await draw(f)
    const loading = slot('flow-ops-loading', slot('flow-ops-durable')!)!
    expect(loading.getAttribute('role')).toBe('status')
    expect(loading.getAttribute('aria-label')).toBe('Loading runs')
    expect(row('run_test_running')).toBeNull()
    await act(async () => {
      release()
      await settle()
    })
    expect(slot('flow-ops-loading', slot('flow-ops-durable')!)).toBeNull()
    expect(shownRuns()).toEqual(EVERY.map((r) => r.id))
  })

  for (const theme of ['dark', 'light'] as const)
    test(`ready: a screen titled Runs, the rows in the order sent, both sections named for what they are (${theme})`, async () => {
      const f = platform()
      await draw(f, {}, theme)
      expect(screen().querySelector('h2')!.textContent).toBe('Runs')
      const headings = [...screen().querySelectorAll('h3')].map((h) => h.textContent)
      expect(headings).toEqual(['Durable runs', 'Canvas runs (held in memory)'])
      for (const h of headings.slice(1)) expect(h!.toLowerCase()).not.toMatch(/history|persisted/)
      expect(shownRuns()).toEqual(EVERY.map((r) => r.id))
      const first = row('run_test_queued')!
      expect(first.textContent).toContain('flow_test_1')
      expect(first.textContent).toContain('ver_test_1')
      expect(first.querySelector('bdi[dir="ltr"]')!.textContent).toBe('run_test_queued')
      expect([...f.calls].sort()).toEqual(['GET /v1/auto/runs?flowId=flow_test_1&limit=100', 'GET /v1/flow/workflows?page=1&size=100'])
    })

  test('empty: says there are no runs, and that is not a failure', async () => {
    const f = platform({ 'GET /v1/auto/runs': ok({ data: [] }) })
    await draw(f)
    expect(slot('flow-ops-empty', slot('flow-ops-durable')!)!.textContent).toContain('No runs yet')
    expect(slot('flow-ops-failed')).toBeNull()
    expect(shownRuns()).toEqual([])
  })

  test('failed: says why in the platform\'s words, and Try again reads again', async () => {
    const f = platform({ 'GET /v1/auto/runs': refuse(503, 'the run store is not ready') })
    await draw(f)
    const failed = slot('flow-ops-failed')!
    expect(failed.getAttribute('role')).toBe('alert')
    expect(failed.textContent).toContain('the run store is not ready')
    expect(shownRuns()).toEqual([])
    f.on('GET /v1/auto/runs', ok({ data: EVERY }))
    await tap(button('Try again', failed)!)
    await act(() => settle())
    expect(slot('flow-ops-failed')).toBeNull()
    expect(shownRuns()).toHaveLength(EVERY.length)
    expect(f.count('GET /v1/auto/runs')).toBe(2)
  })

  test('with no flow it asks for runs without a flowId, and the lede says whose runs these are', async () => {
    const f = platform()
    await draw(f, { flowId: null })
    expect(listed(f)).toEqual(['GET /v1/auto/runs?limit=100'])
    expect(f.calls.some((c) => c.includes('flowId'))).toBe(false)
    expect(screen().textContent).toContain('Your latest 100 runs across every flow')
  })

  test('with a flow it asks for that flow\'s runs, and the lede says so', async () => {
    const f = platform()
    await draw(f, { flowId: 'flow_test_9' })
    expect(listed(f)).toEqual(['GET /v1/auto/runs?flowId=flow_test_9&limit=100'])
    expect(screen().textContent).toContain('The latest 100 runs of this flow')
  })

  test('Refresh reads the list again, says it is refreshing, and a second press sends nothing more', async () => {
    const f = platform()
    await draw(f)
    expect(f.count('GET /v1/auto/runs')).toBe(1)
    const release = f.hold('GET /v1/auto/runs')
    await tap(button('Refresh')!)
    const busy = slot('flow-ops-runs-refresh')!
    expect(busy.textContent).toContain('Refreshing')
    expect(busy.getAttribute('aria-busy')).toBe('true')
    expect(off(busy)).toBe(true)
    // What was on screen stays there while the new answer is on its way.
    expect(shownRuns()).toHaveLength(EVERY.length)
    await tap(busy)
    expect(f.count('GET /v1/auto/runs')).toBe(2)
    f.on('GET /v1/auto/runs', ok({ data: [run('run_test_new', 'SUCCEEDED', { finishTime: T0 + 10 })] }))
    await act(async () => {
      release()
      await settle()
    })
    expect(f.count('GET /v1/auto/runs')).toBe(2)
    expect(button('Refresh')).not.toBeNull()
  })

  test('nothing is read on a timer', async () => {
    const f = platform()
    await draw(f)
    await act(() => settle(700))
    expect(f.calls).toHaveLength(2)
  })
})

describe('durable runs: what a row says', () => {
  test('every outcome is an icon and a word, and an unrecognised status is Unknown beside the server\'s own word', async () => {
    const f = platform()
    await draw(f)
    for (const r of EVERY) {
      const mark = slot('flow-ops-outcome', row(r.id)!)!
      const [outcome, label] = WORDS[r.id]
      expect(mark.getAttribute('data-outcome')).toBe(outcome)
      expect(mark.textContent).toContain(label)
      expect(mark.querySelector('svg')).not.toBeNull()
      expect(toggle(r.id).getAttribute('aria-label')).toContain(label)
    }
    const odd = slot('flow-ops-outcome', row('run_test_odd')!)!
    expect(odd.textContent).toContain('Unknown')
    expect(odd.textContent).toContain('MEMORY_LIMIT_EXCEEDED')
    expect(toggle('run_test_odd').getAttribute('aria-label')).toBe('Run run_test_odd: Unknown (MEMORY_LIMIT_EXCEEDED)')
    // An unknown status is never guessed into success or failure.
    expect(odd.textContent).not.toMatch(/Succeeded|Failed/)
  })

  test('a time the platform did not send says so, and a duration is shown only when both times exist', async () => {
    const f = platform()
    await draw(f)
    const stamps = (id: string) => [...row(id)!.querySelectorAll('[data-slot="flow-ops-stamp"]')].map((s) => s.textContent)
    expect(stamps('run_test_queued')).toEqual(['Started not reported', 'Finished not reported'])
    expect(stamps('run_test_running')[0]).not.toContain('not reported')
    expect(stamps('run_test_running')[1]).toBe('Finished not reported')
    expect(row('run_test_queued')!.textContent).not.toContain('Duration')
    expect(row('run_test_running')!.textContent).not.toContain('Duration')
    expect(row('run_test_failed')!.textContent).toContain('Duration250 ms')
    expect(row('run_test_succeeded')!.textContent).toContain('Duration4.2 s')
    expect(row('run_test_canceled')!.textContent).toContain('Duration1 min 30 s')
    expect(row('run_test_timeout')!.textContent).toContain('Duration1 h 0 min')
    expect(row('run_test_succeeded')!.querySelector('time')!.getAttribute('datetime')).toBe(new Date(T0).toISOString())
  })

  test('a run whose finish is before its start shows no invented duration', async () => {
    const f = platform({ 'GET /v1/auto/runs': ok({ data: [run('run_test_backwards', 'FAILED', { finishTime: T0 - 5 })] }) })
    await draw(f)
    expect(row('run_test_backwards')!.textContent).not.toContain('Duration')
  })
})

describe('durable runs: the filter', () => {
  test('searches only the page already read, says so, and names the missing server filter', async () => {
    const f = platform()
    await draw(f)
    const group = slot('flow-ops-runs-filter')!
    expect(group.getAttribute('role')).toBe('group')
    expect(group.textContent).toContain('in the latest 100 runs')
    expect(group.getAttribute('aria-label')).toContain('in the latest 100 runs')
    const note = slot('flow-ops-unavailable-runFilter')!
    expect(note.getAttribute('role')).toBe('note')
    expect(note.textContent).toContain(GAPS.runFilter.reason)
    expect(note.querySelector('button, [role="button"]')).toBeNull()
    expect(button('All', group)!.getAttribute('aria-pressed')).toBe('true')

    await tap(button('Needs attention', group)!)
    expect(shownRuns()).toEqual(['run_test_failed', 'run_test_timeout', 'run_test_refused', 'run_test_odd'])
    expect(button('Needs attention', group)!.getAttribute('aria-pressed')).toBe('true')
    expect(button('All', group)!.getAttribute('aria-pressed')).toBe('false')
    expect(slot('flow-ops-runs-count')!.textContent).toBe('4 of 10 runs shown')

    await tap(button('Waiting', group)!)
    expect(shownRuns()).toEqual(['run_test_paused'])

    await tap(button('Running', group)!)
    expect(shownRuns()).toEqual(['run_test_running'])

    await tap(button('All', group)!)
    expect(shownRuns()).toEqual(EVERY.map((r) => r.id))
    // The filter is the reader's own; it asks the platform nothing.
    expect(f.count('GET /v1/auto/runs')).toBe(1)
  })

  test('a filter that matches nothing says so, and says how far it looked', async () => {
    const f = platform({ 'GET /v1/auto/runs': ok({ data: [run('run_test_done', 'SUCCEEDED', { finishTime: T0 + 5 })] }) })
    await draw(f)
    await tap(button('Needs attention')!)
    expect(shownRuns()).toEqual([])
    const empty = slot('flow-ops-empty', slot('flow-ops-durable')!)!
    expect(empty.textContent).toContain('No runs match this filter')
    expect(empty.textContent).toContain('Only the latest 100 runs were searched.')
  })

  test('the keyboard chooses a filter', async () => {
    const f = platform()
    await draw(f)
    button('Waiting')!.focus()
    await press('Enter')
    expect(shownRuns()).toEqual(['run_test_paused'])
  })
})

describe('durable runs: an opened run', () => {
  test('a row opens and closes from its own button, by pointer and by keyboard', async () => {
    const f = platform()
    await draw(f)
    const t = toggle('run_test_failed')
    expect(t.tagName).toBe('BUTTON')
    expect(t.getAttribute('aria-expanded')).toBe('false')
    expect(slot('flow-ops-run-body-run_test_failed')).toBeNull()
    await tap(t)
    expect(toggle('run_test_failed').getAttribute('aria-expanded')).toBe('true')
    expect(toggle('run_test_failed').getAttribute('aria-controls')).toBe('flow-ops-run-body-run_test_failed')
    expect(slot('flow-ops-run-body-run_test_failed')).not.toBeNull()
    toggle('run_test_failed').focus()
    await press('Enter')
    expect(toggle('run_test_failed').getAttribute('aria-expanded')).toBe('false')
    expect(slot('flow-ops-run-body-run_test_failed')).toBeNull()
    // Opening a row reads nothing.
    expect(f.calls).toHaveLength(2)
  })

  test('says a durable run has no step timeline and no cost, and draws no steps', async () => {
    const f = platform()
    await draw(f)
    await tap(toggle('run_test_succeeded'))
    const body = slot('flow-ops-run-body-run_test_succeeded')!
    expect(slot('flow-ops-unavailable-durableSteps', body)!.textContent).toContain(GAPS.durableSteps.reason)
    expect(slot('flow-ops-unavailable-runCost', body)!.textContent).toContain(GAPS.runCost.reason)
    expect(body.querySelector('ol, [data-slot="flow-ops-canvas-step"]')).toBeNull()
    expect(slot('flow-ops-unavailable-retry', body)).toBeNull()
    expect(slot('flow-ops-unavailable-cancel', body)).toBeNull()
  })

  test('retry and cancel are drawn as unavailable for the runs they would apply to, and nothing anywhere is a working Retry or Cancel', async () => {
    const f = platform()
    await draw(f)
    await expandAll()
    const has = (id: string, gap: string) => slot(`flow-ops-unavailable-${gap}`, slot(`flow-ops-run-body-${id}`)!) !== null
    const retry = EVERY.filter((r) => has(r.id, 'retry')).map((r) => r.id)
    const cancel = EVERY.filter((r) => has(r.id, 'cancel')).map((r) => r.id)
    expect(retry).toEqual(['run_test_failed', 'run_test_timeout', 'run_test_refused', 'run_test_odd'])
    expect(cancel).toEqual(['run_test_queued', 'run_test_running', 'run_test_paused'])
    for (const note of document.querySelectorAll('[data-slot="flow-ops-unavailable-retry"], [data-slot="flow-ops-unavailable-cancel"]')) {
      expect(note.getAttribute('role')).toBe('note')
      expect(note.textContent).toContain('Unavailable')
      expect(note.textContent).toContain('hanzo-inc/cloud#1108')
      expect(note.querySelector('button, [role="button"], a')).toBeNull()
    }
    expect(button('Retry')).toBeNull()
    expect(button('Cancel')).toBeNull()
    expect(acting('Retry')).toEqual([])
    expect(acting('Cancel')).toEqual([])
    // The only control inside an opened run is the status check.
    for (const r of EVERY) {
      const inside = [...slot(`flow-ops-run-body-${r.id}`)!.querySelectorAll('button, [role="button"]')]
      expect(inside.map((b) => b.getAttribute('data-slot'))).toEqual([`flow-ops-run-check-button-${r.id}`])
    }
  })

  test('a timed-out or unknown run warns that steps may have partly run; no other run does', async () => {
    const f = platform()
    await draw(f)
    await expandAll()
    const warned = EVERY.filter((r) => slot(`flow-ops-run-partial-${r.id}`) !== null).map((r) => r.id)
    expect(warned).toEqual(['run_test_timeout', 'run_test_odd'])
    for (const id of warned) {
      const note = slot(`flow-ops-run-partial-${id}`)!
      expect(note.getAttribute('role')).toBe('note')
      expect(note.textContent).toContain('their effects are not known')
      expect(note.textContent).toContain('Starting the flow again could repeat them.')
      expect(note.querySelector('svg')).not.toBeNull()
    }
  })

  test('a waiting run points at the Inbox and offers no decision here', async () => {
    const f = platform()
    await draw(f)
    await tap(toggle('run_test_paused'))
    const body = slot('flow-ops-run-body-run_test_paused')!
    expect(slot('flow-ops-run-waiting-run_test_paused')!.textContent).toBe('This run waits on an approval. It is decided in the Inbox, not here.')
    expect(button('Approve', body)).toBeNull()
    expect(button('Deny', body)).toBeNull()
    expect(f.calls.some((c) => c.includes('/resume'))).toBe(false)
  })

  test('the check is named for what the server does: the engine is asked only about a run still in flight', async () => {
    const f = platform()
    await draw(f)
    await expandAll()
    const label = (id: string) => checkButton(id).textContent
    for (const id of ['run_test_queued', 'run_test_running', 'run_test_odd']) expect(label(id)).toBe('Check with the engine')
    for (const id of ['run_test_paused', 'run_test_succeeded', 'run_test_failed', 'run_test_canceled', 'run_test_timeout', 'run_test_skipped', 'run_test_refused']) expect(label(id)).toBe('Read status again')
    expect(slot('flow-ops-run-check-run_test_running')!.textContent).toContain('asks the durable engine')
    expect(slot('flow-ops-run-check-run_test_timeout')!.textContent).toContain('the engine is not asked again')
    expect(slot('flow-ops-run-check-run_test_paused')!.textContent).toContain('the engine is not asked')
  })

  test('a run named by focusRunId starts open and takes focus', async () => {
    const f = platform()
    await draw(f, { focusRunId: 'run_test_timeout' })
    expect(toggle('run_test_timeout').getAttribute('aria-expanded')).toBe('true')
    expect(slot('flow-ops-run-body-run_test_timeout')).not.toBeNull()
    expect(document.activeElement).toBe(toggle('run_test_timeout'))
    expect(toggle('run_test_failed').getAttribute('aria-expanded')).toBe('false')
    expect(slot('flow-ops-run-missing')).toBeNull()
    // It can be closed again, and stays closed.
    await tap(toggle('run_test_timeout'))
    expect(toggle('run_test_timeout').getAttribute('aria-expanded')).toBe('false')
  })

  test('the focused run is brought into view without smooth scrolling', async () => {
    const seen: unknown[] = []
    const was = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = function (how?: unknown) {
      seen.push(how)
    }
    try {
      const f = platform()
      await draw(f, { focusRunId: 'run_test_refused' })
      expect(seen).toEqual([{ block: 'nearest', behavior: 'instant' }])
    } finally {
      HTMLElement.prototype.scrollIntoView = was
    }
  })

  test('a focusRunId that is not in the page says so and opens nothing', async () => {
    const f = platform()
    await draw(f, { focusRunId: 'run_test_elsewhere' })
    expect(slot('flow-ops-run-missing')!.textContent).toContain('run_test_elsewhere')
    expect(slot('flow-ops-run-missing')!.textContent).toContain('not in the latest 100 runs')
    expect(document.querySelector('[aria-expanded="true"]')).toBeNull()
    expect(f.calls).toHaveLength(2)
  })
})

describe('durable runs: checking a run with the platform', () => {
  test('asks for that one run, replaces the row with the answer, and says what changed', async () => {
    const f = platform({ 'GET /v1/auto/runs/run_test_running': ok(run('run_test_running', 'SUCCEEDED', { finishTime: T0 + 8_000, updated: T0 + 8_000 })) })
    await draw(f)
    await tap(toggle('run_test_running'))
    await tap(checkButton('run_test_running'))
    await act(() => settle())
    expect(f.calls.filter((c) => c.startsWith('GET /v1/auto/runs/'))).toEqual(['GET /v1/auto/runs/run_test_running'])
    const notice = slot('flow-ops-notice', row('run_test_running')!)!
    expect(notice.getAttribute('role')).toBe('status')
    expect(notice.getAttribute('data-tone')).toBe('done')
    expect(notice.textContent).toBe('Status changed from Running to Succeeded')
    const mark = slot('flow-ops-outcome', row('run_test_running')!)!
    expect(mark.getAttribute('data-outcome')).toBe('succeeded')
    expect(row('run_test_running')!.textContent).toContain('Duration8 s')
    // The run has ended, so nothing about it is offered as cancellable any more.
    expect(slot('flow-ops-unavailable-cancel', row('run_test_running')!)).toBeNull()
    expect(checkButton('run_test_running').textContent).toBe('Read status again')
    // The list itself was not read again.
    expect(f.count('GET /v1/auto/runs')).toBe(1)
  })

  test('an answer that matches is a confirmation, not a change', async () => {
    const f = platform({ 'GET /v1/auto/runs/run_test_running': ok(run('run_test_running', 'RUNNING')) })
    await draw(f)
    await tap(toggle('run_test_running'))
    await tap(checkButton('run_test_running'))
    await act(() => settle())
    expect(slot('flow-ops-notice', row('run_test_running')!)!.textContent).toBe('Status confirmed: Running')
    expect(slot('flow-ops-outcome', row('run_test_running')!)!.getAttribute('data-outcome')).toBe('running')
  })

  test('a change to or from a status this app does not know keeps the server\'s word', async () => {
    const f = platform({ 'GET /v1/auto/runs/run_test_odd': ok(run('run_test_odd', 'FAILED', { finishTime: T0 + 1 })) })
    await draw(f)
    await tap(toggle('run_test_odd'))
    await tap(checkButton('run_test_odd'))
    await act(() => settle())
    expect(slot('flow-ops-notice', row('run_test_odd')!)!.textContent).toBe('Status changed from Unknown (MEMORY_LIMIT_EXCEEDED) to Failed')
  })

  test('a double press sends one request, shows it in flight, and every other check waits', async () => {
    const f = platform({ 'GET /v1/auto/runs/run_test_running': ok(run('run_test_running', 'RUNNING')) })
    await draw(f)
    await tap(toggle('run_test_running'))
    await tap(toggle('run_test_queued'))
    const release = f.hold('GET /v1/auto/runs/run_test_running')
    await tap(checkButton('run_test_running'))
    expect(checkButton('run_test_running').textContent).toBe('Checking')
    expect(checkButton('run_test_running').getAttribute('aria-busy')).toBe('true')
    expect(off(checkButton('run_test_queued'))).toBe(true)
    // Nothing is claimed before the server answers.
    expect(slot('flow-ops-notice')).toBeNull()
    await tap(checkButton('run_test_running'))
    await tap(checkButton('run_test_queued'))
    expect(f.count('GET /v1/auto/runs/run_test_running')).toBe(1)
    expect(f.count('GET /v1/auto/runs/run_test_queued')).toBe(0)
    await act(async () => {
      release()
      await settle()
    })
    expect(f.count('GET /v1/auto/runs/run_test_running')).toBe(1)
    expect(checkButton('run_test_running').textContent).toBe('Check with the engine')
    expect(off(checkButton('run_test_queued'))).toBe(false)
    // One press, one request: a second press after the answer is a second request.
    await tap(checkButton('run_test_running'))
    await act(() => settle())
    expect(f.count('GET /v1/auto/runs/run_test_running')).toBe(2)
  })

  test('a refusal shows the server\'s sentence and changes nothing on screen', async () => {
    const f = platform({ 'GET /v1/auto/runs/run_test_running': refuse(403, 'only a member of this organization may read this run') })
    await draw(f)
    await tap(toggle('run_test_running'))
    const before = slot('flow-ops-outcome', row('run_test_running')!)!.textContent
    await tap(checkButton('run_test_running'))
    await act(() => settle())
    const notice = slot('flow-ops-notice', row('run_test_running')!)!
    expect(notice.getAttribute('role')).toBe('alert')
    expect(notice.textContent).toBe('only a member of this organization may read this run')
    expect(slot('flow-ops-outcome', row('run_test_running')!)!.textContent).toBe(before)
    expect(slot('flow-ops-outcome', row('run_test_running')!)!.getAttribute('data-outcome')).toBe('running')
    expect(shownRuns()).toEqual(EVERY.map((r) => r.id))
    expect(document.body.textContent).not.toMatch(/Status confirmed|Status changed/)
  })

  test('no answer at all is a failure, and an answer about another run is not accepted', async () => {
    const f = platform({ 'GET /v1/auto/runs/run_test_running': { status: 0, body: null }, 'GET /v1/auto/runs/run_test_queued': ok(run('run_test_other', 'SUCCEEDED')) })
    await draw(f)
    await tap(toggle('run_test_running'))
    await tap(checkButton('run_test_running'))
    await act(() => settle())
    expect(slot('flow-ops-notice', row('run_test_running')!)!.textContent).toContain('did not answer')
    await tap(toggle('run_test_queued'))
    await tap(checkButton('run_test_queued'))
    await act(() => settle())
    const notice = slot('flow-ops-notice', row('run_test_queued')!)!
    expect(notice.getAttribute('role')).toBe('alert')
    expect(notice.textContent).toContain('cannot read')
    expect(slot('flow-ops-outcome', row('run_test_queued')!)!.getAttribute('data-outcome')).toBe('queued')
    expect(row('run_test_other')).toBeNull()
  })

  test('the keyboard checks a run: Enter on the focused button sends the request', async () => {
    const f = platform({ 'GET /v1/auto/runs/run_test_timeout': ok(run('run_test_timeout', 'TIMEOUT', { finishTime: T0 + 3_600_000 })) })
    await draw(f)
    toggle('run_test_timeout').focus()
    await press('Enter')
    checkButton('run_test_timeout').focus()
    await press('Enter')
    await act(() => settle())
    expect(f.count('GET /v1/auto/runs/run_test_timeout')).toBe(1)
    expect(slot('flow-ops-notice', row('run_test_timeout')!)!.textContent).toBe('Status confirmed: Timed out')
  })

  test('a run just checked stays in view under a filter it no longer matches, until the filter is chosen again', async () => {
    const f = platform({ 'GET /v1/auto/runs/run_test_running': ok(run('run_test_running', 'FAILED', { finishTime: T0 + 30 })) })
    await draw(f)
    await tap(button('Running')!)
    await tap(toggle('run_test_running'))
    await tap(checkButton('run_test_running'))
    await act(() => settle())
    expect(shownRuns()).toEqual(['run_test_running'])
    expect(slot('flow-ops-notice')!.textContent).toBe('Status changed from Running to Failed')
    await tap(button('Running')!)
    expect(shownRuns()).toEqual([])
    await tap(button('Needs attention')!)
    expect(shownRuns()).toContain('run_test_running')
    expect(slot('flow-ops-notice')).toBeNull()
  })

  test('a fresh read of the list supersedes what a check said', async () => {
    const f = platform({ 'GET /v1/auto/runs/run_test_running': ok(run('run_test_running', 'SUCCEEDED', { finishTime: T0 + 30 })) })
    await draw(f)
    await tap(toggle('run_test_running'))
    await tap(checkButton('run_test_running'))
    await act(() => settle())
    expect(slot('flow-ops-notice')).not.toBeNull()
    f.on('GET /v1/auto/runs', ok({ data: [run('run_test_running', 'CANCELED', { finishTime: T0 + 40 })] }))
    await tap(button('Refresh')!)
    await act(() => settle())
    expect(slot('flow-ops-notice')).toBeNull()
    expect(slot('flow-ops-outcome', row('run_test_running')!)!.getAttribute('data-outcome')).toBe('canceled')
  })
})

describe('durable runs: motion', () => {
  test('with reduced motion nothing on the screen spins, loading or ready', async () => {
    const restore = motion(true)
    const f = platform()
    const release = f.hold('GET /v1/auto/runs')
    await draw(f)
    expect(slot('flow-ops-loading')).not.toBeNull()
    expect(screen().querySelector('.animate-spin')).toBeNull()
    await act(async () => {
      release()
      await settle()
    })
    await expandAll()
    expect(slot('flow-ops-outcome', row('run_test_running')!)!.getAttribute('data-outcome')).toBe('running')
    expect(screen().querySelector('.animate-spin')).toBeNull()
    restore()
  })

  test('a check in flight shows a word, not a spinner of its own', async () => {
    const restore = motion(true)
    const f = platform({ 'GET /v1/auto/runs': ok({ data: [run('run_test_queued', 'QUEUED')] }), 'GET /v1/auto/runs/run_test_queued': ok(run('run_test_queued', 'QUEUED')) })
    await draw(f)
    await tap(toggle('run_test_queued'))
    const release = f.hold('GET /v1/auto/runs/run_test_queued')
    await tap(checkButton('run_test_queued'))
    expect(checkButton('run_test_queued').textContent).toBe('Checking')
    expect(screen().querySelector('.animate-spin')).toBeNull()
    await act(async () => {
      release()
      await settle()
    })
    restore()
  })
})

// ── Canvas runs ─────────────────────────────────────────────────────────────

const picker = () => slot('flow-ops-canvas-workflow') as HTMLSelectElement
const canvas = () => slot('flow-ops-canvas')!

async function pick(id: string) {
  await act(async () => {
    picker().value = id
    picker().dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
  })
}

const withCanvas = (runs: unknown[], more: Record<string, Route> = {}) => platform({ 'GET /v1/flow/workflows': ok(WORKFLOWS), 'GET /v1/flow/runs': ok(canvasRuns(runs)), ...more })

describe('canvas runs: choosing a workflow', () => {
  test('says these traces are held in memory, before anything is chosen', async () => {
    const f = platform()
    await draw(f)
    const note = slot('flow-ops-unavailable-canvasHistory', canvas())!
    expect(note.getAttribute('role')).toBe('note')
    expect(note.textContent).toContain(GAPS.canvasHistory.reason)
    expect(note.querySelector('button, [role="button"]')).toBeNull()
  })

  test('with no workflows it says so and asks for no runs', async () => {
    const f = platform()
    await draw(f)
    expect(slot('flow-ops-empty', canvas())!.textContent).toContain('No canvas workflows')
    expect(picker()).toBeNull()
    expect(f.count('GET /v1/flow/runs')).toBe(0)
  })

  test('waits for the workflows, then offers them', async () => {
    const f = withCanvas([])
    const release = f.hold('GET /v1/flow/workflows')
    await draw(f)
    expect(slot('flow-ops-loading', canvas())!.getAttribute('aria-label')).toBe('Loading canvas workflows')
    await act(async () => {
      release()
      await settle()
    })
    expect(slot('flow-ops-loading', canvas())).toBeNull()
    expect(picker().tagName).toBe('SELECT')
    expect(document.querySelector('label[for="flow-ops-canvas-workflow"]')!.textContent).toBe('Canvas workflow')
  })

  test('a failed read of the workflows says why, and Try again reads again', async () => {
    const f = platform({ 'GET /v1/flow/workflows': refuse(502, 'the canvas service is not reachable') })
    await draw(f)
    const failed = slot('flow-ops-failed', canvas())!
    expect(failed.textContent).toContain('the canvas service is not reachable')
    // The durable runs above are unaffected.
    expect(shownRuns()).toHaveLength(EVERY.length)
    f.on('GET /v1/flow/workflows', ok(WORKFLOWS))
    await tap(button('Try again', failed)!)
    await act(() => settle())
    expect(picker()).not.toBeNull()
    expect(f.count('GET /v1/flow/workflows')).toBe(2)
  })

  test('a workflow with no step trace is listed, marked, and cannot be chosen', async () => {
    const f = withCanvas([])
    await draw(f)
    const options = [...picker().querySelectorAll('option')]
    const traced = options.find((o) => o.value === 'wf_test_traced')!
    const legacy = options.find((o) => o.value === 'wf_test_legacy')!
    expect(traced.disabled).toBe(false)
    expect(traced.textContent).toBe('Traced test workflow')
    expect(legacy.disabled).toBe(true)
    expect(legacy.textContent).toBe('Legacy test workflow (no step trace: not a hanzo.flow/v1 graph)')
    expect(slot('flow-ops-canvas-untraced')!.textContent).toContain('1 listed with no step trace cannot be chosen')
    // Nothing is read until a workflow is chosen.
    expect(f.count('GET /v1/flow/runs')).toBe(0)
    // Even a select forced onto it reads nothing and draws nothing.
    await pick('wf_test_legacy')
    expect(f.count('GET /v1/flow/runs')).toBe(0)
    expect(slot('flow-ops-canvas-runs')).toBeNull()
    expect(picker().value).not.toBe('wf_test_legacy')
  })

  test('choosing a traced workflow reads its runs once, by its id', async () => {
    const f = withCanvas([])
    await draw(f)
    await pick('wf_test_traced')
    expect(f.calls.filter((c) => c.startsWith('GET /v1/flow/runs'))).toEqual(['GET /v1/flow/runs?workflow=wf_test_traced'])
    expect(picker().value).toBe('wf_test_traced')
  })

  test('a workflow with no runs in memory says so', async () => {
    const f = withCanvas([])
    await draw(f)
    await pick('wf_test_traced')
    const empty = slot('flow-ops-empty', slot('flow-ops-canvas-runs')!)!
    expect(empty.textContent).toContain('No canvas runs in memory')
    expect(document.querySelector('[data-slot="flow-ops-canvas-step"]')).toBeNull()
  })

  test('a failed read of the runs says why, and Try again reads again', async () => {
    const f = withCanvas([], { 'GET /v1/flow/runs': refuse(404, 'workflow not found') })
    await draw(f)
    await pick('wf_test_traced')
    const failed = slot('flow-ops-failed', canvas())!
    expect(failed.textContent).toContain('workflow not found')
    f.on('GET /v1/flow/runs', ok(canvasRuns([canvasRun('crun_test_1', 'completed', [])])))
    await tap(button('Try again', failed)!)
    await act(() => settle())
    expect(slot('flow-ops-canvas-run-crun_test_1')).not.toBeNull()
    expect(f.count('GET /v1/flow/runs')).toBe(2)
  })

  test('the canvas runs are read again only when asked, one request a press', async () => {
    const f = withCanvas([canvasRun('crun_test_1', 'completed', [])])
    await draw(f)
    await pick('wf_test_traced')
    const release = f.hold('GET /v1/flow/runs')
    await tap(button('Read canvas runs again')!)
    const busy = slot('flow-ops-canvas-refresh')!
    expect(busy.textContent).toContain('Reading canvas runs')
    await tap(busy)
    expect(f.count('GET /v1/flow/runs')).toBe(2)
    await act(async () => {
      release()
      await settle()
    })
    expect(f.count('GET /v1/flow/runs')).toBe(2)
    expect(button('Read canvas runs again')).not.toBeNull()
  })
})

describe('canvas runs: the step timeline', () => {
  const RUNS = [
    canvasRun('crun_test_failed', 'failed', STEPS, { summary: 'synthetic summary of a failed run' }),
    canvasRun('crun_test_ok', 'completed', [STEPS[0]], { totalLatencyMs: 0 }),
    canvasRun('crun_test_odd', 'suspended', []),
  ]
  const crow = (id: string) => slot(`flow-ops-canvas-run-${id}`)!
  const ctoggle = (id: string) => slot(`flow-ops-canvas-run-toggle-${id}`)!

  for (const theme of ['dark', 'light'] as const)
    test(`draws each run as the server sent it, newest first as sent (${theme})`, async () => {
      const f = withCanvas(RUNS)
      await draw(f, {}, theme)
      await pick('wf_test_traced')
      const ids = [...document.querySelectorAll('[data-slot^="flow-ops-canvas-run-toggle-"]')].map((el) => el.getAttribute('data-slot')!.replace('flow-ops-canvas-run-toggle-', ''))
      expect(ids).toEqual(['crun_test_failed', 'crun_test_ok', 'crun_test_odd'])

      const failed = crow('crun_test_failed')
      expect(slot('flow-ops-outcome', failed)!.getAttribute('data-outcome')).toBe('failed')
      expect(failed.textContent).toContain('Total latency1234 ms')
      expect(failed.textContent).toContain('synthetic summary of a failed run')
      expect(failed.querySelector('time')!.getAttribute('datetime')).toBe('2026-01-05T10:00:00.000Z')

      const done = crow('crun_test_ok')
      expect(slot('flow-ops-outcome', done)!.getAttribute('data-outcome')).toBe('succeeded')
      expect(done.textContent).toContain('Total latency0 ms')
      expect(done.textContent).toContain('Summarynot reported')

      const odd = crow('crun_test_odd')
      expect(slot('flow-ops-outcome', odd)!.getAttribute('data-outcome')).toBe('unknown')
      expect(slot('flow-ops-outcome', odd)!.textContent).toContain('suspended')
    })

  test('steps are an ordered list in the server\'s order, each with its status as a word and an icon, and its error', async () => {
    const f = withCanvas(RUNS)
    await draw(f)
    await pick('wf_test_traced')
    // The newest run starts open.
    expect(ctoggle('crun_test_failed').getAttribute('aria-expanded')).toBe('true')
    expect(ctoggle('crun_test_ok').getAttribute('aria-expanded')).toBe('false')
    const list = crow('crun_test_failed').querySelector('ol')!
    expect(list.getAttribute('role')).toBe('list')
    const steps = [...list.children] as HTMLElement[]
    expect(steps.map((s) => s.tagName)).toEqual(['LI', 'LI', 'LI', 'LI', 'LI'])
    expect(steps.map((s) => s.getAttribute('data-status'))).toEqual(['completed', 'completed', 'skipped', 'failed', 'deferred'])
    // Index, then the label, falling back to the id where the server sent no label.
    expect(steps[0].textContent).toContain('1.Read the request')
    expect(steps[1].textContent).toContain('2.node_branch')
    expect(steps[3].textContent).toContain('4.Call the test endpoint')
    const status = (i: number) => slot('flow-ops-canvas-step-status', steps[i])!
    expect(status(0).textContent).toBe('Completed')
    expect(status(2).textContent).toBe('Skipped')
    expect(status(3).textContent).toBe('Failed')
    expect(status(4).textContent).toBe('Unknowndeferred')
    for (let i = 0; i < steps.length; i++) expect(status(i).querySelector('svg')).not.toBeNull()
    // Kind, latency as sent, and the branch only where one was taken.
    expect(steps[0].textContent).toContain('Kindinput')
    expect(steps[0].textContent).toContain('Latency3 ms')
    expect(steps[2].textContent).toContain('Latency0 ms')
    expect(steps[3].textContent).toContain('Latency987 ms')
    expect(steps[1].textContent).toContain('Branchtrue')
    expect(steps[0].textContent).not.toContain('Branch')
    // The error, in the server's words, on the step that failed and nowhere else.
    expect(slot('flow-ops-canvas-step-error', steps[3])!.textContent).toContain('upstream answered 502 for the test endpoint')
    expect(steps.filter((s) => slot('flow-ops-canvas-step-error', s) !== null)).toHaveLength(1)
    // A step with no output says so rather than offering an empty disclosure.
    expect(steps[2].textContent).toContain('Outputnot reported')
    expect(slot('flow-ops-canvas-step-output-toggle', steps[2])).toBeNull()
  })

  test('a step\'s output is behind a disclosure and is shown verbatim', async () => {
    const f = withCanvas(RUNS)
    await draw(f)
    await pick('wf_test_traced')
    const steps = [...crow('crun_test_failed').querySelectorAll<HTMLElement>('[data-slot="flow-ops-canvas-step"]')]
    const open = slot('flow-ops-canvas-step-output-toggle', steps[0])!
    expect(open.getAttribute('aria-expanded')).toBe('false')
    expect(open.getAttribute('aria-label')).toBe('Output of step 1')
    expect(slot('flow-ops-raw', steps[0])).toBeNull()
    open.focus()
    await press('Enter')
    expect(slot('flow-ops-canvas-step-output-toggle', steps[0])!.getAttribute('aria-expanded')).toBe('true')
    expect(slot('flow-ops-raw', steps[0])!.textContent).toBe(JSON.stringify({ text: 'synthetic input' }, null, 2))
    // A bare value is still a value: `true` is shown as the server sent it.
    await tap(slot('flow-ops-canvas-step-output-toggle', steps[1])!)
    expect(slot('flow-ops-raw', steps[1])!.textContent).toBe('true')
    await tap(slot('flow-ops-canvas-step-output-toggle', steps[0])!)
    expect(slot('flow-ops-raw', steps[0])).toBeNull()
  })

  test('a run with no steps says the server recorded none', async () => {
    const f = withCanvas(RUNS)
    await draw(f)
    await pick('wf_test_traced')
    await tap(ctoggle('crun_test_odd'))
    const body = slot('flow-ops-canvas-steps-crun_test_odd')!
    expect(body.textContent).toBe('The server recorded no steps for this run.')
    expect(body.querySelector('ol')).toBeNull()
  })

  test('a failed canvas run says retry is unavailable, and no canvas run offers Retry or Cancel', async () => {
    const f = withCanvas(RUNS)
    await draw(f)
    await pick('wf_test_traced')
    await tap(ctoggle('crun_test_ok'))
    await tap(ctoggle('crun_test_odd'))
    expect(slot('flow-ops-unavailable-retry', crow('crun_test_failed'))!.textContent).toContain(GAPS.retry.reason)
    expect(slot('flow-ops-unavailable-retry', crow('crun_test_ok'))).toBeNull()
    expect(slot('flow-ops-unavailable-retry', crow('crun_test_odd'))).toBeNull()
    expect(button('Retry')).toBeNull()
    expect(button('Cancel')).toBeNull()
    expect(acting('Retry')).toEqual([])
    expect(acting('Cancel')).toEqual([])
    // Reading traces starts nothing.
    expect(f.calls.every((c) => c.startsWith('GET '))).toBe(true)
  })

  test('with reduced motion the canvas section holds still too', async () => {
    const restore = motion(true)
    const f = withCanvas(RUNS)
    await draw(f)
    await pick('wf_test_traced')
    expect(document.querySelectorAll('[data-slot="flow-ops-canvas-step"]').length).toBe(5)
    expect(screen().querySelector('.animate-spin')).toBeNull()
    restore()
  })
})

describe('the whole screen', () => {
  test('every gap this screen owns is drawn as a note, never as a button, and the screen only ever reads', async () => {
    const f = withCanvas([canvasRun('crun_test_failed', 'failed', STEPS)], {
      'GET /v1/auto/runs/run_test_running': ok(run('run_test_running', 'RUNNING')),
    })
    await draw(f)
    await expandAll()
    await pick('wf_test_traced')
    await tap(checkButton('run_test_running'))
    await act(() => settle())
    for (const gap of ['runFilter', 'durableSteps', 'retry', 'cancel', 'runCost', 'canvasHistory'] as const) {
      const notes = [...document.querySelectorAll(`[data-slot="flow-ops-unavailable-${gap}"]`)]
      expect(notes.length).toBeGreaterThan(0)
      for (const note of notes) {
        expect(note.getAttribute('role')).toBe('note')
        expect(note.textContent).toContain(GAPS[gap].reason)
        expect(note.querySelector('button, [role="button"], a, input')).toBeNull()
      }
    }
    expect(button('Retry')).toBeNull()
    expect(button('Cancel')).toBeNull()
    expect(acting('Retry')).toEqual([])
    expect(acting('Cancel')).toEqual([])
    // Every control has a name.
    for (const control of screen().querySelectorAll<HTMLElement>('button, [role="button"], select')) {
      const named = control.tagName === 'SELECT' ? document.querySelector(`label[for="${control.id}"]`)?.textContent : (control.getAttribute('aria-label') ?? control.textContent)
      expect((named ?? '').trim().length).toBeGreaterThan(0)
    }
    // Nothing but reads, and nothing the test did not expect.
    expect(f.calls.every((c) => c.startsWith('GET '))).toBe(true)
    expect([...new Set(f.calls.map((c) => c.split('?')[0]))].sort()).toEqual(['GET /v1/auto/runs', 'GET /v1/auto/runs/run_test_running', 'GET /v1/flow/runs', 'GET /v1/flow/workflows'])
  })
})
