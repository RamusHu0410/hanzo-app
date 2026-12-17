/**
 * FLOW OPERATIONS — the wire, once.
 *
 * Every screen under `flow/ops` reads and writes through this module and through
 * nothing else. It holds three things:
 *
 *   1. the shapes Hanzo Cloud answers with, read off the wire defensively (a field
 *      the server did not send is absent here, never invented);
 *   2. one function per operation the platform serves today;
 *   3. `GAPS` — every control a screen draws that the platform cannot serve yet,
 *      with the reason a person reads and the backend issue that owns it.
 *
 * TWO SERVICES, NOT YET ONE (hanzo-inc/cloud#1108). A flow's durable life — its
 * versions, its trigger, enable and pause, durable runs, the approval a run waits
 * on — is `/v1/auto`. The canvas a flow is drawn on, and the step-by-step trace of
 * a canvas run, is `/v1/flow`, whose traces live in the server's memory: bounded
 * to 50 a workflow and gone on a restart. Nothing here hides that seam; the
 * screens name it where a person meets it.
 *
 * Nothing in this module runs a flow. A run is asked of the server, and what the
 * server answers is what a screen shows.
 *
 * Source of the shapes: hanzo-inc/cloud `openapi.yaml` and hanzoai/cloud
 * `apps/auto` (types.go, approval.go, approval_http.go, job.go), `apps/flow`
 * (flow.go, dag.go), `apps/provider`, `apps/auditlog`.
 */

import { phrase } from '@hanzo/i18n'
import { api } from '../lib/api'
import { flowHeaders } from './api'

// ── Transport ───────────────────────────────────────────────────────────────

export interface Call {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  /** A path under the gateway, e.g. `/v1/auto/flows`. */
  path: string
  query?: Readonly<Record<string, string | number | undefined>>
  /** Sent as JSON when present. */
  body?: unknown
  signal?: AbortSignal
}

/** What came back: the status and the parsed body (text when it was not JSON). Status 0 is no answer at all. */
export interface Answer {
  status: number
  body: unknown
}

/** The one way a screen reaches the platform. A test passes its own. */
export type Send = (call: Call) => Promise<Answer>

/** The app's transport: the gateway in scope, the reader's own IAM bearer and org. */
export const send: Send = async ({ method = 'GET', path, query, body, signal }) => {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== '') search.set(k, String(v))
  const qs = search.toString()
  let res: Response
  try {
    res = await fetch(`${api()}${path}${qs ? `?${qs}` : ''}`, {
      method,
      headers: flowHeaders(body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (err) {
    if ((err as { name?: string } | null)?.name === 'AbortError') throw err
    return { status: 0, body: null }
  }
  const text = await res.text().catch(() => '')
  if (!text) return { status: res.status, body: null }
  try {
    return { status: res.status, body: JSON.parse(text) as unknown }
  } catch {
    return { status: res.status, body: text }
  }
}

/** Why a call did not do what was asked, in the platform's own words where it gave any. */
export interface Problem {
  /** The HTTP status; 0 when the platform could not be reached. */
  status: number
  /** A stable token to branch on, when the refusal names one. */
  code: string
  /** The platform's sentence, or '' when it sent none. */
  detail: string
}

/**
 * What an operation came to. Both arms carry both keys because this package
 * compiles without strict null checks, where a boolean alone does not narrow a
 * union: read `data` after `ok`, `problem` after `!ok`.
 */
export type Reply<T> = { ok: true; data: T; problem?: undefined } | { ok: false; problem: Problem; data?: undefined }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const bool = (v: unknown): boolean => v === true
const strs = (v: unknown): string[] => arr(v).filter((s): s is string => typeof s === 'string')

/** Reads a refusal: an RFC 9457 problem document, or the older `{error, msg}` envelope. */
export function problem(answer: Answer): Problem {
  const o = obj(answer.body)
  const detail = str(o.detail) || str(o.msg) || str(o.message) || (typeof answer.body === 'string' ? answer.body.trim().slice(0, 300) : '')
  return { status: answer.status, code: str(o.code) || str(o.error), detail }
}

const good = (a: Answer): boolean => a.status >= 200 && a.status < 300

async function ask<T>(via: Send, call: Call, read: (body: unknown) => T): Promise<Reply<T>> {
  const answer = await via(call)
  return good(answer) ? { ok: true, data: read(answer.body) } : { ok: false, problem: problem(answer) }
}

/** A page the platform wraps as `{data: […]}`. */
const page = <T>(body: unknown, read: (row: unknown) => T | null): T[] =>
  arr(obj(body).data)
    .map(read)
    .filter((row): row is T => row !== null)

const seg = (id: string): string => encodeURIComponent(id)

// ── Gaps: what the platform cannot serve yet ────────────────────────────────

/** A control a screen draws but cannot offer, and why. */
export interface Gap {
  /** What the control is called. */
  control: string
  /** Why it is unavailable, said to the person looking at it. */
  reason: string
  /** The backend issue that owns it. */
  issue: string
  /** Who owns that issue. */
  owner: string
}

const ZACH = 'zeekay'
const DURABLE = 'hanzo-inc/cloud#1108'
const APPROVALS = 'hanzo-inc/cloud#1109'

/**
 * Every unavailable control, in one place. A screen draws one with `Unavailable`
 * (ops/kit) and never with a button that pretends. The PR that ships a missing
 * operation deletes its entry here and binds the control in the same change.
 */
export const GAPS = {
  templateVersion: {
    control: phrase('Template version'),
    reason: phrase('The platform lists starter flows without a version, so an installed flow cannot be compared with a newer template.'),
    issue: DURABLE,
    owner: ZACH,
  },
  canvasLink: {
    control: phrase('Open on canvas'),
    reason: phrase('A durable flow and a canvas workflow are separate records with no link between them yet.'),
    issue: DURABLE,
    owner: ZACH,
  },
  dryRun: {
    control: phrase('Dry run'),
    reason: phrase('The platform has no dry run. A test run is a real run: its steps send, post and charge.'),
    issue: DURABLE,
    owner: ZACH,
  },
  triggerHealth: {
    control: phrase('Trigger health'),
    reason: phrase('The platform does not report when a trigger last fired or whether its last delivery failed.'),
    issue: DURABLE,
    owner: ZACH,
  },
  connectionHealth: {
    control: phrase('Connection check'),
    reason: phrase('The platform reports when a connection was made and when its token expires, not whether the provider still accepts it.'),
    issue: DURABLE,
    owner: ZACH,
  },
  durableSteps: {
    control: phrase('Step timeline'),
    reason: phrase('A durable run reports one status for the whole run. Its steps, their inputs and their outputs are not readable yet.'),
    issue: DURABLE,
    owner: ZACH,
  },
  canvasHistory: {
    control: phrase('Run history'),
    reason: phrase('Canvas runs are held in server memory: the latest 50 for each workflow, in at most 1000 workflows across every organization, lost when the service restarts.'),
    issue: DURABLE,
    owner: ZACH,
  },
  retry: {
    control: phrase('Retry'),
    reason: phrase('The platform cannot retry a run from the step that failed. Starting it again would repeat every step that already ran.'),
    issue: DURABLE,
    owner: ZACH,
  },
  cancel: {
    control: phrase('Cancel'),
    reason: phrase('The platform has no way to stop a run that is in flight.'),
    issue: DURABLE,
    owner: ZACH,
  },
  runFilter: {
    control: phrase('Filter runs by status'),
    reason: phrase('The platform lists runs newest first with no status filter, so only the latest page is searched.'),
    issue: DURABLE,
    owner: ZACH,
  },
  approvalList: {
    control: phrase('Approvals from every run'),
    reason: phrase('The platform has no list of open approvals. This inbox finds them by asking each waiting run in turn.'),
    issue: APPROVALS,
    owner: ZACH,
  },
  approvalParams: {
    control: phrase('What will run'),
    reason: phrase('The platform did not send the parameters this approval covers, only their digest.'),
    issue: APPROVALS,
    owner: ZACH,
  },
  handoff: {
    control: phrase('Hand off to a person'),
    reason: phrase('A run cannot be handed to a person yet: the platform has no handoff for flow runs.'),
    issue: 'hanzo-inc/cloud#1126',
    owner: ZACH,
  },
  runCost: {
    control: phrase('Cost of this run'),
    reason: phrase('A durable run does not report what it cost. Costs are shown for jobs, where the platform records them.'),
    issue: 'hanzo-inc/cloud#1116',
    owner: ZACH,
  },
  receipts: {
    control: phrase('Receipts'),
    reason: phrase('The platform issues no receipt for a flow run.'),
    issue: 'hanzo-inc/cloud#1116',
    owner: ZACH,
  },
} as const satisfies Record<string, Gap>

export type GapId = keyof typeof GAPS

// ── /v1/auto: the durable flow ──────────────────────────────────────────────

/** Whether a flow's trigger is armed. Anything else the server says is kept as it came. */
export type FlowState = 'ENABLED' | 'DISABLED'

/** A durable flow, as `GET /v1/auto/flows` lists it. It carries no name: the name is its version's. */
export interface DurableFlow {
  id: string
  status: string
  /** The version a run executes when set; '' means the latest version runs. */
  publishedVersionId: string
  externalId: string
  folderId: string
  /** Unix milliseconds. */
  created: number | null
  updated: number | null
}

/** What a step is set to do. */
export interface StepSettings {
  /** The connector, by its catalogue name. */
  connector: string
  connectorVersion: string
  actionName: string
  triggerName: string
  input: Record<string, unknown>
}

/** An action in a version's chain. */
export interface FlowAction {
  name: string
  /** PIECE | CODE | ROUTER | LOOP_ON_ITEMS, as the server says it. */
  type: string
  displayName: string
  valid: boolean
  skip: boolean
  settings: StepSettings
}

/** How a flow starts. '' when the trigger names none. */
export type TriggerStrategy = 'POLLING' | 'WEBHOOK' | 'APP_WEBHOOK' | 'MANUAL' | ''

/** The root of a version's step tree. */
export interface FlowTrigger {
  name: string
  /** PIECE_TRIGGER | EMPTY, as the server says it. */
  type: string
  displayName: string
  valid: boolean
  strategy: string
  settings: StepSettings
}

/** One revision of a flow: its name, its trigger and the chain of actions after it, in order. */
export interface FlowVersion {
  id: string
  flowId: string
  displayName: string
  /** DRAFT | LOCKED, as the server says it. */
  state: string
  valid: boolean
  schemaVersion: string
  created: number | null
  updated: number | null
  trigger: FlowTrigger | null
  /** The actions after the trigger, flattened from the server's `nextAction` chain. */
  actions: FlowAction[]
}

/** A flow with its latest version, as `GET /v1/auto/flows/{id}` answers. */
export interface PopulatedFlow extends DurableFlow {
  version: FlowVersion | null
}

/** A durable run. The platform reports one status for the whole run and no steps. */
export interface DurableRun {
  id: string
  flowId: string
  flowVersionId: string
  /** The server's own word. `outcome()` reads it. */
  status: string
  /** Unix milliseconds; null where the server sent 0 or nothing. */
  startTime: number | null
  finishTime: number | null
  created: number | null
  updated: number | null
}

/**
 * What a run's status means to a person. `unknown` is a status this app does not
 * recognise: it is shown as unknown, never guessed into success or failure.
 */
export type Outcome = 'queued' | 'running' | 'waiting' | 'succeeded' | 'failed' | 'canceled' | 'timed_out' | 'skipped' | 'refused' | 'unknown'

const OUTCOMES: Readonly<Record<string, Outcome>> = {
  QUEUED: 'queued',
  RUNNING: 'running',
  PAUSED: 'waiting',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  CANCELED: 'canceled',
  TIMEOUT: 'timed_out',
  SKIPPED: 'skipped',
  REFUSED: 'refused',
}

/** Reads a durable run's status. */
export const outcome = (status: string): Outcome => OUTCOMES[status] ?? 'unknown'

/** Whether a run has stopped for good. An unknown status is not settled: it may still move. */
export const settled = (o: Outcome): boolean => o === 'succeeded' || o === 'failed' || o === 'canceled' || o === 'timed_out' || o === 'skipped' || o === 'refused'

/** A request for a person's decision, as a waiting run holds it. */
export interface Approval {
  id: string
  runId: string
  /** The step that asked. */
  step: string
  operation: string
  target: string
  /** sha256 of the canonical parameters; presented back to decide. */
  paramsDigest: string
  /** The canonical parameters, when the server sent them; undefined when it sent only the digest. */
  params: unknown
  policyVersion: number | null
  /** The one person who may decide, or '' for any admin of the org. */
  approver: string
  reason: string
  /** pending | approved | denied | expired, as the server says it. */
  status: string
  decidedBy: string
  created: number | null
  expiresAt: number | null
  decidedAt: number | null
}

/** What asking a run for its approval found. */
export type ApprovalLookup =
  /** The run waits on this request. */
  | { state: 'pending'; approval: Approval }
  /** The run is not waiting on an approval, or it was already decided (409). */
  | { state: 'none'; detail: string }
  /** The reader may see the run but may not decide it: they requested it, or it names someone else (403). */
  | { state: 'forbidden'; detail: string }
  /** The reader may not see the run: only an org admin on their own sign-in can (404). */
  | { state: 'hidden' }
  | { state: 'failed'; problem: Problem }

/** How a decision ended. */
export type DecisionResult =
  | { state: 'decided'; decision: string; resumed: boolean; approval: string }
  /** Someone decided first, the digest no longer matches, or the policy changed (409). */
  | { state: 'conflict'; detail: string }
  /** The request passed its expiry (410). */
  | { state: 'expired'; detail: string }
  | { state: 'forbidden'; detail: string }
  | { state: 'hidden' }
  | { state: 'failed'; problem: Problem }

/** A schedule, in the platform's words. */
export interface Schedule {
  /** manual | hourly | daily | weekdays | weekly | cron | once. */
  kind: string
  at: string
  day: string
  cron: string
  tz: string
}

/** A starter flow the platform offers. It has no version (GAPS.templateVersion). */
export interface Starter {
  key: string
  name: string
  description: string
  icon: string
  instructions: string
  schedule: Schedule | null
}

/** An automation: a flow that runs an agent on instructions. Its id is also its flow's. */
export interface Automation {
  id: string
  name: string
  instructions: string
  enabled: boolean
  draft: boolean
  /** chat | dev | studio | workflow. */
  source: string
  /** auto | ask. */
  permissions: string
  schedule: Schedule | null
  /** RFC 3339, or '' when it runs only on demand or is off. */
  next: string
  created: string
  updated: string
}

/** One input a trigger or an action takes. */
export interface Prop {
  name: string
  displayName: string
  description: string
  type: string
  required: boolean
}

export interface ConnectorTrigger {
  name: string
  displayName: string
  description: string
  strategy: string
  props: Prop[]
}

export interface ConnectorAction {
  name: string
  displayName: string
  description: string
  props: Prop[]
}

/** An external service a flow step can use. */
export interface Connector {
  name: string
  displayName: string
  description: string
  logoUrl: string
  version: string
  categories: string[]
  /** none | oauth2 | bot_token …, and whether a connection is required. */
  auth: { type: string; required: boolean }
  actions: ConnectorAction[]
  triggers: ConnectorTrigger[]
  /** Whether this deployment can actually run this connector's actions. */
  runnable: boolean
}

export interface Catalog {
  connectorCount: number | null
  runnableCount: number | null
  connectors: Connector[]
}

/** One of the reader's own connections to a provider. No secret is in the view. */
export interface Connection {
  id: string
  provider: string
  label: string
  account: string
  kind: string
  scopes: string[]
  /** RFC 3339. */
  connectedAt: string
  /** RFC 3339, or '' for a credential that does not expire. */
  expiresAt: string
}

/** Something of the reader's that runs unwatched, with what it cost when that is known. */
export interface Job {
  id: string
  /** chat | dev | studio | workflow. */
  product: string
  kind: string
  title: string
  /** scheduled | running | succeeded | failed | cancelled. */
  state: string
  status: string
  summary: string
  error: string
  /**
   * As the platform recorded it, or null when it recorded none. The writer documents cents
   * (`JobTrackIn.Cost`) but no currency is stated anywhere, and flow runs never carry one.
   */
  cost: number | null
  automation: string
  ref: string
  session: string
  origin: string
  outputs: string[]
  started: string
  finished: string
  updated: string
}

/** One row of the org's audit trail. */
export interface AuditEvent {
  seq: number | null
  /** RFC 3339. */
  time: string
  action: string
  resource: string
  resourceId: string
  /**
   * The word stored, unnormalised: request rows say success | deny | error | begun; flow
   * events say ok | denied | error, or a run status or review verdict.
   */
  result: string
  status: number | null
  reason: string
  sub: string
  email: string
  /** Who acted for `sub` on a delegated token, when anyone did. */
  agent: string
  method: string
  path: string
  requestId: string
  /** This row's hash and the one before it: the chain that shows the trail was not edited. */
  hash: string
  prevHash: string
  /** The support operator signed in as `sub`, when one was. */
  act: { sub: string; owner: string; name: string } | null
  /** The actor's home organization, when it is not the one the row is in. */
  home: string
}

export interface AuditFilter {
  action?: string
  resource?: string
  resourceId?: string
  /** Matched exactly against the stored word (see AuditEvent.result). */
  result?: string
  since?: string
  until?: string
  pageSize?: number
  page?: number
}

export interface AuditPage {
  events: AuditEvent[]
  /** How many events match across every page. */
  total: number | null
}

// ── /v1/flow: the canvas ────────────────────────────────────────────────────

/** Whether the canvas service answered, and its version when it did. */
export interface CanvasStatus {
  reachable: boolean
  version: string
}

/** A workflow drawn on the canvas. */
export interface CanvasWorkflow {
  id: string
  name: string
  description: string
  updatedAt: string
  locked: boolean
  /** Whether the server runs it natively and records step traces (`data.schema` is `hanzo.flow/v1`). */
  traced: boolean
}

/** One step of a canvas run, as the server traced it. */
export interface CanvasStep {
  id: string
  kind: string
  label: string
  /** completed | skipped | failed, as the server says it. */
  status: string
  latencyMs: number | null
  branch: string
  /** The step's output, verbatim. */
  output: unknown
  error: string
}

/** One canvas run. Held in server memory, not stored (GAPS.canvasHistory). */
export interface CanvasRun {
  id: string
  workflowId: string
  sessionId: string
  /** completed | failed, as the server says it. */
  status: string
  engine: string
  steps: CanvasStep[]
  summary: string
  totalLatencyMs: number | null
  /** RFC 3339. */
  startedAt: string
  completedAt: string
}

// ── Readers ─────────────────────────────────────────────────────────────────

const ms = (v: unknown): number | null => {
  const n = num(v)
  return n && n > 0 ? n : null
}

function readSettings(raw: unknown): StepSettings {
  const o = obj(raw)
  return { connector: str(o.pieceName), connectorVersion: str(o.pieceVersion), actionName: str(o.actionName), triggerName: str(o.triggerName), input: obj(o.input) }
}

function readFlow(raw: unknown): DurableFlow | null {
  const o = obj(raw)
  const id = str(o.id)
  if (!id) return null
  return { id, status: str(o.status), publishedVersionId: str(o.publishedVersionId), externalId: str(o.externalId), folderId: str(o.folderId), created: ms(o.created), updated: ms(o.updated) }
}

/** The longest chain this app will follow; the server caps a flow far below it. */
const MAX_CHAIN = 512

function readVersion(raw: unknown): FlowVersion | null {
  const o = obj(raw)
  const id = str(o.id)
  if (!id) return null
  const t = obj(o.trigger)
  const trigger: FlowTrigger | null = o.trigger && typeof o.trigger === 'object' ? { name: str(t.name), type: str(t.type), displayName: str(t.displayName), valid: bool(t.valid), strategy: str(t.strategy), settings: readSettings(t.settings) } : null
  const actions: FlowAction[] = []
  let next: unknown = t.nextAction
  while (next && typeof next === 'object' && actions.length < MAX_CHAIN) {
    const a = obj(next)
    actions.push({ name: str(a.name), type: str(a.type), displayName: str(a.displayName), valid: bool(a.valid), skip: bool(a.skip), settings: readSettings(a.settings) })
    next = a.nextAction
  }
  return { id, flowId: str(o.flowId), displayName: str(o.displayName), state: str(o.state), valid: bool(o.valid), schemaVersion: str(o.schemaVersion), created: ms(o.created), updated: ms(o.updated), trigger, actions }
}

function readPopulated(raw: unknown): PopulatedFlow | null {
  const flow = readFlow(raw)
  return flow ? { ...flow, version: readVersion(obj(raw).version) } : null
}

function readRun(raw: unknown): DurableRun | null {
  const o = obj(raw)
  const id = str(o.id)
  if (!id) return null
  return { id, flowId: str(o.flowId), flowVersionId: str(o.flowVersionId), status: str(o.status), startTime: ms(o.startTime), finishTime: ms(o.finishTime), created: ms(o.created), updated: ms(o.updated) }
}

function readApproval(raw: unknown): Approval | null {
  const o = obj(raw)
  const id = str(o.id)
  if (!id) return null
  return {
    id,
    runId: str(o.runId),
    step: str(o.step),
    operation: str(o.operation),
    target: str(o.target),
    paramsDigest: str(o.paramsDigest),
    params: 'params' in o ? o.params : undefined,
    policyVersion: num(o.policyVersion),
    approver: str(o.approver),
    reason: str(o.reason),
    status: str(o.status),
    decidedBy: str(o.decidedBy),
    created: ms(o.created),
    expiresAt: ms(o.expiresAt),
    decidedAt: ms(o.decidedAt),
  }
}

function readSchedule(raw: unknown): Schedule | null {
  const o = obj(raw)
  const kind = str(o.kind)
  return kind ? { kind, at: str(o.at), day: str(o.day), cron: str(o.cron), tz: str(o.tz) } : null
}

function readStarter(raw: unknown): Starter | null {
  const o = obj(raw)
  const key = str(o.key)
  if (!key) return null
  return { key, name: str(o.name), description: str(o.description), icon: str(o.icon), instructions: str(o.instructions), schedule: readSchedule(o.schedule) }
}

function readAutomation(raw: unknown): Automation | null {
  const o = obj(raw)
  const id = str(o.id)
  if (!id) return null
  return {
    id,
    name: str(o.name),
    instructions: str(o.instructions),
    enabled: bool(o.enabled),
    draft: bool(o.draft),
    source: str(o.source),
    permissions: str(o.permissions),
    schedule: readSchedule(o.schedule),
    next: str(o.next),
    created: str(o.created),
    updated: str(o.updated),
  }
}

const readProp = (raw: unknown): Prop => {
  const o = obj(raw)
  return { name: str(o.name), displayName: str(o.displayName), description: str(o.description), type: str(o.type), required: bool(o.required) }
}

function readConnector(raw: unknown): Connector | null {
  const o = obj(raw)
  const name = str(o.name)
  if (!name) return null
  const auth = obj(o.auth)
  return {
    name,
    displayName: str(o.displayName),
    description: str(o.description),
    logoUrl: str(o.logoUrl),
    version: str(o.version),
    categories: strs(o.categories),
    auth: { type: str(auth.type), required: bool(auth.required) },
    actions: arr(o.actions).map((a) => {
      const x = obj(a)
      return { name: str(x.name), displayName: str(x.displayName), description: str(x.description), props: arr(x.props).map(readProp) }
    }),
    triggers: arr(o.triggers).map((a) => {
      const x = obj(a)
      return { name: str(x.name), displayName: str(x.displayName), description: str(x.description), strategy: str(x.strategy), props: arr(x.props).map(readProp) }
    }),
    runnable: bool(o.runnable),
  }
}

function readConnection(raw: unknown): Connection | null {
  const o = obj(raw)
  const id = str(o.id)
  if (!id) return null
  return { id, provider: str(o.provider), label: str(o.label), account: str(o.account), kind: str(o.kind), scopes: strs(o.scopes), connectedAt: str(o.connectedAt), expiresAt: str(o.expiresAt) }
}

function readJob(raw: unknown): Job | null {
  const o = obj(raw)
  const id = str(o.id)
  if (!id) return null
  return {
    id,
    product: str(o.product),
    kind: str(o.kind),
    title: str(o.title),
    state: str(o.state),
    status: str(o.status),
    summary: str(o.summary),
    error: str(o.error),
    cost: num(o.cost),
    automation: str(o.automation),
    ref: str(o.ref),
    session: str(o.session),
    origin: str(o.origin),
    outputs: strs(o.outputs),
    started: str(o.started),
    finished: str(o.finished),
    updated: str(o.updated),
  }
}

function readAudit(raw: unknown): AuditEvent | null {
  const o = obj(raw)
  const action = str(o.action)
  if (!action) return null
  return {
    seq: num(o.seq),
    time: str(o.time),
    action,
    resource: str(o.resource),
    resourceId: str(o.resourceId),
    result: str(o.result),
    status: num(o.status),
    reason: str(o.reason),
    sub: str(o.sub),
    email: str(o.email),
    agent: str(o.agent),
    method: str(o.method),
    path: str(o.path),
    requestId: str(o.requestId),
    hash: str(o.hash),
    prevHash: str(o.prevHash),
    act: o.act && typeof o.act === 'object' ? { sub: str(obj(o.act).sub), owner: str(obj(o.act).owner), name: str(obj(o.act).name) } : null,
    home: str(o.home),
  }
}

/** The schema a canvas workflow carries when the server runs it natively and traces its steps. */
export const TRACED_SCHEMA = 'hanzo.flow/v1'

function readWorkflow(raw: unknown): CanvasWorkflow | null {
  const o = obj(raw)
  const id = str(o.id)
  if (!id) return null
  return { id, name: str(o.name), description: str(o.description), updatedAt: str(o.updated_at), locked: bool(o.locked), traced: str(obj(o.data).schema) === TRACED_SCHEMA }
}

function readCanvasRun(raw: unknown): CanvasRun | null {
  const o = obj(raw)
  const id = str(o.run_id)
  if (!id) return null
  return {
    id,
    workflowId: str(o.workflow_id),
    sessionId: str(o.session_id),
    status: str(o.status),
    engine: str(o.engine),
    steps: arr(o.steps).map((s) => {
      const x = obj(s)
      return { id: str(x.id), kind: str(x.kind), label: str(x.label), status: str(x.status), latencyMs: num(x.latencyMs), branch: str(x.branch), output: x.output, error: str(x.error) }
    }),
    summary: str(o.summary),
    totalLatencyMs: num(o.totalLatencyMs),
    startedAt: str(o.startedAt),
    completedAt: str(o.completedAt),
  }
}

// ── Operations ──────────────────────────────────────────────────────────────

/** The operations the platform serves, bound to one transport. */
export interface FlowClient {
  // The canvas (/v1/flow)
  canvasStatus(signal?: AbortSignal): Promise<Reply<CanvasStatus>>
  canvasWorkflows(signal?: AbortSignal): Promise<Reply<CanvasWorkflow[]>>
  /** A traced workflow's runs, newest first — from server memory (GAPS.canvasHistory). */
  canvasRuns(workflowId: string, signal?: AbortSignal): Promise<Reply<CanvasRun[]>>

  // Durable flows (/v1/auto)
  flows(signal?: AbortSignal): Promise<Reply<DurableFlow[]>>
  flow(id: string, signal?: AbortSignal): Promise<Reply<PopulatedFlow>>
  versions(flowId: string, signal?: AbortSignal): Promise<Reply<FlowVersion[]>>
  /** Pins the version runs execute; '' clears the pin, so the latest runs. */
  publish(flowId: string, versionId: string): Promise<Reply<DurableFlow>>
  enable(flowId: string): Promise<Reply<DurableFlow>>
  /** Disarms the trigger. Runs already in flight are unaffected. */
  disable(flowId: string): Promise<Reply<DurableFlow>>
  /** Replaces the latest version's trigger, keeping the actions after it. */
  setTrigger(flowId: string, trigger: { name: string; displayName: string; connector: string; connectorVersion: string; triggerName: string; strategy: string; input: Record<string, unknown> }): Promise<Reply<FlowVersion>>
  /** Starts one real durable run now. There is no dry run (GAPS.dryRun). */
  startRun(flowId: string): Promise<Reply<DurableRun>>
  runs(filter?: { flowId?: string; limit?: number }, signal?: AbortSignal): Promise<Reply<DurableRun[]>>
  /**
   * Reads one run. The server asks the engine first only for a run that is neither settled
   * nor waiting, and answers 200 with the stored row when the engine cannot be reached.
   */
  run(id: string, signal?: AbortSignal): Promise<Reply<DurableRun>>

  // Approvals (/v1/auto/runs/{id}/resume)
  /** Asks a run for the approval it waits on. Decides nothing. */
  approval(runId: string, signal?: AbortSignal): Promise<ApprovalLookup>
  /** Decides an approval by presenting the id and digest that were shown. `note` travels to the steps after it. */
  decide(runId: string, approval: Pick<Approval, 'id' | 'paramsDigest'>, decision: 'approve' | 'deny', note?: string): Promise<DecisionResult>

  // Starters and automations
  starters(signal?: AbortSignal): Promise<Reply<Starter[]>>
  automations(signal?: AbortSignal): Promise<Reply<Automation[]>>
  /** Installs a starter as an automation that is off: its schedule is not armed until it is enabled. */
  install(starter: Starter): Promise<Reply<Automation>>

  // Connectors and connections
  catalog(signal?: AbortSignal): Promise<Reply<Catalog>>
  connections(signal?: AbortSignal): Promise<Reply<Connection[]>>
  /** Forces a token rotation, where the provider supports one. */
  refreshConnection(id: string): Promise<Reply<null>>

  // Costs and audit
  jobs(filter?: { product?: string; state?: string; limit?: number }, signal?: AbortSignal): Promise<Reply<Job[]>>
  /** The org's audit trail. A deployment with no tamper-evident store answers 501. */
  audit(filter?: AuditFilter, signal?: AbortSignal): Promise<Reply<AuditPage>>
}

const need = <T>(read: (raw: unknown) => T | null) => (body: unknown): T => {
  const got = read(body)
  if (got === null) throw new MalformedAnswer()
  return got
}

/** The platform answered 2xx with a body that is not the thing asked for. */
export class MalformedAnswer extends Error {
  constructor() {
    super('The platform answered with something this app cannot read.')
    this.name = 'MalformedAnswer'
  }
}

/** A reply for an answer that was 2xx but unreadable: a failure, never an empty success. */
const unreadable: Problem = { status: 200, code: 'malformed_answer', detail: '' }

async function one<T>(via: Send, call: Call, read: (raw: unknown) => T | null): Promise<Reply<T>> {
  try {
    return await ask(via, call, need(read))
  } catch (err) {
    if (err instanceof MalformedAnswer) return { ok: false, problem: unreadable }
    throw err
  }
}

/** Binds the operations to a transport: the app's own by default, a test's when given. */
export function flowClient(via: Send = send): FlowClient {
  return {
    canvasStatus: (signal) => ask(via, { path: '/v1/flow/status', signal }, (b) => ({ reachable: bool(obj(b).reachable), version: str(obj(b).version) })),

    canvasWorkflows: (signal) =>
      ask(via, { path: '/v1/flow/workflows', query: { page: 1, size: 100 }, signal }, (b) => {
        const o = obj(b)
        const rows = Array.isArray(b) ? b : arr(o.items).length ? arr(o.items) : arr(o.flows).length ? arr(o.flows) : arr(o.data)
        return rows.map(readWorkflow).filter((w): w is CanvasWorkflow => w !== null)
      }),

    canvasRuns: (workflowId, signal) =>
      ask(via, { path: '/v1/flow/runs', query: { workflow: workflowId }, signal }, (b) =>
        arr(obj(b).runs)
          .map(readCanvasRun)
          .filter((r): r is CanvasRun => r !== null),
      ),

    flows: (signal) => ask(via, { path: '/v1/auto/flows', signal }, (b) => page(b, readFlow)),
    flow: (id, signal) => one(via, { path: `/v1/auto/flows/${seg(id)}`, signal }, readPopulated),
    versions: (flowId, signal) => ask(via, { path: `/v1/auto/flows/${seg(flowId)}/versions`, signal }, (b) => page(b, readVersion)),
    publish: (flowId, versionId) => one(via, { method: 'PATCH', path: `/v1/auto/flows/${seg(flowId)}`, body: { publishedVersionId: versionId } }, readFlow),
    enable: (flowId) => one(via, { method: 'POST', path: `/v1/auto/flows/${seg(flowId)}/enable` }, readFlow),
    disable: (flowId) => one(via, { method: 'POST', path: `/v1/auto/flows/${seg(flowId)}/disable` }, readFlow),

    // The request names no `nextAction`, so the server keeps the chain already after the trigger (apps/auto operations.go).
    setTrigger: (flowId, trigger) =>
      one(
        via,
        {
          method: 'POST',
          path: `/v1/auto/flows/${seg(flowId)}/operations`,
          body: {
            type: 'UPDATE_TRIGGER',
            request: {
              name: trigger.name,
              type: 'PIECE_TRIGGER',
              displayName: trigger.displayName,
              valid: true,
              strategy: trigger.strategy,
              settings: { pieceName: trigger.connector, pieceVersion: trigger.connectorVersion, triggerName: trigger.triggerName, input: trigger.input },
            },
          },
        },
        readVersion,
      ),

    startRun: (flowId) => one(via, { method: 'POST', path: `/v1/auto/flows/${seg(flowId)}/run` }, readRun),
    runs: (filter, signal) => ask(via, { path: '/v1/auto/runs', query: { flowId: filter?.flowId, limit: filter?.limit }, signal }, (b) => page(b, readRun)),
    run: (id, signal) => one(via, { path: `/v1/auto/runs/${seg(id)}`, signal }, readRun),

    approval: async (runId, signal) => {
      const answer = await via({ method: 'POST', path: `/v1/auto/runs/${seg(runId)}/resume`, signal })
      const p = problem(answer)
      if (answer.status === 428) {
        const approval = readApproval(obj(answer.body).approval)
        return approval ? { state: 'pending', approval } : { state: 'failed', problem: unreadable }
      }
      if (answer.status === 409) return { state: 'none', detail: p.detail }
      if (answer.status === 403) return { state: 'forbidden', detail: p.detail }
      if (answer.status === 404) return { state: 'hidden' }
      // A 2xx here would mean the server decided something on a read; it is reported, never treated as fine.
      return { state: 'failed', problem: good(answer) ? unreadable : p }
    },

    decide: async (runId, approval, decision, note) => {
      const answer = await via({
        method: 'POST',
        path: `/v1/auto/runs/${seg(runId)}/resume`,
        query: { approval: approval.id, digest: approval.paramsDigest, decision: decision === 'deny' ? 'deny' : undefined },
        body: note?.trim() ? note.trim() : undefined,
      })
      const p = problem(answer)
      if (good(answer)) {
        const o = obj(answer.body)
        const said = str(o.decision)
        // Only the server's own word is a decision; a 2xx that does not say one is a failure.
        return said ? { state: 'decided', decision: said, resumed: bool(o.resumed), approval: str(o.approval) } : { state: 'failed', problem: unreadable }
      }
      if (answer.status === 409) return { state: 'conflict', detail: p.detail }
      if (answer.status === 410) return { state: 'expired', detail: p.detail }
      if (answer.status === 403) return { state: 'forbidden', detail: p.detail }
      if (answer.status === 404) return { state: 'hidden' }
      return { state: 'failed', problem: p }
    },

    starters: (signal) => ask(via, { path: '/v1/auto/templates', signal }, (b) => page(b, readStarter)),
    automations: (signal) => ask(via, { path: '/v1/auto/automations', signal }, (b) => page(b, readAutomation)),
    install: (starter) => {
      const body: Record<string, unknown> = { name: starter.name, instructions: starter.instructions, source: 'workflow', permissions: 'ask', enabled: false }
      if (starter.schedule) {
        const s: Record<string, string> = { kind: starter.schedule.kind }
        for (const k of ['at', 'day', 'cron', 'tz'] as const) if (starter.schedule[k]) s[k] = starter.schedule[k]
        body.schedule = s
      }
      return one(via, { method: 'POST', path: '/v1/auto/automations', body }, readAutomation)
    },

    catalog: (signal) =>
      ask(via, { path: '/v1/auto/provider', signal }, (b) => {
        const o = obj(b)
        return { connectorCount: num(o.connectorCount), runnableCount: num(o.runnableCount), connectors: arr(o.connectors).map(readConnector).filter((c): c is Connector => c !== null) }
      }),
    connections: (signal) =>
      ask(via, { path: '/v1/connection', signal }, (b) =>
        arr(obj(b).connections)
          .map(readConnection)
          .filter((c): c is Connection => c !== null),
      ),
    refreshConnection: (id) => ask(via, { method: 'POST', path: `/v1/connection/${seg(id)}/refresh` }, () => null),

    jobs: (filter, signal) => ask(via, { path: '/v1/auto/jobs', query: { product: filter?.product, state: filter?.state, limit: filter?.limit }, signal }, (b) => page(b, readJob)),
    audit: (filter, signal) =>
      ask(via, { path: '/v1/audit', query: { action: filter?.action, resource: filter?.resource, resourceId: filter?.resourceId, result: filter?.result, since: filter?.since, until: filter?.until, pageSize: filter?.pageSize, p: filter?.page }, signal }, (b) => ({
        events: page(b, readAudit),
        total: num(obj(b).total),
      })),
  }
}

// ── Comparing two versions ──────────────────────────────────────────────────

/** How one step differs between two versions of a flow. */
export interface StepChange {
  /** The step's stable name in the tree (`trigger`, `step_1` …). */
  name: string
  displayName: string
  change: 'added' | 'removed' | 'changed' | 'same'
  /** The fields that differ, for a changed step. */
  fields: { field: string; before: string; after: string }[]
}

const show = (v: unknown): string => (typeof v === 'string' ? v : v === undefined ? '' : JSON.stringify(v, null, 2))

interface Step {
  name: string
  displayName: string
  type: string
  skip: boolean
  settings: StepSettings
}

const stepsOf = (v: FlowVersion): Step[] => [
  ...(v.trigger ? [{ name: v.trigger.name || 'trigger', displayName: v.trigger.displayName, type: v.trigger.type, skip: false, settings: v.trigger.settings }] : []),
  ...v.actions.map((a) => ({ name: a.name, displayName: a.displayName, type: a.type, skip: a.skip, settings: a.settings })),
]

/**
 * Compares two versions the server sent, step by step, by step name. It compares
 * documents; it runs nothing. Steps come back in `after`'s order, removed ones last.
 */
export function diffVersions(before: FlowVersion, after: FlowVersion): StepChange[] {
  const was = new Map(stepsOf(before).map((s) => [s.name, s]))
  const out: StepChange[] = []
  for (const now of stepsOf(after)) {
    const old = was.get(now.name)
    was.delete(now.name)
    if (!old) {
      out.push({ name: now.name, displayName: now.displayName, change: 'added', fields: [] })
      continue
    }
    const fields: StepChange['fields'] = []
    const cmp = (field: string, a: unknown, b: unknown) => {
      const x = show(a)
      const y = show(b)
      if (x !== y) fields.push({ field, before: x, after: y })
    }
    cmp('name', old.displayName, now.displayName)
    cmp('type', old.type, now.type)
    cmp('skip', old.skip ? 'true' : 'false', now.skip ? 'true' : 'false')
    cmp('connector', old.settings.connector, now.settings.connector)
    cmp('connectorVersion', old.settings.connectorVersion, now.settings.connectorVersion)
    cmp('action', old.settings.actionName, now.settings.actionName)
    cmp('trigger', old.settings.triggerName, now.settings.triggerName)
    for (const key of [...new Set([...Object.keys(old.settings.input), ...Object.keys(now.settings.input)])].sort()) cmp(`input.${key}`, old.settings.input[key], now.settings.input[key])
    out.push({ name: now.name, displayName: now.displayName, change: fields.length ? 'changed' : 'same', fields })
  }
  for (const gone of was.values()) out.push({ name: gone.name, displayName: gone.displayName, change: 'removed', fields: [] })
  return out
}
