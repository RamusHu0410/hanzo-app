// The Flow operations contract: what is asked of the platform, and how its answers are read.
import { describe, expect, test } from 'vitest'
import { diffVersions, flowClient, GAPS, outcome, problem, settled, TRACED_SCHEMA, type FlowVersion, type Outcome } from './contract'
import { down, fake, ok, refuse } from './ops/testkit'

const version = (id: string, chain: unknown): unknown => ({ id, flowId: 'flow_test_1', displayName: `Version ${id}`, state: 'DRAFT', valid: true, schemaVersion: '21', created: 1765400000000, updated: 1765400100000, trigger: chain })
const trigger = (input: Record<string, unknown>, nextAction?: unknown) => ({ name: 'trigger', type: 'PIECE_TRIGGER', displayName: 'Every hour', valid: true, strategy: 'POLLING', settings: { pieceName: 'schedule', pieceVersion: '0.1.0', triggerName: 'every_hour', input }, ...(nextAction ? { nextAction } : {}) })
const action = (name: string, input: Record<string, unknown>, nextAction?: unknown) => ({ name, type: 'PIECE', displayName: `Step ${name}`, valid: true, settings: { pieceName: 'http', actionName: 'send_request', input }, ...(nextAction ? { nextAction } : {}) })

describe('reading runs', () => {
  test('every status the engine emits has one meaning, and a status it does not know is unknown', () => {
    const said: Record<string, Outcome> = { QUEUED: 'queued', RUNNING: 'running', PAUSED: 'waiting', SUCCEEDED: 'succeeded', FAILED: 'failed', CANCELED: 'canceled', TIMEOUT: 'timed_out', SKIPPED: 'skipped', REFUSED: 'refused' }
    for (const [status, means] of Object.entries(said)) expect(outcome(status)).toBe(means)
    expect(outcome('MEMORY_LIMIT_EXCEEDED')).toBe('unknown')
    expect(outcome('')).toBe('unknown')
    expect(outcome('succeeded')).toBe('unknown')
  })

  test('an unknown, running, queued or waiting run is not settled', () => {
    for (const o of ['unknown', 'running', 'queued', 'waiting'] as const) expect(settled(o)).toBe(false)
    for (const o of ['succeeded', 'failed', 'canceled', 'timed_out', 'skipped', 'refused'] as const) expect(settled(o)).toBe(true)
  })

  test('a time the server sent as 0 is absent, not the epoch', async () => {
    const f = fake({ 'GET /v1/auto/runs': ok({ data: [{ id: 'run_test_1', flowId: 'flow_test_1', flowVersionId: 'ver_1', status: 'RUNNING', startTime: 1765400000000, finishTime: 0, created: 1765400000000, updated: 1765400000000 }, { status: 'FAILED' }] }) })
    const got = await flowClient(f.send).runs({ flowId: 'flow_test_1', limit: 100 })
    expect(got.ok && got.data).toEqual([{ id: 'run_test_1', flowId: 'flow_test_1', flowVersionId: 'ver_1', status: 'RUNNING', startTime: 1765400000000, finishTime: null, created: 1765400000000, updated: 1765400000000 }])
    expect(f.calls).toEqual(['GET /v1/auto/runs?flowId=flow_test_1&limit=100'])
  })
})

describe('refusals', () => {
  test('a problem document and the older envelope both read as the platform\'s sentence', () => {
    expect(problem(refuse(409, 'this approval was already approved', 'conflict'))).toEqual({ status: 409, code: 'conflict', detail: 'this approval was already approved' })
    expect(problem({ status: 428, body: { error: 'approval_required', msg: 'present this approval' } })).toEqual({ status: 428, code: 'approval_required', detail: 'present this approval' })
    expect(problem({ status: 502, body: 'bad gateway' })).toEqual({ status: 502, code: '', detail: 'bad gateway' })
    expect(problem(down)).toEqual({ status: 0, code: '', detail: '' })
  })

  test('no answer is a failure, and a 2xx that is not the thing asked for is a failure too', async () => {
    const f = fake({ 'GET /v1/auto/flows': down, 'GET /v1/auto/flows/flow_test_1': ok({ nothing: true }), 'POST /v1/auto/flows/flow_test_1/run': ok({}, 201) })
    const c = flowClient(f.send)
    expect(await c.flows()).toEqual({ ok: false, problem: { status: 0, code: '', detail: '' } })
    expect(await c.flow('flow_test_1')).toEqual({ ok: false, problem: { status: 200, code: 'malformed_answer', detail: '' } })
    expect((await c.startRun('flow_test_1')).ok).toBe(false)
  })
})

describe('flows and versions', () => {
  test('a version\'s chain of actions is read flat, in order', async () => {
    const f = fake({ 'GET /v1/auto/flows/flow_test_1': ok({ id: 'flow_test_1', projectId: 'org_test', status: 'ENABLED', publishedVersionId: 'v2', created: 1, updated: 2, version: version('v2', trigger({ cron: '0 * * * *' }, action('step_1', { url: 'https://example.test/a' }, action('step_2', { url: 'https://example.test/b' })))) }) })
    const got = await flowClient(f.send).flow('flow_test_1')
    expect(got.ok).toBe(true)
    expect(got.data.status).toBe('ENABLED')
    expect(got.data.version.trigger.settings).toEqual({ connector: 'schedule', connectorVersion: '0.1.0', actionName: '', triggerName: 'every_hour', input: { cron: '0 * * * *' } })
    expect(got.data.version.actions.map((a) => a.name)).toEqual(['step_1', 'step_2'])
  })

  test('publish pins a version, and the empty id clears the pin', async () => {
    const bodies: unknown[] = []
    const f = fake({ 'PATCH /v1/auto/flows/flow_test_1': (call) => (bodies.push(call.body), ok({ id: 'flow_test_1', status: 'ENABLED', publishedVersionId: (call.body as { publishedVersionId: string }).publishedVersionId })) })
    const c = flowClient(f.send)
    expect((await c.publish('flow_test_1', 'v2')).data.publishedVersionId).toBe('v2')
    expect((await c.publish('flow_test_1', '')).data.publishedVersionId).toBe('')
    expect(bodies).toEqual([{ publishedVersionId: 'v2' }, { publishedVersionId: '' }])
  })

  test('a trigger change is one UPDATE_TRIGGER operation that names no next action, so the server keeps the chain', async () => {
    let sent: unknown
    const f = fake({ 'POST /v1/auto/flows/flow_test_1/operations': (call) => ((sent = call.body), ok(version('v3', trigger({ cron: '*/5 * * * *' })))) })
    const got = await flowClient(f.send).setTrigger('flow_test_1', { name: 'trigger', displayName: 'Every five minutes', connector: 'schedule', connectorVersion: '0.1.0', triggerName: 'cron', strategy: 'POLLING', input: { cron: '*/5 * * * *' } })
    expect(got.ok).toBe(true)
    expect(sent).toEqual({ type: 'UPDATE_TRIGGER', request: { name: 'trigger', type: 'PIECE_TRIGGER', displayName: 'Every five minutes', valid: true, strategy: 'POLLING', settings: { pieceName: 'schedule', pieceVersion: '0.1.0', triggerName: 'cron', input: { cron: '*/5 * * * *' } } } })
    expect(f.calls).toEqual(['POST /v1/auto/flows/flow_test_1/operations'])
  })

  test('ids are escaped into the path', async () => {
    const f = fake({})
    await flowClient(f.send).enable('a/b c')
    expect(f.calls).toEqual(['POST /v1/auto/flows/a%2Fb%20c/enable'])
  })
})

describe('installing a starter', () => {
  test('creates the automation off, asking before it changes anything, from Flow', async () => {
    let sent: unknown
    const f = fake({ 'POST /v1/auto/automations': (call) => ((sent = call.body), ok({ id: 'flow_test_9', name: 'Daily briefing', instructions: 'Summarize.', enabled: false, draft: false, source: 'workflow', permissions: 'ask' }, 201)) })
    const got = await flowClient(f.send).install({ key: 'briefing', name: 'Daily briefing', description: '', icon: '', instructions: 'Summarize.', schedule: { kind: 'weekdays', at: '08:00', day: '', cron: '', tz: 'UTC' } })
    expect(sent).toEqual({ name: 'Daily briefing', instructions: 'Summarize.', source: 'workflow', permissions: 'ask', enabled: false, schedule: { kind: 'weekdays', at: '08:00', tz: 'UTC' } })
    expect(got.data.enabled).toBe(false)
  })
})

describe('approvals', () => {
  const pending = { id: 'apr_test_1', runId: 'run_test_1', step: 'approve', operation: 'notify.send', target: 'sms', paramsDigest: 'abc123', policyVersion: 1, status: 'pending', created: 1765400000000, expiresAt: 1765486400000 }

  test('asking a waiting run for its approval decides nothing and reads the 428', async () => {
    const f = fake({ 'POST /v1/auto/runs/run_test_1/resume': { status: 428, body: { error: 'approval_required', msg: 'present this approval', approval: pending } } })
    const got = await flowClient(f.send).approval('run_test_1')
    expect(got.state).toBe('pending')
    if (got.state !== 'pending') return
    expect(got.approval.paramsDigest).toBe('abc123')
    expect(got.approval.params).toBeUndefined()
    expect(got.approval.approver).toBe('')
    expect(f.calls).toEqual(['POST /v1/auto/runs/run_test_1/resume'])
  })

  test('parameters the server sent are kept verbatim', async () => {
    const f = fake({ 'POST /v1/auto/runs/run_test_1/resume': { status: 428, body: { approval: { ...pending, params: { input: { to: '+15550100' }, then: [] } } } } })
    const got = await flowClient(f.send).approval('run_test_1')
    expect(got.state === 'pending' && got.approval.params).toEqual({ input: { to: '+15550100' }, then: [] })
  })

  test('each refusal of a lookup has its own meaning', async () => {
    const at = (answer: { status: number; body: unknown }) => flowClient(fake({ 'POST /v1/auto/runs/r/resume': answer }).send).approval('r')
    expect(await at(refuse(409, 'this run is not waiting for an approval'))).toEqual({ state: 'none', detail: 'this run is not waiting for an approval' })
    expect(await at(refuse(403, 'the requester may not decide'))).toEqual({ state: 'forbidden', detail: 'the requester may not decide' })
    expect(await at(refuse(404, 'run not found'))).toEqual({ state: 'hidden' })
    expect((await at(down)).state).toBe('failed')
    // A read that came back 2xx would mean something was decided without being asked: never read as fine.
    expect((await at(ok({ resumed: true, decision: 'approved' }))).state).toBe('failed')
  })

  test('approve presents the id and digest shown; deny adds the decision; the note is the body', async () => {
    const seen: { query: unknown; body: unknown }[] = []
    const f = fake({ 'POST /v1/auto/runs/run_test_1/resume': (call) => (seen.push({ query: call.query, body: call.body }), ok({ resumed: call.query?.decision !== 'deny', decision: call.query?.decision === 'deny' ? 'denied' : 'approved', approval: 'apr_test_1' })) })
    const c = flowClient(f.send)
    expect(await c.decide('run_test_1', { id: 'apr_test_1', paramsDigest: 'abc123' }, 'approve')).toEqual({ state: 'decided', decision: 'approved', resumed: true, approval: 'apr_test_1' })
    expect(await c.decide('run_test_1', { id: 'apr_test_1', paramsDigest: 'abc123' }, 'deny', '  wrong number  ')).toEqual({ state: 'decided', decision: 'denied', resumed: false, approval: 'apr_test_1' })
    expect(seen).toEqual([
      { query: { approval: 'apr_test_1', digest: 'abc123', decision: undefined }, body: undefined },
      { query: { approval: 'apr_test_1', digest: 'abc123', decision: 'deny' }, body: 'wrong number' },
    ])
    expect(f.calls).toEqual(['POST /v1/auto/runs/run_test_1/resume?approval=apr_test_1&digest=abc123', 'POST /v1/auto/runs/run_test_1/resume?approval=apr_test_1&digest=abc123&decision=deny'])
  })

  test('a decision is only what the server says it is', async () => {
    const at = (answer: { status: number; body: unknown }) => flowClient(fake({ 'POST /v1/auto/runs/r/resume': answer }).send).decide('r', { id: 'a', paramsDigest: 'd' }, 'approve')
    expect(await at(refuse(409, 'this approval was decided or lapsed first'))).toEqual({ state: 'conflict', detail: 'this approval was decided or lapsed first' })
    expect(await at(refuse(410, 'this approval expired'))).toEqual({ state: 'expired', detail: 'this approval expired' })
    expect(await at(refuse(403, 'this approval is for someone else alone'))).toEqual({ state: 'forbidden', detail: 'this approval is for someone else alone' })
    expect(await at(refuse(404, 'run not found'))).toEqual({ state: 'hidden' })
    expect((await at(ok({}))).state).toBe('failed')
    expect((await at(down)).state).toBe('failed')
  })
})

describe('the canvas', () => {
  test('a workflow is traced only when it carries the native schema', async () => {
    const f = fake({ 'GET /v1/flow/workflows': ok({ items: [{ id: 'wf_1', name: 'Native', data: { schema: TRACED_SCHEMA, nodes: [] }, updated_at: '2026-12-10T00:00:00Z' }, { id: 'wf_2', name: 'Legacy', data: { nodes: [] } }], total: 2 }) })
    const got = await flowClient(f.send).canvasWorkflows()
    expect(got.data.map((w) => [w.id, w.traced])).toEqual([['wf_1', true], ['wf_2', false]])
  })

  test('a run\'s steps are read in the order the server sent them', async () => {
    const f = fake({ 'GET /v1/flow/runs': ok({ engine: 'hanzo-flow-go', schema: TRACED_SCHEMA, vertex_builds: {}, runs: [{ run_id: 'r1', workflow_id: 'wf_1', session_id: 's1', status: 'failed', engine: 'hanzo-flow-go', steps: [{ id: 'n1', kind: 'trigger', label: 'Start', status: 'completed', latencyMs: 2 }, { id: 'n2', kind: 'http', status: 'failed', latencyMs: 310, error: 'upstream answered 500' }], outputs: [], totalLatencyMs: 312, startedAt: '2026-12-10T10:00:00Z', completedAt: '2026-12-10T10:00:01Z' }] }) })
    const got = await flowClient(f.send).canvasRuns('wf_1')
    expect(f.calls).toEqual(['GET /v1/flow/runs?workflow=wf_1'])
    expect(got.data[0].steps.map((s) => [s.id, s.status, s.error])).toEqual([['n1', 'completed', ''], ['n2', 'failed', 'upstream answered 500']])
  })

  test('a legacy workflow\'s answer carries no runs, and reads as none', async () => {
    const f = fake({ 'GET /v1/flow/runs': ok({ vertex_builds: { a: [] } }) })
    expect((await flowClient(f.send).canvasRuns('wf_2')).data).toEqual([])
  })
})

describe('costs and audit', () => {
  test('a job with no recorded cost has none, not zero', async () => {
    const f = fake({ 'GET /v1/auto/jobs': ok({ data: [{ id: 'run_1', product: 'workflow', state: 'succeeded', cost: 42 }, { id: 'run_2', product: 'workflow', state: 'failed' }] }) })
    const got = await flowClient(f.send).jobs({ product: 'workflow', limit: 100 })
    expect(got.data.map((j) => j.cost)).toEqual([42, null])
    expect(f.calls).toEqual(['GET /v1/auto/jobs?product=workflow&limit=100'])
  })

  test('the audit filter travels as the server names it, and a deployment with no trail says 501', async () => {
    const f = fake({ 'GET /v1/audit': ok({ status: 'ok', msg: '', total: 1, data: [{ seq: 7, time: '2026-12-10T10:00:00.000000001Z', action: 'automations.run.approval.approved', resourceId: 'run_test_1', result: 'ok', status: 200, sub: 'user_test', hash: 'h7', prevHash: 'h6', act: { sub: 'op_test', owner: 'hanzo', name: 'support' } }] }) })
    const c = flowClient(f.send)
    const got = await c.audit({ action: 'automations.run.approval.approved', resourceId: 'run_test_1', pageSize: 50, page: 2 })
    expect(f.calls).toEqual(['GET /v1/audit?action=automations.run.approval.approved&resourceId=run_test_1&pageSize=50&p=2'])
    expect(got.data.total).toBe(1)
    expect(got.data.events[0]).toMatchObject({ seq: 7, action: 'automations.run.approval.approved', result: 'ok', hash: 'h7', prevHash: 'h6', act: { sub: 'op_test', owner: 'hanzo', name: 'support' }, home: '' })
    f.on('GET /v1/audit', refuse(501, 'no audit store on this deployment'))
    expect(await c.audit()).toEqual({ ok: false, problem: { status: 501, code: '', detail: 'no audit store on this deployment' } })
  })
})

describe('comparing versions', () => {
  const read = async (raw: unknown): Promise<FlowVersion> => (await flowClient(fake({ 'GET /v1/auto/flows/f/versions': ok({ data: [raw] }) }).send).versions('f')).data[0]

  test('names what was added, removed and changed, and what stayed', async () => {
    const before = await read(version('v1', trigger({ cron: '0 * * * *' }, action('step_1', { url: 'https://example.test/a' }, action('step_2', { url: 'https://example.test/b' })))))
    const after = await read(version('v2', trigger({ cron: '0 * * * *' }, action('step_1', { url: 'https://example.test/changed', retries: 2 }, action('step_3', { url: 'https://example.test/c' })))))
    const diff = diffVersions(before, after)
    expect(diff.map((d) => [d.name, d.change])).toEqual([['trigger', 'same'], ['step_1', 'changed'], ['step_3', 'added'], ['step_2', 'removed']])
    expect(diff[1].fields).toEqual([
      { field: 'input.retries', before: '', after: '2' },
      { field: 'input.url', before: 'https://example.test/a', after: 'https://example.test/changed' },
    ])
  })

  test('a version compared with itself has no change', async () => {
    const v = await read(version('v1', trigger({ cron: '0 * * * *' }, action('step_1', { nested: { a: [1, 2] } }))))
    expect(diffVersions(v, v).every((d) => d.change === 'same')).toBe(true)
  })
})

describe('the gap ledger', () => {
  test('names an owner and a cloud issue for every control the platform cannot serve', () => {
    for (const [id, gap] of Object.entries(GAPS)) {
      expect(gap.issue, id).toMatch(/^hanzo-inc\/cloud#(1108|1109|1116|1126)$/)
      expect(gap.owner, id).toBe('zeekay')
      expect(gap.reason, id).not.toMatch(/TODO|coming soon|placeholder/i)
    }
  })
})

describe('the gap ledger is drawn', () => {
  // A gap no screen draws is a promise nobody can see; a drawn id with no gap would not compile.
  test('every gap is shown as unavailable by at least one screen', async () => {
    const { readdirSync, readFileSync } = await import('node:fs')
    const dir = new URL('./ops/', import.meta.url)
    const screens = readdirSync(dir)
      .filter((f) => f.endsWith('.tsx') && !f.includes('.test.'))
      .map((f) => readFileSync(new URL(f, dir), 'utf8'))
      .join('\n')
    for (const id of Object.keys(GAPS)) expect(screens, id).toMatch(new RegExp(`gap(=|: )["'{]*${id}\\b`))
  })
})
