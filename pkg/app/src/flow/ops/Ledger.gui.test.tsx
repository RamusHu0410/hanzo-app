// The Ledger screen, drawn with the real kit against a platform that answers from a table.
import { act, createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, press, tap, type Mounted } from '../../../vitest.real'
import { GAPS, flowClient } from '../contract'
import { Ledger } from './Ledger'
import { button, down, fake, motion, ok, refuse, settle, slot, type Fake, type Route } from './testkit'

let at: Mounted
afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

const JOBS = 'GET /v1/auto/jobs'
const AUDIT = 'GET /v1/audit'
const JOBS_ASKED = 'GET /v1/auto/jobs?product=workflow&limit=100'
const AUDIT_ASKED = 'GET /v1/audit?resource=automations&pageSize=50&p=1'

/** A job as `client.Job` marshals it (hanzoai/cloud client/peer.go). */
const job = (over: Record<string, unknown> = {}) => ({
  id: 'run_test_1',
  product: 'workflow',
  kind: 'flow',
  title: 'Workflow run',
  state: 'succeeded',
  status: 'succeeded',
  progress: null,
  automation: null,
  session: null,
  ref: 'flow_test_1',
  origin: '/dev/-/automations/flow_test_1',
  summary: '',
  error: '',
  outputs: [],
  cost: null,
  started: '2026-11-03T10:00:00Z',
  finished: '2026-11-03T10:01:00Z',
  updated: '2026-11-03T10:01:00Z',
  ...over,
})

/** An audit row as `audit.Wire` marshals it (hanzoai/cloud sdk/audit/wire.go). */
const event = (over: Record<string, unknown> = {}) => ({
  seq: 41,
  time: '2026-11-03T10:02:03.000000004Z',
  org: 'org_test_1',
  sub: 'user_test_1',
  email: 'approver@test.invalid',
  action: 'automations.run.approval.approved',
  resource: 'automations',
  resourceId: 'run_test_1',
  method: 'POST',
  path: '/v1/auto/runs/run_test_1/resume',
  result: 'ok',
  status: 200,
  requestId: 'req_test_1',
  isAdmin: false,
  authMethod: 'gateway',
  hash: 'a'.repeat(64),
  prevHash: 'b'.repeat(64),
  ...over,
})

const jobsPage = (rows: unknown[]) => ok({ data: rows })
/** A page of the trail as `trailPage` marshals it; `total: null` leaves the total out, as an older server would. */
const trail = (rows: unknown[], total: number | null = rows.length) => ok({ data: rows, msg: '', status: 'ok', ...(total === null ? {} : { total }) })

const platform = (routes: Record<string, Route> = {}): Fake => fake({ [JOBS]: jobsPage([job()]), [AUDIT]: trail([event()]), ...routes })

async function draw(f: Fake, flowId: string | null = null, theme: 'dark' | 'light' = 'dark') {
  at = await mount(theme)
  await at.draw(createElement(Ledger, { client: flowClient(f.send), flowId }))
}

const all = (name: string, within: ParentNode = document) => [...within.querySelectorAll<HTMLElement>(`[data-slot="${name}"]`)]
const costs = () => slot('ledger-costs')!
const audit = () => slot('ledger-audit')!
/** Whether a kit button is disabled: the kit says so with aria-disabled, and ignores a press. */
const off = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('disabled')
const CONTROLS = 'button, [role="button"], input, textarea, select, [role="switch"], [role="checkbox"], a[href], form'

/** Types a value into a field, as a person does. */
const type = (field: HTMLElement, value: string) =>
  act(async () => {
    const input = (field.matches('input') ? field : field.querySelector('input')) as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await settle(120)
  })

describe('the screen', () => {
  test('waits for each read, then shows what the platform sent', async () => {
    const f = platform()
    const jobsGo = f.hold(JOBS)
    const auditGo = f.hold(AUDIT)
    await draw(f)
    expect(slot('flow-ops-ledger')!.querySelector('h2')!.textContent).toBe('Ledger')
    expect(slot('flow-ops-loading', costs())!.getAttribute('aria-label')).toBe('Loading jobs')
    expect(slot('flow-ops-loading', audit())!.getAttribute('aria-label')).toBe('Loading audit events')
    expect(slot('ledger-job')).toBeNull()
    await act(async () => {
      jobsGo()
      auditGo()
      await settle()
    })
    expect(slot('flow-ops-loading')).toBeNull()
    expect(all('ledger-job')).toHaveLength(1)
    expect(all('ledger-audit-event')).toHaveLength(1)
    // Exactly the two reads, with the arguments the screen states.
    expect(f.calls).toEqual(expect.arrayContaining([JOBS_ASKED, AUDIT_ASKED]))
    expect(f.calls).toHaveLength(2)
  })

  for (const theme of ['dark', 'light'] as const)
    test(`draws all three sections when ready (${theme})`, async () => {
      await draw(platform(), 'flow_test_1', theme)
      const headings = [...slot('flow-ops-ledger')!.querySelectorAll('h3')].map((h) => h.textContent)
      expect(headings).toEqual(['Human handoff', 'Costs and receipts', 'Audit'])
      expect(slot('flow-ops-unavailable-handoff')).not.toBeNull()
      expect(slot('ledger-job')!.textContent).toContain('Workflow run')
      expect(slot('ledger-audit-event')!.textContent).toContain('automations.run.approval.approved')
    })

  test('a failed jobs read leaves handoff and audit standing', async () => {
    await draw(platform({ [JOBS]: refuse(503, 'auto: jobs could not be read: store closed') }))
    expect(slot('flow-ops-failed', costs())!.textContent).toContain('auto: jobs could not be read: store closed')
    expect(slot('flow-ops-unavailable-handoff')).not.toBeNull()
    expect(all('ledger-audit-event')).toHaveLength(1)
    expect(slot('flow-ops-failed', audit())).toBeNull()
  })

  test('a failed audit read leaves handoff and costs standing', async () => {
    await draw(platform({ [AUDIT]: refuse(503, 'the audit store is unavailable; retry shortly') }))
    expect(slot('flow-ops-failed', audit())!.textContent).toContain('the audit store is unavailable; retry shortly')
    expect(slot('flow-ops-unavailable-handoff')).not.toBeNull()
    expect(all('ledger-job')).toHaveLength(1)
    expect(slot('flow-ops-failed', costs())).toBeNull()
  })

  test('both reads failing still leaves the handoff note and both retries', async () => {
    await draw(platform({ [JOBS]: down, [AUDIT]: down }))
    expect(slot('flow-ops-unavailable-handoff')).not.toBeNull()
    expect(slot('flow-ops-failed', costs())!.textContent).toContain('did not answer')
    expect(slot('flow-ops-failed', audit())!.textContent).toContain('did not answer')
  })

  test('holds still when motion is reduced, and turns when it is allowed', async () => {
    const rows = [job({ id: 'run_test_2', state: 'running', status: 'running', finished: null })]
    let restore = motion(true)
    await draw(platform({ [JOBS]: jobsPage(rows), [AUDIT]: trail([event({ result: 'running' })]) }))
    expect(slot('flow-ops-ledger')!.querySelector('[data-outcome="running"]')).not.toBeNull()
    expect(slot('flow-ops-ledger')!.querySelector('.animate-spin')).toBeNull()
    restore()
    await at.done()
    restore = motion(false)
    await draw(platform({ [JOBS]: jobsPage(rows) }))
    expect(slot('flow-ops-ledger')!.querySelector('.animate-spin')).not.toBeNull()
    restore()
  })
})

describe('human handoff', () => {
  test('is the unavailable note and nothing that can be pressed or filled in', async () => {
    const f = platform()
    await draw(f, 'flow_test_1')
    const section = slot('ledger-handoff')!
    const note = slot('flow-ops-unavailable-handoff', section)!
    expect(note.getAttribute('role')).toBe('note')
    expect(note.textContent).toContain(GAPS.handoff.reason)
    expect(note.textContent).toContain(GAPS.handoff.issue)
    expect(section.querySelector(CONTROLS)).toBeNull()
    // The heading and the note are all the section holds.
    expect(section.children).toHaveLength(2)
    // The thread handoff route is for chat threads; the screen never calls it, or anything but its two reads.
    expect(f.calls.filter((c) => c.includes('handoff'))).toEqual([])
    expect([...f.calls].sort()).toEqual([AUDIT_ASKED, JOBS_ASKED].sort())
  })
})

describe('costs and receipts', () => {
  test('asks for the workflow jobs, the latest 100, once', async () => {
    const f = platform()
    await draw(f)
    expect(f.calls.filter((c) => c.startsWith(JOBS))).toEqual([JOBS_ASKED])
    expect(costs().textContent).toContain('your own jobs only')
  })

  test('nothing listed says so', async () => {
    await draw(platform({ [JOBS]: jobsPage([]) }))
    expect(slot('flow-ops-empty', costs())!.textContent).toContain('No jobs recorded')
    expect(slot('ledger-jobs-total')).toBeNull()
  })

  test("a failure says why in the platform's words, and Try again reads again", async () => {
    const f = platform({ [JOBS]: refuse(403, 'auto: this credential names no person') })
    await draw(f)
    const failed = slot('flow-ops-failed', costs())!
    expect(failed.getAttribute('role')).toBe('alert')
    expect(failed.textContent).toContain('auto: this credential names no person')
    f.on(JOBS, jobsPage([job()]))
    await tap(button('Try again', costs())!)
    expect(f.count(JOBS)).toBe(2)
    expect(all('ledger-job')).toHaveLength(1)
    expect(slot('flow-ops-failed', costs())).toBeNull()
  })

  test('a row shows title, state as a word, moments, summary and error', async () => {
    await draw(
      platform({
        [JOBS]: jobsPage([
          job({ id: 'run_test_1', title: 'Digest test flow', summary: 'Sent 3 messages' }),
          job({ id: 'run_test_2', title: '', state: 'failed', status: 'failed', summary: 'step_2 refused', error: 'step_2 refused' }),
          job({ id: 'run_test_3', state: 'running', status: 'running', finished: null }),
        ]),
      }),
    )
    const [first, second, third] = all('ledger-job')
    expect(first.textContent).toContain('Digest test flow')
    expect(first.textContent).toContain('run_test_1')
    expect(slot('flow-ops-outcome', first)!.textContent).toContain('Succeeded')
    expect(slot('ledger-job-summary', first)!.textContent).toBe('Sent 3 messages')
    expect(first.querySelectorAll('time')).toHaveLength(2)
    expect(slot('ledger-job-error', first)).toBeNull()
    // No title: the id stands in. The error is said once, with an icon, not by colour alone.
    expect(second.getAttribute('aria-label')).toBe('run_test_2')
    expect(slot('flow-ops-outcome', second)!.textContent).toContain('Failed')
    expect(slot('ledger-job-error', second)!.textContent).toContain('step_2 refused')
    expect(slot('ledger-job-error', second)!.querySelector('svg')).not.toBeNull()
    expect(slot('ledger-job-summary', second)).toBeNull()
    // A job that has not finished reports no finish.
    expect(third.textContent).toContain('Finished not reported')
  })

  test('each of the five states is its own outcome', async () => {
    const states = ['scheduled', 'running', 'succeeded', 'failed', 'cancelled']
    await draw(platform({ [JOBS]: jobsPage(states.map((state, i) => job({ id: `run_test_${i}`, state, status: state }))) }))
    expect(all('ledger-job').map((row) => slot('flow-ops-outcome', row)!.getAttribute('data-outcome'))).toEqual(['queued', 'running', 'succeeded', 'failed', 'canceled'])
  })

  test("a state this screen does not know is unknown, with the server's word", async () => {
    await draw(platform({ [JOBS]: jobsPage([job({ state: 'quarantined', status: 'quarantined' })]) }))
    const mark = slot('flow-ops-outcome', slot('ledger-job')!)!
    expect(mark.getAttribute('data-outcome')).toBe('unknown')
    expect(mark.textContent).toContain('Unknown')
    expect(mark.textContent).toContain('quarantined')
  })

  test('a job with no cost says so, is never zero, and is left out of the total', async () => {
    await draw(
      platform({
        [JOBS]: jobsPage([job({ id: 'run_test_1', cost: 1250 }), job({ id: 'run_test_2', cost: null }), job({ id: 'run_test_3', cost: 500 }), job({ id: 'run_test_4', cost: 0 })]),
      }),
    )
    const cost = all('ledger-job').map((row) => slot('ledger-job-cost', row)!.textContent)
    expect(cost[0]).toBe('Cost (as recorded, unit not stated by the platform)1250')
    expect(cost[1]).toBe('Cost not recorded')
    expect(cost[2]).toContain('500')
    // A recorded zero is a recorded cost; an absent one is not zero.
    expect(cost[3]).toBe('Cost (as recorded, unit not stated by the platform)0')
    const total = slot('ledger-jobs-total')!
    expect(total.textContent).toContain('Recorded cost across 3 of 4 jobs: 1750')
    expect(total.textContent).toContain('only your own jobs in the latest 100')
    // No currency is claimed anywhere in the section.
    expect(costs().textContent).not.toMatch(/[$€£¥]|USD|cents/)
  })

  test('with no recorded cost at all there is no total figure', async () => {
    await draw(platform({ [JOBS]: jobsPage([job({ id: 'run_test_1' }), job({ id: 'run_test_2' })]) }))
    const total = slot('ledger-jobs-total')!
    expect(total.textContent).toContain('None of these 2 jobs has a recorded cost.')
    expect(total.textContent).not.toContain('Recorded cost across')
    expect(total.querySelector('bdi')).toBeNull()
  })

  test('run cost and receipts are drawn unavailable, with nothing to press', async () => {
    await draw(platform({ [JOBS]: refuse(503, 'auto: jobs could not be read: store closed') }))
    for (const gap of ['runCost', 'receipts'] as const) {
      const note = slot(`flow-ops-unavailable-${gap}`, costs())!
      expect(note.getAttribute('role')).toBe('note')
      expect(note.textContent).toContain(GAPS[gap].reason)
      expect(note.querySelector(CONTROLS)).toBeNull()
    }
    expect(button('Receipt')).toBeNull()
    expect(button('Cost of this run')).toBeNull()
  })

  test('with no flow chosen there is no flow filter', async () => {
    await draw(platform(), null)
    expect(slot('ledger-jobs-only')).toBeNull()
    expect(slot('ledger-audit-only')).toBeNull()
  })

  test('Only this flow keeps the jobs whose automation or ref is the flow, without asking again', async () => {
    const f = platform({
      [JOBS]: jobsPage([
        job({ id: 'run_test_1', ref: 'flow_test_1', cost: 100 }),
        job({ id: 'run_test_2', ref: 'flow_test_2', cost: 900 }),
        job({ id: 'run_test_3', kind: 'automation', automation: 'flow_test_1', ref: 'flow_test_1' }),
        job({ id: 'job_test_4', kind: 'render', ref: 'render_test_9', cost: 40 }),
      ]),
    })
    await draw(f, 'flow_test_1')
    expect(all('ledger-job')).toHaveLength(4)
    expect(slot('ledger-jobs-total')!.textContent).toContain('across 3 of 4 jobs: 1040')
    const only = slot('ledger-jobs-only')!
    expect(only.getAttribute('aria-label')).toBe('Only this flow')
    await tap(only)
    expect(all('ledger-job').map((row) => row.getAttribute('aria-label'))).toEqual(['Workflow run', 'Workflow run'])
    expect(all('ledger-job').map((row) => row.textContent!.includes('run_test_1') || row.textContent!.includes('run_test_3'))).toEqual([true, true])
    expect(slot('ledger-jobs-total')!.textContent).toContain('across 1 of 2 jobs: 100')
    expect(f.count(JOBS)).toBe(1)
    await tap(only)
    expect(all('ledger-job')).toHaveLength(4)
  })

  test('Only this flow with no run of it says so', async () => {
    await draw(platform({ [JOBS]: jobsPage([job({ ref: 'flow_test_2' })]) }), 'flow_test_1')
    await tap(slot('ledger-jobs-only')!)
    expect(slot('flow-ops-empty', costs())!.textContent).toContain('No jobs for this flow')
  })

  test('the flow filter answers the keyboard', async () => {
    await draw(platform({ [JOBS]: jobsPage([job({ id: 'run_test_1' }), job({ id: 'run_test_2', ref: 'flow_test_2' })]) }), 'flow_test_1')
    slot('ledger-jobs-only')!.focus()
    await press('Enter')
    expect(all('ledger-job')).toHaveLength(1)
  })
})

describe('audit', () => {
  test('asks for the automations resource, 50 a page, page 1', async () => {
    const f = platform()
    await draw(f, 'flow_test_1')
    // The flow id is not sent until the reader asks for it: approvals are recorded against the run.
    expect(f.calls.filter((c) => c.startsWith(AUDIT))).toEqual([AUDIT_ASKED])
  })

  test('a row shows when, what, how it ended, who, on what, why and the request', async () => {
    await draw(
      platform({
        [AUDIT]: trail([
          event({ agent: 'deploy_test_1' }),
          event({ seq: 40, action: 'automations.run.approval.refused', result: 'denied', status: 403, reason: 'requester may not approve', email: undefined, hash: 'c'.repeat(64) }),
          event({ seq: 39, action: 'automations.flow.run', result: 'ok', status: 201, sub: '', email: undefined, resourceId: 'flow_test_1', method: undefined, path: undefined, requestId: undefined, hash: 'd'.repeat(64) }),
          event({ seq: 38, action: 'POST /v1/auto/automations', result: 'begun', status: 0, hash: 'e'.repeat(64) }),
          event({ seq: 37, action: 'automations.automation.review', result: 'late', hash: 'f'.repeat(64) }),
        ]),
      }),
    )
    const [approved, refused, durable, begun, odd] = all('ledger-audit-event')
    expect(approved.querySelector('time')!.getAttribute('datetime')).toBe('2026-11-03T10:02:03.000Z')
    expect(approved.textContent).toContain('automations.run.approval.approved')
    const mark = slot('ledger-audit-result', approved)!
    expect(mark.getAttribute('data-result')).toBe('ok')
    expect(mark.textContent).toContain('Succeeded')
    expect(mark.textContent).toContain('ok')
    expect(mark.querySelector('svg')).not.toBeNull()
    expect(approved.textContent).toContain('HTTP status200')
    expect(approved.textContent).toContain('approver@test.invalid via deploy_test_1')
    expect(approved.textContent).toContain('automations run_test_1')
    expect(approved.textContent).toContain('req_test_1')
    expect(approved.textContent).not.toContain('Reason')

    expect(slot('ledger-audit-result', refused)!.textContent).toContain('Refused')
    expect(slot('ledger-audit-result', refused)!.textContent).toContain('denied')
    expect(refused.textContent).toContain('HTTP status403')
    expect(refused.textContent).toContain('user_test_1')
    expect(refused.textContent).toContain('Reasonrequester may not approve')

    // A durable run's start names no person and no request: said as not reported, never invented.
    expect(durable.textContent).toContain('Whonot reported')
    expect(durable.textContent).toContain('Request idnot reported')

    expect(slot('ledger-audit-result', begun)!.textContent).toContain('Begun')
    expect(begun.textContent).toContain('HTTP statusnot reported')

    const unknown = slot('flow-ops-outcome', odd)!
    expect(unknown.getAttribute('data-outcome')).toBe('unknown')
    expect(unknown.textContent).toContain('late')
  })

  test('a support session names the operator and the person they acted as', async () => {
    await draw(
      platform({
        [AUDIT]: trail([
          event({ act: { sub: 'operator_test_1', owner: 'admin', name: 'operator-test' } }),
          event({ seq: 40, email: undefined, act: { sub: 'operator_test_2' }, agent: 'deploy_test_1', hash: 'c'.repeat(64) }),
          event({ seq: 39, hash: 'd'.repeat(64) }),
        ]),
      }),
    )
    const [named, bySub, plain] = all('ledger-audit-event')
    expect(named.textContent).toContain('WhoSupport operator operator-test acting as approver@test.invalid')
    expect(named.textContent).not.toContain('operator_test_1')
    // No name: the operator's subject stands in, and the delegated agent is still said.
    expect(bySub.textContent).toContain('WhoSupport operator operator_test_2 acting as user_test_1 via deploy_test_1')
    expect(plain.textContent).toContain('Whoapprover@test.invalid')
    expect(plain.textContent).not.toContain('Support operator')
  })

  test("a cross-org action says the actor's home organization", async () => {
    await draw(platform({ [AUDIT]: trail([event({ home: 'org_test_home' }), event({ seq: 40, hash: 'c'.repeat(64) })]) }))
    const [crossed, own] = all('ledger-audit-event')
    expect(crossed.textContent).toContain("Actor's home organizationorg_test_home")
    expect(own.textContent).not.toContain('home organization')
  })

  test('the disclosure shows the request and the chain fields, and claims no check', async () => {
    await draw(platform())
    const row = slot('ledger-audit-event')!
    expect(slot('ledger-audit-chain', row)).toBeNull()
    const more = slot('ledger-audit-more', row)!
    expect(more.getAttribute('aria-expanded')).toBe('false')
    await tap(more)
    expect(slot('ledger-audit-more', row)!.getAttribute('aria-expanded')).toBe('true')
    const chain = slot('ledger-audit-chain', row)!
    expect(chain.textContent).toContain('POST /v1/auto/runs/run_test_1/resume')
    expect(chain.textContent).toContain('Sequence41')
    expect(chain.textContent).toContain(`Hash${'a'.repeat(64)}`)
    expect(chain.textContent).toContain(`Previous hash${'b'.repeat(64)}`)
    expect([...chain.querySelectorAll('bdi')].every((b) => b.getAttribute('dir') === 'ltr')).toBe(true)
    expect(chain.textContent).toContain("Each row's hash covers the hash of the row before it")
    expect(chain.textContent).toContain('it does not check them')
    expect(chain.textContent).not.toMatch(/verified|valid|intact/i)
    await tap(slot('ledger-audit-more', row)!)
    expect(slot('ledger-audit-chain', row)).toBeNull()
  })

  test('the first record of a chain shows sequence 0, not a missing value', async () => {
    await draw(platform({ [AUDIT]: trail([event({ seq: 0, prevHash: '0'.repeat(64) })]) }))
    await tap(slot('ledger-audit-more')!)
    expect(slot('ledger-audit-chain')!.textContent).toContain('Sequence0')
  })

  test('choosing a result reads again with the word the trail stores', async () => {
    const f = platform()
    await draw(f)
    f.on(AUDIT, trail([event({ result: 'denied', action: 'automations.run.approval.refused', status: 403 })]))
    const denied = slot('ledger-audit-result-denied')!
    expect(denied.getAttribute('aria-pressed')).toBe('false')
    await tap(denied)
    expect(f.calls).toContain('GET /v1/audit?resource=automations&result=denied&pageSize=50&p=1')
    expect(slot('ledger-audit-result-denied')!.getAttribute('aria-pressed')).toBe('true')
    expect(slot('ledger-audit-result-all')!.getAttribute('aria-pressed')).toBe('false')
    expect(slot('ledger-audit-event')!.textContent).toContain('automations.run.approval.refused')
    await tap(slot('ledger-audit-result-success')!)
    expect(f.calls).toContain('GET /v1/audit?resource=automations&result=success&pageSize=50&p=1')
    await tap(slot('ledger-audit-result-all')!)
    expect(f.calls.filter((c) => c === AUDIT_ASKED)).toHaveLength(2)
    // Pressing the choice already made asks nothing more.
    const before = f.count(AUDIT)
    await tap(slot('ledger-audit-result-all')!)
    expect(f.count(AUDIT)).toBe(before)
  })

  test('every result choice is one the server stores', async () => {
    await draw(platform())
    const group = audit().querySelector('[role="group"][aria-label="Result"]')!
    expect([...group.querySelectorAll('button')].map((b) => b.getAttribute('data-slot'))).toEqual([
      'ledger-audit-result-all',
      'ledger-audit-result-ok',
      'ledger-audit-result-denied',
      'ledger-audit-result-error',
      'ledger-audit-result-success',
      'ledger-audit-result-deny',
    ])
  })

  test('a date range reads again with since and until as RFC 3339', async () => {
    const f = platform()
    await draw(f)
    const from = slot('ledger-audit-from')!
    const to = slot('ledger-audit-to')!
    expect(from.getAttribute('aria-label')).toBe('From date')
    expect(to.getAttribute('aria-label')).toBe('To date')
    const since = new Date(2026, 10, 3).toISOString()
    const until = new Date(2026, 10, 5, 23, 59, 59, 999).toISOString()
    await type(from, '2026-11-03')
    expect(f.calls).toContain(`GET /v1/audit?resource=automations&since=${since}&pageSize=50&p=1`)
    await type(to, '2026-11-05')
    expect(f.calls).toContain(`GET /v1/audit?resource=automations&since=${since}&until=${until}&pageSize=50&p=1`)
    expect(since).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    expect(slot('ledger-audit-range')).toBeNull()
    await type(to, '2026-11-01')
    expect(slot('ledger-audit-range')!.textContent).toContain('first date is after the last date')
    await type(from, '')
    expect(f.calls.at(-1)).toBe(`GET /v1/audit?resource=automations&until=${new Date(2026, 10, 1, 23, 59, 59, 999).toISOString()}&pageSize=50&p=1`)
  })

  test('Only events recorded against this flow sends the flow id as resourceId', async () => {
    const f = platform()
    await draw(f, 'flow_test_1')
    const only = slot('ledger-audit-only')!
    expect(audit().textContent).toContain('Approval decisions are recorded against the run')
    await tap(only)
    expect(f.calls).toContain('GET /v1/audit?resource=automations&resourceId=flow_test_1&pageSize=50&p=1')
    await tap(only)
    expect(f.calls.filter((c) => c === AUDIT_ASKED)).toHaveLength(2)
  })

  test('Next and Previous send the page, and the count is the server\'s total', async () => {
    const f = platform({ [AUDIT]: trail([event()], 120) })
    await draw(f)
    const pager = slot('ledger-audit-pager')!
    expect(slot('ledger-audit-page')!.textContent).toBe('Page 1 of 3 · 120 events')
    expect(off(slot('ledger-audit-previous', pager)!)).toBe(true)
    await tap(slot('ledger-audit-next')!)
    expect(f.calls).toContain('GET /v1/audit?resource=automations&pageSize=50&p=2')
    expect(slot('ledger-audit-page')!.textContent).toBe('Page 2 of 3 · 120 events')
    await tap(slot('ledger-audit-next')!)
    expect(f.calls).toContain('GET /v1/audit?resource=automations&pageSize=50&p=3')
    expect(off(slot('ledger-audit-next')!)).toBe(true)
    await tap(slot('ledger-audit-previous')!)
    expect(f.calls.at(-1)).toBe('GET /v1/audit?resource=automations&pageSize=50&p=2')
  })

  test('a second press on Next while the page is being read sends one request', async () => {
    const f = platform({ [AUDIT]: trail([event()], 500) })
    await draw(f)
    const go = f.hold(AUDIT)
    await tap(slot('ledger-audit-next')!)
    await tap(slot('ledger-audit-next')!)
    expect(off(slot('ledger-audit-next')!)).toBe(true)
    expect(slot('ledger-audit-page')!.textContent).toContain('reading')
    expect(f.count(AUDIT)).toBe(2)
    expect(f.calls.filter((c) => c.includes('p=3'))).toEqual([])
    await act(async () => {
      go()
      await settle()
    })
    expect(slot('ledger-audit-page')!.textContent).toBe('Page 2 of 10 · 500 events')
  })

  test('changing the filter goes back to page 1', async () => {
    const f = platform({ [AUDIT]: trail([event()], 120) })
    await draw(f)
    await tap(slot('ledger-audit-next')!)
    await tap(slot('ledger-audit-result-error')!)
    expect(f.calls.at(-1)).toBe('GET /v1/audit?resource=automations&result=error&pageSize=50&p=1')
  })

  test('one matching event is one event, and a total the server left out says so', async () => {
    const f = platform({ [AUDIT]: trail([event()], 1) })
    await draw(f)
    expect(slot('ledger-audit-page')!.textContent).toBe('Page 1 of 1 · 1 event')
    expect(off(slot('ledger-audit-next')!)).toBe(true)
    await at.done()
    await draw(platform({ [AUDIT]: trail([event()], null) }))
    expect(slot('ledger-audit-page')!.textContent).toBe('Page 1 · total not reported')
    // Fewer rows than a page: there is no next page to ask for.
    expect(off(slot('ledger-audit-next')!)).toBe(true)
  })

  test('no rows is an empty trail, not an error', async () => {
    await draw(platform({ [AUDIT]: trail([]) }))
    expect(slot('flow-ops-empty', audit())!.textContent).toContain('No audit events match')
    expect(slot('flow-ops-failed', audit())).toBeNull()
    expect(slot('ledger-audit-unconfigured')).toBeNull()
    expect(slot('ledger-audit-page')!.textContent).toBe('Page 1 of 1 · 0 events')
  })

  test('a deployment with no audit store is its own plain state', async () => {
    const f = platform({ [AUDIT]: refuse(501, 'audit trail is not configured') })
    await draw(f, 'flow_test_1')
    const none = slot('ledger-audit-unconfigured')!
    expect(none.getAttribute('role')).toBe('status')
    expect(none.textContent).toContain('This deployment keeps no audit trail to read')
    expect(none.textContent).toContain('audit trail is not configured')
    expect(slot('flow-ops-failed', audit())).toBeNull()
    expect(slot('flow-ops-empty', audit())).toBeNull()
    // Nothing to filter or page, and nothing asked twice.
    expect(audit().querySelector(CONTROLS)).toBeNull()
    expect(f.count(AUDIT)).toBe(1)
    expect(all('ledger-job')).toHaveLength(1)
  })

  test("a role that may not read the trail gets the server's sentence, and Try again reads again", async () => {
    const f = platform({ [AUDIT]: refuse(403, 'audit: only an org admin reads the trail') })
    await draw(f)
    const failed = slot('flow-ops-failed', audit())!
    expect(failed.getAttribute('role')).toBe('alert')
    expect(failed.textContent).toContain('audit: only an org admin reads the trail')
    f.on(AUDIT, trail([event()]))
    await tap(button('Try again', audit())!)
    expect(f.count(AUDIT)).toBe(2)
    expect(all('ledger-audit-event')).toHaveLength(1)
  })

  test("a refused filter shows the server's sentence and leaves the other sections as they were", async () => {
    const f = platform()
    await draw(f, 'flow_test_1')
    const jobsBefore = costs().textContent
    f.on(AUDIT, refuse(429, 'slow down: 12 audit reads a minute'))
    await tap(slot('ledger-audit-result-error')!)
    expect(slot('flow-ops-failed', audit())!.textContent).toContain('slow down: 12 audit reads a minute')
    expect(all('ledger-audit-event')).toHaveLength(0)
    expect(costs().textContent).toBe(jobsBefore)
    expect(f.count(JOBS)).toBe(1)
    // The choice stays as pressed, so Try again asks the same question.
    expect(slot('ledger-audit-result-error')!.getAttribute('aria-pressed')).toBe('true')
    f.on(AUDIT, trail([event({ result: 'error', status: 500 })]))
    await tap(button('Try again', audit())!)
    expect(f.calls.at(-1)).toBe('GET /v1/audit?resource=automations&result=error&pageSize=50&p=1')
    expect(slot('ledger-audit-result', slot('ledger-audit-event')!)!.textContent).toContain('Failed')
  })

  test('the filter and the pager answer the keyboard', async () => {
    const f = platform({ [AUDIT]: trail([event()], 120) })
    await draw(f, 'flow_test_1')
    slot('ledger-audit-next')!.focus()
    await press('Enter')
    expect(f.calls.at(-1)).toBe('GET /v1/audit?resource=automations&pageSize=50&p=2')
    slot('ledger-audit-previous')!.focus()
    await press(' ')
    expect(f.calls.at(-1)).toBe(AUDIT_ASKED)
    slot('ledger-audit-result-ok')!.focus()
    await press('Enter')
    expect(f.calls.at(-1)).toBe('GET /v1/audit?resource=automations&result=ok&pageSize=50&p=1')
    slot('ledger-audit-only')!.focus()
    await press('Enter')
    expect(f.calls.at(-1)).toBe('GET /v1/audit?resource=automations&resourceId=flow_test_1&result=ok&pageSize=50&p=1')
    slot('ledger-audit-more')!.focus()
    await press('Enter')
    expect(slot('ledger-audit-chain')).not.toBeNull()
  })

  test('every control in the section has a name', async () => {
    await draw(platform(), 'flow_test_1')
    for (const control of slot('flow-ops-ledger')!.querySelectorAll<HTMLElement>('button, input, [role="switch"]')) {
      expect((control.getAttribute('aria-label') ?? control.textContent ?? '').trim().length, control.outerHTML.slice(0, 120)).toBeGreaterThan(0)
    }
  })
})
