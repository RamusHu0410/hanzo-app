// The approvals inbox, drawn with the real kit against a platform that answers from a table.
import { act, createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, press, tap, type Mounted } from '../../../vitest.real'
import { GAPS, flowClient, type Answer, type Call, type Send } from '../contract'
import { Inbox } from './Inbox'
import { button, down, fake, motion, ok, refuse, settle, slot, type Fake, type Route } from './testkit'

let at: Mounted
afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

// ── Fixtures, as the Go structs marshal them (apps/auto types.go FlowRun, approval.go Approval) ──

const NOW = Date.now()
const RUNS = 'GET /v1/auto/runs'
const DIGEST = '5f2d7c1e9a4b3c8d6e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d'
const PARAMS = { input: { reason: 'synthetic reason' }, then: [{ name: 'step_2', piece: 'piece_test', action: 'action_test', input: { to: 'address_test' } }] }

const run = (id: string, status = 'PAUSED', flowId = 'flow_test_1') => ({ id, flowId, flowVersionId: 'ver_test_1', status, startTime: NOW - 60_000, finishTime: 0, created: NOW - 60_000, updated: NOW - 30_000 })

const approval = (runId: string, over: Record<string, unknown> = {}) => ({
  id: `appr_${runId}`,
  runId,
  step: 'step_approve_test',
  operation: 'core.wait_for_approval',
  target: `flows/flow_test_1/runs/${runId}/steps/step_approve_test`,
  paramsDigest: DIGEST,
  policyVersion: 1,
  status: 'pending',
  created: NOW - 60_000,
  expiresAt: NOW + 3_600_000,
  ...over,
})

/** The 428 the resume route answers an approver who presented nothing (approval_http.go). */
const required = (record: unknown): Answer => ({ status: 428, body: { error: 'approval_required', msg: 'present this approval\'s id and digest to decide it', approval: record } })
const decided = (id: string, decision: 'approved' | 'denied'): Answer => ok({ resumed: decision === 'approved', decision, approval: id })

const resumeKey = (runId: string) => `POST /v1/auto/runs/${runId}/resume`
type Answering = Answer | ((call: Call) => Answer | Promise<Answer>)
/** The lookup and the decision share one address: with `approval` presented it is the decision. */
const resume = (lookup: Answering, decision: Answering = refuse(500, 'no decision was expected')): Route => (call) => {
  const answer = call.query?.approval ? decision : lookup
  return typeof answer === 'function' ? answer(call) : answer
}

const decisions = (f: Fake) => f.calls.filter((c) => c.includes('approval='))
const lookups = (f: Fake, runId: string) => f.calls.filter((c) => c === resumeKey(runId)).length
const row = (runId: string) => document.querySelector<HTMLElement>(`[data-slot="flow-ops-inbox-row"][data-run="${runId}"]`)
const off = (el: HTMLElement | null) => !!el && ((el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true')
const notices = (tone: 'done' | 'error') => [...document.querySelectorAll<HTMLElement>(`[data-slot="flow-ops-notice"][data-tone="${tone}"]`)]

async function draw(f: { send: Send }, props: { onOpenRun?: (runId: string, flowId: string) => void } = {}, theme: 'dark' | 'light' = 'dark') {
  at = await mount(theme)
  await at.draw(createElement(Inbox, { client: flowClient(f.send), ...props }))
  await act(async () => {
    await settle()
  })
}

/** Lets held answers land. */
const land = (release?: () => void) =>
  act(async () => {
    release?.()
    await settle(150)
  })

/** Two presses inside one turn, as a double click lands them. */
const twice = (el: Element) =>
  act(async () => {
    ;(el as HTMLElement).click()
    ;(el as HTMLElement).click()
    await settle(150)
  })

/** Types into a field as a person does: the value, then the input event React listens for. */
const type = (el: HTMLTextAreaElement, text: string) =>
  act(async () => {
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set
    if (set) set.call(el, text)
    else el.value = text
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
  })

/** One waiting run with a pending approval, and what the decision answers. */
const one = (record: Record<string, unknown> = {}, decision?: Answering) =>
  fake({
    [RUNS]: ok({ data: [run('run_test_1')] }),
    [resumeKey('run_test_1')]: resume(required(approval('run_test_1', record)), decision),
  })

/** Opens the confirm for a row and answers the dialog's parts. */
async function ask(runId: string, what: 'Approve' | 'Deny') {
  await tap(button(what, row(runId)!)!)
  return { dialog: slot('flow-ops-inbox-confirm')!, go: slot('flow-ops-inbox-confirm-go')!, cancel: slot('flow-ops-inbox-confirm-cancel')! }
}

// ── Reading ─────────────────────────────────────────────────────────────────

describe('reading', () => {
  test('waits, then shows the approval a waiting run holds', async () => {
    const f = one()
    const release = f.hold(RUNS)
    await draw(f)
    const screen = slot('flow-ops-inbox')!
    expect(screen.querySelector('h2')!.textContent).toBe('Inbox')
    expect(slot('flow-ops-loading')!.getAttribute('role')).toBe('status')
    expect(row('run_test_1')).toBeNull()
    await land(release)
    expect(slot('flow-ops-loading')).toBeNull()
    expect(row('run_test_1')!.getAttribute('data-state')).toBe('pending')
  })

  test('asks only the runs that are waiting, and reads the latest 100', async () => {
    const f = fake({
      [RUNS]: ok({ data: [run('run_test_1', 'RUNNING'), run('run_test_2', 'PAUSED'), run('run_test_3', 'SUCCEEDED'), run('run_test_4', 'FAILED'), run('run_test_5', 'QUEUED'), run('run_test_6', 'SOMETHING_NEW')] }),
      [resumeKey('run_test_2')]: resume(required(approval('run_test_2'))),
    })
    await draw(f)
    expect(f.calls).toEqual(['GET /v1/auto/runs?limit=100', resumeKey('run_test_2')])
    expect(document.querySelectorAll('[data-slot="flow-ops-inbox-row"]').length).toBe(1)
  })

  test('no waiting run is nothing to decide, and no run is asked', async () => {
    const f = fake({ [RUNS]: ok({ data: [run('run_test_1', 'SUCCEEDED')] }) })
    await draw(f)
    expect(slot('flow-ops-empty')!.textContent).toContain('Nothing is waiting for a decision')
    expect(f.calls).toEqual(['GET /v1/auto/runs?limit=100'])
    expect(button('Approve')).toBeNull()
  })

  test('a failed read says why in the platform\'s words, and Try again reads again', async () => {
    const f = fake({ [RUNS]: refuse(503, 'the run store is not ready') })
    await draw(f)
    const failed = slot('flow-ops-failed')!
    expect(failed.getAttribute('role')).toBe('alert')
    expect(failed.textContent).toContain('the run store is not ready')
    f.on(RUNS, ok({ data: [run('run_test_1')] }))
    f.on(resumeKey('run_test_1'), resume(required(approval('run_test_1'))))
    await tap(button('Try again')!)
    await land()
    expect(f.count(RUNS)).toBe(2)
    expect(row('run_test_1')!.getAttribute('data-state')).toBe('pending')
  })

  test('no answer at all is a failure, never an empty inbox', async () => {
    await draw(fake({ [RUNS]: down }))
    expect(slot('flow-ops-failed')!.textContent).toContain('did not answer')
    expect(slot('flow-ops-empty')).toBeNull()
  })

  test('asks at most four runs at once and keeps the order of the list', async () => {
    const ids = Array.from({ length: 9 }, (_, i) => `run_test_${i + 1}`)
    let open = 0
    let most = 0
    const routes: Record<string, Route> = { [RUNS]: ok({ data: ids.map((id) => run(id)) }) }
    ids.forEach((id, i) => {
      routes[resumeKey(id)] = async () => {
        open++
        most = Math.max(most, open)
        // The earlier a run is in the list, the later it answers.
        await new Promise((r) => setTimeout(r, 40 - i * 4))
        open--
        return required(approval(id))
      }
    })
    const f = fake(routes)
    await draw(f)
    await land()
    expect(most).toBeLessThanOrEqual(4)
    expect(most).toBeGreaterThan(1)
    expect([...document.querySelectorAll('[data-slot="flow-ops-inbox-row"]')].map((el) => el.getAttribute('data-run'))).toEqual(ids)
  })

  test('lookups in flight are abandoned when the screen goes away', async () => {
    const f = one()
    const signals: AbortSignal[] = []
    const send: Send = (call) => {
      if (call.signal) signals.push(call.signal)
      return f.send(call)
    }
    f.hold(resumeKey('run_test_1'))
    await draw({ send })
    expect(signals.length).toBe(2)
    expect(signals[1].aborted).toBe(false)
    await at.done()
    expect(signals.every((s) => s.aborted)).toBe(true)
  })

  test('Refresh reads the list and each waiting run again, once a press', async () => {
    const f = one()
    await draw(f)
    const release = f.hold(RUNS)
    await twice(button('Refresh')!)
    expect(f.count(RUNS)).toBe(2)
    expect(off(button('Refresh'))).toBe(true)
    expect(off(button('Approve'))).toBe(true)
    await land(release)
    expect(lookups(f, 'run_test_1')).toBe(2)
    expect(off(button('Refresh'))).toBe(false)
    expect(off(button('Approve'))).toBe(false)
  })
})

// ── What a row is ───────────────────────────────────────────────────────────

describe('rows', () => {
  test('a 428 draws the approval with every field the platform sent', async () => {
    const opened = vi.fn()
    const f = one({ reason: 'reason_test: send the synthetic batch', approver: 'user_test_approver', params: PARAMS })
    await draw(f, { onOpenRun: opened })
    const card = row('run_test_1')!
    const text = card.textContent ?? ''
    expect(card.querySelector('[role="group"]')!.getAttribute('aria-label')).toBe('Approval for run run_test_1')
    expect(card.querySelector('h3')!.textContent).toBe('step_approve_test')
    expect(text).toContain('core.wait_for_approval')
    expect(text).toContain('flows/flow_test_1/runs/run_test_1/steps/step_approve_test')
    expect(text).toContain('step_approve_test')
    expect(text).toContain('reason_test: send the synthetic batch')
    expect(text).toContain('user_test_approver')
    expect(text).not.toContain('any organization admin')
    expect(text).toContain('Policy version')
    expect(text).toContain('Waiting for a decision')
    expect(text).toContain('run_test_1')
    expect(text).toContain('flow_test_1')
    const times = [...card.querySelectorAll('time')].map((el) => el.getAttribute('datetime'))
    expect(times).toEqual([new Date(NOW - 60_000).toISOString(), new Date(NOW + 3_600_000).toISOString()])
    const digest = [...card.querySelectorAll('bdi')].find((el) => el.textContent === DIGEST)!
    expect(digest.getAttribute('dir')).toBe('ltr')
    expect(button('Approve', card)!.getAttribute('aria-label')).toBe('Approve run run_test_1')
    expect(button('Deny', card)!.getAttribute('aria-label')).toBe('Deny run run_test_1')
    await tap(button('Open run', card)!)
    expect(opened).toHaveBeenCalledTimes(1)
    expect(opened).toHaveBeenCalledWith('run_test_1', 'flow_test_1')
    expect(decisions(f)).toEqual([])
  })

  test('what the platform did not send is said, not invented', async () => {
    await draw(one({ step: '', policyVersion: undefined, expiresAt: 0 }))
    const card = row('run_test_1')!
    expect(card.textContent).toContain('any organization admin')
    // Reason, policy version and expiry were not sent.
    expect((card.textContent ?? '').split('not reported').length - 1).toBeGreaterThanOrEqual(3)
    expect(card.querySelector('h3')!.textContent).toBe('Approval request')
    // Without the shell's way to a run, no control pretends to open one.
    expect(button('Open run', card)).toBeNull()
    // An approval with no reported expiry is not called expired by this screen.
    expect(card.textContent).not.toContain('Expired')
    expect(button('Approve', card)).not.toBeNull()
  })

  test('parameters the platform sent are shown verbatim', async () => {
    await draw(one({ params: PARAMS }))
    const card = row('run_test_1')!
    expect(slot('flow-ops-raw', card)!.textContent).toBe(JSON.stringify(PARAMS, null, 2))
    expect(slot('flow-ops-unavailable-approvalParams', card)).toBeNull()
    const { dialog } = await ask('run_test_1', 'Approve')
    expect(dialog.textContent).not.toContain('without seeing the parameters')
  })

  test('parameters the platform did not send are unavailable, and the confirm says the decision is blind', async () => {
    await draw(one())
    const card = row('run_test_1')!
    const note = slot('flow-ops-unavailable-approvalParams', card)!
    expect(note.getAttribute('role')).toBe('note')
    expect(note.textContent).toContain(GAPS.approvalParams.reason)
    expect(note.querySelector('button, [role="button"]')).toBeNull()
    expect(slot('flow-ops-raw', card)).toBeNull()
    const { dialog } = await ask('run_test_1', 'Approve')
    expect(dialog.textContent).toContain('You are deciding without seeing the parameters, only their digest.')
  })

  test('a run that is not waiting on an approval is a quiet row with the platform\'s sentence', async () => {
    const f = fake({ [RUNS]: ok({ data: [run('run_test_1')] }), [resumeKey('run_test_1')]: refuse(409, 'this run is not waiting for an approval') })
    await draw(f)
    const quiet = row('run_test_1')!
    expect(quiet.getAttribute('data-state')).toBe('none')
    expect(quiet.textContent).toContain('This run is not waiting on an approval')
    expect(quiet.textContent).toContain('this run is not waiting for an approval')
    expect(button('Approve', quiet)).toBeNull()
    expect(button('Deny', quiet)).toBeNull()
  })

  test('a 403 is a row that says why and offers no decision', async () => {
    const f = fake({ [RUNS]: ok({ data: [run('run_test_1')] }), [resumeKey('run_test_1')]: refuse(403, 'the requester cannot approve its own request') })
    await draw(f)
    const refused = row('run_test_1')!
    expect(refused.getAttribute('data-state')).toBe('forbidden')
    expect(refused.textContent).toContain('You cannot decide this one')
    expect(refused.textContent).toContain('the requester cannot approve its own request')
    expect(button('Approve', refused)).toBeNull()
    expect(button('Deny', refused)).toBeNull()
    expect(refused.querySelector('textarea')).toBeNull()
  })

  test('runs the reader may not see are counted, not listed', async () => {
    const f = fake({
      [RUNS]: ok({ data: [run('run_test_1'), run('run_test_2'), run('run_test_3')] }),
      [resumeKey('run_test_1')]: refuse(404, 'run not found'),
      [resumeKey('run_test_2')]: resume(required(approval('run_test_2'))),
      [resumeKey('run_test_3')]: refuse(404, 'run not found'),
    })
    await draw(f)
    expect([...document.querySelectorAll('[data-slot="flow-ops-inbox-row"]')].map((el) => el.getAttribute('data-run'))).toEqual(['run_test_2'])
    const line = slot('flow-ops-inbox-hidden')!
    expect(line.textContent).toContain('not visible to you: 2.')
    expect(line.textContent).toContain('Only an organization admin on their own sign-in can decide approvals.')
    expect(slot('flow-ops-inbox')!.textContent).not.toContain('run_test_1')
    expect(slot('flow-ops-inbox')!.textContent).not.toContain('run_test_3')
  })

  test('when every waiting run is hidden the inbox says so rather than saying nothing waits', async () => {
    const f = fake({ [RUNS]: ok({ data: [run('run_test_1')] }), [resumeKey('run_test_1')]: refuse(404, 'run not found') })
    await draw(f)
    expect(slot('flow-ops-inbox-hidden')!.textContent).toContain('not visible to you: 1.')
    expect(slot('flow-ops-empty')).toBeNull()
  })

  test('an approval past its expiry by the clock says Expired and offers no decision', async () => {
    const f = one({ expiresAt: NOW - 1_000 })
    await draw(f)
    const card = row('run_test_1')!
    expect(slot('flow-ops-inbox-mark', card)!.textContent).toBe('Expired')
    expect(card.textContent).toContain('past its expiry')
    expect(button('Approve', card)).toBeNull()
    expect(button('Deny', card)).toBeNull()
    expect(card.querySelector('textarea')).toBeNull()
    expect(decisions(f)).toEqual([])
  })

  test('an approval that lapses while it is on screen opens no decision at the press', async () => {
    const f = one({ expiresAt: NOW + 3_600_000 })
    await draw(f)
    const later = vi.spyOn(Date, 'now').mockReturnValue(NOW + 7_200_000)
    try {
      await tap(button('Approve', row('run_test_1')!)!)
    } finally {
      later.mockRestore()
    }
    expect(slot('flow-ops-inbox-confirm')).toBeNull()
    expect(slot('flow-ops-inbox-mark', row('run_test_1')!)!.textContent).toBe('Expired')
    expect(decisions(f)).toEqual([])
  })

  test('a lookup that failed is said on its row, and its retry reads that run alone', async () => {
    const f = fake({
      [RUNS]: ok({ data: [run('run_test_1'), run('run_test_2')] }),
      [resumeKey('run_test_1')]: refuse(500, 'the approval store is not answering'),
      [resumeKey('run_test_2')]: resume(required(approval('run_test_2'))),
    })
    await draw(f)
    const broken = row('run_test_1')!
    expect(broken.getAttribute('data-state')).toBe('failed')
    const failed = slot('flow-ops-failed', broken)!
    expect(failed.getAttribute('role')).toBe('alert')
    expect(failed.textContent).toContain('the approval store is not answering')
    expect(row('run_test_2')!.getAttribute('data-state')).toBe('pending')
    f.on(resumeKey('run_test_1'), resume(required(approval('run_test_1'))))
    const release = f.hold(resumeKey('run_test_1'))
    await twice(button('Try again', broken)!)
    expect(lookups(f, 'run_test_1')).toBe(2)
    await land(release)
    expect(row('run_test_1')!.getAttribute('data-state')).toBe('pending')
    expect(f.count(RUNS)).toBe(1)
    expect(lookups(f, 'run_test_2')).toBe(1)
  })

  test('a 2xx to a lookup is reported as a failure, never as an approval', async () => {
    const f = fake({ [RUNS]: ok({ data: [run('run_test_1')] }), [resumeKey('run_test_1')]: ok({ resumed: true, decision: 'approved', approval: 'appr_run_test_1' }) })
    await draw(f)
    expect(row('run_test_1')!.getAttribute('data-state')).toBe('failed')
    expect(notices('done')).toEqual([])
  })
})

// ── Deciding ────────────────────────────────────────────────────────────────

describe('deciding', () => {
  test('Approve presents the id and digest that were shown, with no decision parameter', async () => {
    const f = one({}, decided('appr_run_test_1', 'approved'))
    await draw(f)
    const { dialog, go } = await ask('run_test_1', 'Approve')
    expect(dialog.getAttribute('role')).toBe('alertdialog')
    expect(dialog.textContent).toContain('Approve this request?')
    expect(dialog.textContent).toContain('core.wait_for_approval')
    expect(dialog.textContent).toContain('flows/flow_test_1/runs/run_test_1/steps/step_approve_test')
    expect(dialog.textContent).toContain(DIGEST)
    expect(decisions(f)).toEqual([])
    f.on(RUNS, ok({ data: [run('run_test_1', 'RUNNING')] }))
    await tap(go)
    await land()
    expect(decisions(f)).toEqual([`POST /v1/auto/runs/run_test_1/resume?approval=appr_run_test_1&digest=${DIGEST}`])
    const done = notices('done')
    expect(done.length).toBe(1)
    expect(done[0].getAttribute('role')).toBe('status')
    expect(done[0].textContent).toContain('Approved. The run was released to continue.')
    expect(done[0].textContent).toContain('run_test_1')
    // The card is gone, and the list was read again.
    expect(row('run_test_1')).toBeNull()
    expect(f.count(RUNS)).toBe(2)
    expect(button('Approve')).toBeNull()
  })

  test('Deny presents the same id and digest with decision=deny', async () => {
    const f = one({}, decided('appr_run_test_1', 'denied'))
    await draw(f)
    const { dialog, go } = await ask('run_test_1', 'Deny')
    expect(dialog.textContent).toContain('Deny this request?')
    f.on(RUNS, ok({ data: [run('run_test_1', 'FAILED')] }))
    await tap(go)
    await land()
    expect(decisions(f)).toEqual([`POST /v1/auto/runs/run_test_1/resume?approval=appr_run_test_1&digest=${DIGEST}&decision=deny`])
    expect(notices('done')[0].textContent).toContain('Denied. The run was not released.')
    expect(f.count(RUNS)).toBe(2)
  })

  test('the notice is the platform\'s word, not the button that was pressed', async () => {
    const f = one({}, decided('appr_run_test_1', 'denied'))
    await draw(f)
    const { go } = await ask('run_test_1', 'Approve')
    await tap(go)
    await land()
    expect(notices('done')[0].textContent).toContain('Denied')
    expect(notices('done')[0].textContent).not.toContain('Approved')
  })

  test('a 2xx that names no decision is a failure, and the card stays', async () => {
    const f = one({}, ok({ resumed: true }))
    await draw(f)
    const { go } = await ask('run_test_1', 'Approve')
    await tap(go)
    await land()
    expect(notices('done')).toEqual([])
    expect(notices('error')[0].textContent).toContain('cannot read')
    expect(button('Approve', row('run_test_1')!)).not.toBeNull()
  })

  test('the note travels as the body, and no note sends no body', async () => {
    const bodies: unknown[] = []
    const f = fake({
      [RUNS]: ok({ data: [run('run_test_1'), run('run_test_2')] }),
      [resumeKey('run_test_1')]: resume(required(approval('run_test_1')), (call) => {
        bodies.push(call.body)
        return decided('appr_run_test_1', 'approved')
      }),
      [resumeKey('run_test_2')]: resume(required(approval('run_test_2')), (call) => {
        bodies.push(call.body)
        return decided('appr_run_test_2', 'approved')
      }),
    })
    await draw(f)
    const field = row('run_test_1')!.querySelector('textarea')!
    const label = document.querySelector(`label[for="${field.id}"]`)!
    expect(label.textContent).toBe('Note for the steps after this approval')
    expect(slot('flow-ops-inbox-note-count', row('run_test_1')!)!.textContent).toContain('0 of 2000')
    const written = '  note_test: checked against the synthetic ledger  '
    await type(field, written)
    expect(slot('flow-ops-inbox-note-count', row('run_test_1')!)!.textContent).toContain(`${written.length} of 2000`)
    await tap((await ask('run_test_1', 'Approve')).go)
    await land()
    expect(bodies).toEqual(['note_test: checked against the synthetic ledger'])
    await tap((await ask('run_test_2', 'Approve')).go)
    await land()
    expect(bodies).toEqual(['note_test: checked against the synthetic ledger', undefined])
  })

  test('a note is held to 2000 characters, and the counter says so', async () => {
    const bodies: unknown[] = []
    const f = one({}, (call) => {
      bodies.push(call.body)
      return decided('appr_run_test_1', 'approved')
    })
    await draw(f)
    const field = row('run_test_1')!.querySelector('textarea')!
    expect(field.getAttribute('maxlength')).toBe('2000')
    await type(field, 'n'.repeat(2100))
    expect(slot('flow-ops-inbox-note-count', row('run_test_1')!)!.textContent).toContain('2000 of 2000')
    await tap((await ask('run_test_1', 'Approve')).go)
    await land()
    expect((bodies[0] as string).length).toBe(2000)
  })

  test('Cancel on the confirm sends no decision and changes nothing', async () => {
    const f = one({}, decided('appr_run_test_1', 'approved'))
    await draw(f)
    const { cancel } = await ask('run_test_1', 'Deny')
    await tap(cancel)
    await land()
    expect(decisions(f)).toEqual([])
    expect(notices('done')).toEqual([])
    expect(row('run_test_1')!.getAttribute('data-state')).toBe('pending')
    expect(f.count(RUNS)).toBe(1)
  })

  test('a double press sends one decision, and every decision control waits while it is in flight', async () => {
    const f = fake({
      [RUNS]: ok({ data: [run('run_test_1'), run('run_test_2')] }),
      [resumeKey('run_test_1')]: resume(required(approval('run_test_1')), decided('appr_run_test_1', 'approved')),
      [resumeKey('run_test_2')]: resume(required(approval('run_test_2')), decided('appr_run_test_2', 'approved')),
    })
    await draw(f)
    // Two presses on Approve open one confirm and decide nothing.
    await twice(button('Approve', row('run_test_1')!)!)
    expect(document.querySelectorAll('[data-slot="flow-ops-inbox-confirm"]').length).toBe(1)
    expect(decisions(f)).toEqual([])
    const release = f.hold(resumeKey('run_test_1'))
    await twice(slot('flow-ops-inbox-confirm-go')!)
    expect(decisions(f).length).toBe(1)
    for (const id of ['run_test_1', 'run_test_2']) {
      expect(off(button('Approve', row(id)!))).toBe(true)
      expect(off(button('Deny', row(id)!))).toBe(true)
    }
    expect(off(button('Refresh'))).toBe(true)
    expect(row('run_test_1')!.textContent).toContain('Approving')
    // Pressing the waiting controls sends nothing more.
    await tap(button('Approve', row('run_test_2')!)!)
    await tap(button('Deny', row('run_test_1')!)!)
    expect(decisions(f).length).toBe(1)
    expect(notices('done')).toEqual([])
    f.on(RUNS, ok({ data: [run('run_test_1', 'RUNNING'), run('run_test_2')] }))
    await land(release)
    expect(decisions(f).length).toBe(1)
    expect(notices('done').length).toBe(1)
    expect(off(button('Approve', row('run_test_2')!))).toBe(false)
  })

  test('a 409 shows the platform\'s sentence, reads that run again, and never says Approved', async () => {
    const f = one({}, refuse(409, 'this approval was decided or lapsed first'))
    await draw(f)
    const { go } = await ask('run_test_1', 'Approve')
    f.on(resumeKey('run_test_1'), resume(refuse(409, 'this run\'s approval is already denied'), refuse(409, 'this approval was decided or lapsed first')))
    await tap(go)
    await land()
    expect(decisions(f).length).toBe(1)
    expect(notices('done')).toEqual([])
    expect(slot('flow-ops-inbox')!.textContent).not.toContain('Approved')
    const after = row('run_test_1')!
    const alert = notices('error')[0]
    expect(alert.getAttribute('role')).toBe('alert')
    expect(alert.textContent).toContain('this approval was decided or lapsed first')
    expect(after.contains(alert)).toBe(true)
    // That run was asked again, and its row is what the platform now says.
    expect(lookups(f, 'run_test_1')).toBe(2)
    expect(after.getAttribute('data-state')).toBe('none')
    expect(after.textContent).toContain('this run\'s approval is already denied')
    expect(button('Approve', after)).toBeNull()
    expect(f.count(RUNS)).toBe(1)
  })

  test('a 409 on a digest that no longer matches keeps the card when the approval is still open', async () => {
    const f = one({}, refuse(409, 'the digest is not that of this approval\'s operation, target and parameters'))
    await draw(f)
    await tap((await ask('run_test_1', 'Approve')).go)
    await land()
    const card = row('run_test_1')!
    expect(card.getAttribute('data-state')).toBe('pending')
    expect(notices('error')[0].textContent).toContain('the digest is not that of this approval')
    expect(notices('done')).toEqual([])
    expect(off(button('Approve', card))).toBe(false)
  })

  test('a 410 marks the approval expired with the platform\'s sentence and takes the controls away', async () => {
    const f = one({}, refuse(410, 'this approval expired'))
    await draw(f)
    await tap((await ask('run_test_1', 'Approve')).go)
    await land()
    const card = row('run_test_1')!
    expect(slot('flow-ops-inbox-mark', card)!.textContent).toBe('Expired')
    expect(notices('error')[0].textContent).toContain('this approval expired')
    expect(button('Approve', card)).toBeNull()
    expect(button('Deny', card)).toBeNull()
    expect(notices('done')).toEqual([])
    expect(decisions(f).length).toBe(1)
  })

  test('a 403 to a decision turns the card into a row that says why', async () => {
    const f = one({}, refuse(403, 'this approval is for user_test_other alone'))
    await draw(f)
    await tap((await ask('run_test_1', 'Deny')).go)
    await land()
    const refused = row('run_test_1')!
    expect(refused.getAttribute('data-state')).toBe('forbidden')
    expect(refused.textContent).toContain('You cannot decide this one')
    expect(refused.textContent).toContain('this approval is for user_test_other alone')
    expect(button('Approve', refused)).toBeNull()
    expect(notices('done')).toEqual([])
  })

  test('a 404 to a decision says the run is not visible, and counts it', async () => {
    const f = one({}, refuse(404, 'run not found'))
    await draw(f)
    await tap((await ask('run_test_1', 'Approve')).go)
    await land()
    expect(row('run_test_1')).toBeNull()
    expect(notices('done')).toEqual([])
    expect(notices('error')[0].textContent).toContain('not visible to you')
    expect(slot('flow-ops-inbox-hidden')!.textContent).toContain('not visible to you: 1.')
  })

  test('a failed decision shows the platform\'s sentence and leaves the card as it was', async () => {
    const f = one({ params: PARAMS }, refuse(500, 'decide approval: the store is read-only'))
    await draw(f)
    const before = slot('flow-ops-inbox-facts', row('run_test_1')!)!.textContent
    await tap((await ask('run_test_1', 'Approve')).go)
    await land()
    const card = row('run_test_1')!
    expect(card.getAttribute('data-state')).toBe('pending')
    expect(notices('error')[0].textContent).toContain('decide approval: the store is read-only')
    expect(notices('done')).toEqual([])
    expect(slot('flow-ops-inbox-facts', card)!.textContent).toBe(before)
    expect(off(button('Approve', card))).toBe(false)
    expect(off(button('Deny', card))).toBe(false)
    expect(f.count(RUNS)).toBe(1)
    expect(lookups(f, 'run_test_1')).toBe(1)
  })

  test('a decision the platform never answered is a failure, not a success', async () => {
    const f = one({}, down)
    await draw(f)
    await tap((await ask('run_test_1', 'Approve')).go)
    await land()
    expect(notices('error')[0].textContent).toContain('did not answer')
    expect(notices('done')).toEqual([])
    expect(button('Approve', row('run_test_1')!)).not.toBeNull()
  })

  test('keyboard: Enter on Approve opens the confirm, Enter on the confirm decides once', async () => {
    const f = one({}, decided('appr_run_test_1', 'approved'))
    await draw(f)
    const approve = button('Approve', row('run_test_1')!)!
    expect(approve.tagName).toBe('BUTTON')
    approve.focus()
    expect(document.activeElement).toBe(approve)
    await press('Enter')
    const dialog = slot('flow-ops-inbox-confirm')!
    expect(dialog.getAttribute('role')).toBe('alertdialog')
    expect(decisions(f)).toEqual([])
    const go = slot('flow-ops-inbox-confirm-go')!
    expect(go.tagName).toBe('BUTTON')
    go.focus()
    expect(document.activeElement).toBe(go)
    f.on(RUNS, ok({ data: [] }))
    await press('Enter')
    await land()
    expect(decisions(f)).toEqual([`POST /v1/auto/runs/run_test_1/resume?approval=appr_run_test_1&digest=${DIGEST}`])
    expect(notices('done')[0].textContent).toContain('Approved')
    // The answer takes focus, since the card it was made on is gone.
    expect(slot('flow-ops-inbox-results')!.contains(document.activeElement)).toBe(true)
  })

  test('keyboard: Escape leaves the confirm without deciding', async () => {
    const f = one({}, decided('appr_run_test_1', 'approved'))
    await draw(f)
    button('Deny', row('run_test_1')!)!.focus()
    await press('Enter')
    expect(slot('flow-ops-inbox-confirm')).not.toBeNull()
    await press('Escape')
    await land()
    expect(decisions(f)).toEqual([])
    expect(row('run_test_1')!.getAttribute('data-state')).toBe('pending')
  })
})

// ── What the platform cannot serve, themes, motion ──────────────────────────

describe('unavailable, themes and motion', () => {
  test('the missing approval list is drawn once as unavailable, in every state, and is not a button', async () => {
    const f = one()
    const release = f.hold(RUNS)
    await draw(f)
    expect(document.querySelectorAll('[data-slot="flow-ops-unavailable-approvalList"]').length).toBe(1)
    await land(release)
    const notes = document.querySelectorAll<HTMLElement>('[data-slot="flow-ops-unavailable-approvalList"]')
    expect(notes.length).toBe(1)
    expect(notes[0].getAttribute('role')).toBe('note')
    expect(notes[0].textContent).toContain(GAPS.approvalList.reason)
    expect(notes[0].textContent).toContain(GAPS.approvalList.issue)
    expect(notes[0].querySelector('button, [role="button"]')).toBeNull()
    expect(button(GAPS.approvalList.control)).toBeNull()
    expect(button(GAPS.approvalParams.control)).toBeNull()
    // The screen says how the inbox is assembled.
    expect(slot('flow-ops-inbox')!.textContent).toContain('asking each waiting run among the latest 100 runs')
  })

  for (const theme of ['light', 'dark'] as const)
    test(`the ready inbox draws in the ${theme} theme`, async () => {
      const f = fake({
        [RUNS]: ok({ data: [run('run_test_1'), run('run_test_2'), run('run_test_3'), run('run_test_4')] }),
        [resumeKey('run_test_1')]: resume(required(approval('run_test_1', { params: PARAMS }))),
        [resumeKey('run_test_2')]: refuse(403, 'the requester cannot approve its own request'),
        [resumeKey('run_test_3')]: refuse(409, 'this run is not waiting for an approval'),
        [resumeKey('run_test_4')]: refuse(404, 'run not found'),
      })
      await draw(f, {}, theme)
      expect([...document.querySelectorAll('[data-slot="flow-ops-inbox-row"]')].map((el) => el.getAttribute('data-state'))).toEqual(['pending', 'forbidden', 'none'])
      expect(button('Approve', row('run_test_1')!)).not.toBeNull()
      expect(button('Deny', row('run_test_1')!)).not.toBeNull()
      expect(slot('flow-ops-inbox-hidden')).not.toBeNull()
      // State is a word beside its icon, never colour alone.
      expect(slot('flow-ops-inbox-mark', row('run_test_1')!)!.textContent).toBe('Waiting for a decision')
      expect(slot('flow-ops-inbox-mark', row('run_test_1')!)!.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    })

  test('with motion reduced nothing on the screen turns, loading or ready or deciding', async () => {
    const restore = motion(true)
    const f = one({}, decided('appr_run_test_1', 'approved'))
    const release = f.hold(RUNS)
    await draw(f)
    expect(slot('flow-ops-loading')).not.toBeNull()
    expect(document.querySelector('.animate-spin')).toBeNull()
    await land(release)
    expect(document.querySelector('.animate-spin')).toBeNull()
    const held = f.hold(resumeKey('run_test_1'))
    await tap((await ask('run_test_1', 'Approve')).go)
    expect(row('run_test_1')!.textContent).toContain('Approving')
    expect(document.querySelector('.animate-spin')).toBeNull()
    await land(held)
    restore()
  })
})
