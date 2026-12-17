'use client'

/**
 * Ledger — what a flow handed to a person, what its work cost, and who did what.
 *
 * Three sections, each read on its own, so one that fails never blanks the others:
 *
 *   1. Human handoff. The platform has no handoff for flow runs, so the section is
 *      the unavailable note and nothing else (GAPS.handoff).
 *   2. Costs and receipts. `client.jobs({ product: 'workflow', limit: 100 })` —
 *      GET /v1/auto/jobs. A job is its person's: the list holds only the reader's
 *      own jobs (hanzoai/cloud apps/auto/job.go:13-17, :496-506). The cost of a
 *      durable run and receipts are unavailable (GAPS.runCost, GAPS.receipts).
 *   3. Audit. `client.audit(filter)` — GET /v1/audit, the org's own trail, newest
 *      first, filtered and paged by the server (apps/auditlog/auditlog.go:147-212).
 *
 * The screen reads; it changes nothing on the platform.
 */

import { useState, type ReactNode } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Input, Switch, Text } from '@hanzo/ui'
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleDot, ScrollText, TriangleAlert } from 'lucide-react'
import type { AuditEvent, AuditFilter, FlowClient, Job, Outcome } from '../contract'
import { Fact, Failed, Heading, Loading, Nothing, OutcomeMark, Panel, Screen, Stamp, Unavailable, useLoad } from './kit'

export interface LedgerProps {
  client: FlowClient
  /** The flow in view, or null when none is chosen: the ledger then covers every flow. */
  flowId: string | null
}

export function Ledger({ client, flowId }: LedgerProps) {
  const { t } = useI18n()
  return (
    <Screen slot="flow-ops-ledger" title={t('Ledger')} lede={t('Handoff to a person, recorded costs, and the audit trail for flows.')}>
      <Section slot="ledger-handoff" title={t('Human handoff')}>
        <Unavailable gap="handoff" />
      </Section>
      <Costs client={client} flowId={flowId} />
      <Audit client={client} flowId={flowId} />
    </Screen>
  )
}

function Section({ slot, title, children }: { slot: string; title: string; children: ReactNode }) {
  return (
    <YStack data-slot={slot} role="region" aria-label={title} gap="$2.5" minW={0}>
      <Heading>{title}</Heading>
      {children}
    </YStack>
  )
}

/** A switch and the words beside it. */
function Toggle({ slot, label, checked, onChange }: { slot: string; label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <XStack gap="$2" items="center" flexWrap="wrap" minW={0}>
      <Switch data-slot={slot} aria-label={label} checked={checked} onCheckedChange={(on) => onChange(Boolean(on))} />
      <Text fontSize="$2" color="$ink">
        {label}
      </Text>
    </XStack>
  )
}

// ── Costs and receipts ──────────────────────────────────────────────────────

/** How many jobs are asked for: the server's own default page (apps/auto/job.go:486-487, :561-564). */
const JOB_LIMIT = 100

/**
 * The five states a job is in (apps/auto/job.go:47-54), as outcomes. Any other
 * word is unknown and drawn as the server sent it.
 */
const JOB_OUTCOME: Readonly<Record<string, Outcome>> = {
  scheduled: 'queued',
  running: 'running',
  succeeded: 'succeeded',
  failed: 'failed',
  cancelled: 'canceled',
}

/**
 * Whether a job is a run of this flow. A flow run's job carries its flow id in
 * `ref` (apps/auto/job.go:404) and, when the flow is an automation, in
 * `automation` too (job.go:407-409). A job a product tracked for itself carries
 * that product's own id in `ref` (job.go:167; client/peer.go:7661), never a flow's.
 */
const ofFlow = (job: Job, flowId: string): boolean => job.automation === flowId || job.ref === flowId

function Costs({ client, flowId }: { client: FlowClient; flowId: string | null }) {
  const { t } = useI18n()
  const jobs = useLoad((signal) => client.jobs({ product: 'workflow', limit: JOB_LIMIT }, signal), 'jobs')
  const [only, setOnly] = useState(false)
  const narrowed = only && flowId !== null

  return (
    <Section slot="ledger-costs" title={t('Costs and receipts')}>
      <Text fontSize="$2" color="$quiet">
        {t('These are your own jobs only, from the latest {limit} the platform lists. Jobs of other people in your organization are never listed to you.', { limit: JOB_LIMIT })}
      </Text>
      {flowId !== null ? <Toggle slot="ledger-jobs-only" label={t('Only this flow')} checked={only} onChange={setOnly} /> : null}
      {jobs.state === 'loading' ? (
        <Loading label={t('Loading jobs')} />
      ) : jobs.state === 'failed' ? (
        <Failed problem={jobs.problem} onRetry={jobs.reload} what={t('Jobs could not be loaded')} />
      ) : (
        <JobList jobs={narrowed ? jobs.data.filter((j) => ofFlow(j, flowId)) : jobs.data} narrowed={narrowed} />
      )}
      <Unavailable gap="runCost" />
      <Unavailable gap="receipts" />
    </Section>
  )
}

function JobList({ jobs, narrowed }: { jobs: Job[]; narrowed: boolean }) {
  const { t } = useI18n()
  if (jobs.length === 0) {
    return narrowed ? (
      <Nothing title={t('No jobs for this flow')} body={t('None of your latest {limit} jobs is a run of this flow.', { limit: JOB_LIMIT })} />
    ) : (
      <Nothing title={t('No jobs recorded')} body={t('The platform lists no workflow job of yours.')} />
    )
  }
  const priced = jobs.filter((j) => j.cost !== null)
  // Only costs the platform recorded are added. Nothing is estimated for the jobs without one.
  const total = priced.reduce((sum, j) => sum + (j.cost as number), 0)
  return (
    <YStack gap="$2.5" minW={0}>
      <Panel slot="ledger-jobs-total" label={t('Recorded cost')}>
        <Text fontSize="$2" fontWeight="500" color="$ink" role="status">
          {priced.length === 0 ? (
            t('None of these {m} jobs has a recorded cost.', { m: jobs.length })
          ) : (
            <>
              {t('Recorded cost across {n} of {m} jobs:', { n: priced.length, m: jobs.length })} <bdi dir="ltr">{String(total)}</bdi>
            </>
          )}
        </Text>
        <Text fontSize="$1" color="$quiet">
          {t('As recorded; the platform does not state the unit. A job with no recorded cost is left out, not counted as zero. This covers only your own jobs in the latest {limit}.', { limit: JOB_LIMIT })}
        </Text>
      </Panel>
      {jobs.map((job) => (
        <JobRow key={job.id} job={job} />
      ))}
    </YStack>
  )
}

function JobRow({ job }: { job: Job }) {
  const { t } = useI18n()
  const outcome = JOB_OUTCOME[job.state] ?? 'unknown'
  return (
    <Panel slot="ledger-job" tone={outcome === 'failed' ? 'error' : 'plain'} label={job.title || job.id}>
      <XStack gap="$2" items="center" justify="space-between" flexWrap="wrap" minW={0}>
        <YStack gap="$0.5" flex={1} minW={0}>
          <Text fontSize="$3" fontWeight="600" color="$ink" $platform-web={{ overflowWrap: 'anywhere' }}>
            {job.title ? job.title : <bdi dir="ltr">{job.id}</bdi>}
          </Text>
          {job.title ? (
            <Text fontSize="$1" color="$quiet" fontFamily="$mono" $platform-web={{ overflowWrap: 'anywhere' }}>
              <bdi dir="ltr">{job.id}</bdi>
            </Text>
          ) : null}
        </YStack>
        <OutcomeMark outcome={outcome} said={job.state} />
      </XStack>
      <XStack gap="$3" flexWrap="wrap" minW={0}>
        <Stamp at={job.started} label={t('Started')} />
        <Stamp at={job.finished} label={t('Finished')} />
      </XStack>
      {/* A failed flow run's error is its summary, sent twice (apps/auto/job.go:423-425): it is said once. */}
      {job.summary && job.summary !== job.error ? (
        <Text data-slot="ledger-job-summary" fontSize="$2" color="$soft" $platform-web={{ overflowWrap: 'anywhere' }}>
          {job.summary}
        </Text>
      ) : null}
      {job.error ? (
        <XStack data-slot="ledger-job-error" gap="$1.5" items="flex-start" minW={0}>
          <TriangleAlert size={13} color="var(--state-error)" aria-hidden />
          <Text fontSize="$2" color="var(--state-error)" flex={1} minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
            {t('Error:')} {job.error}
          </Text>
        </XStack>
      ) : null}
      {/*
        The unit is not stated on the wire: `Job.cost` is a bare int64 (client/peer.go:7694)
        and the OpenAPI `auto.Job.cost` has no description. The write side says "in cents"
        (client/peer.go:7673, `JobTrackIn.Cost`) and names no currency, so no currency
        symbol is drawn and the figure is shown exactly as sent.
      */}
      {job.cost === null ? (
        <Text data-slot="ledger-job-cost" fontSize="$1" color="$quiet">
          {t('Cost not recorded')}
        </Text>
      ) : (
        <XStack data-slot="ledger-job-cost" gap="$2" flexWrap="wrap" items="baseline" minW={0}>
          <Text fontSize="$1" color="$quiet">
            {t('Cost (as recorded, unit not stated by the platform)')}
          </Text>
          <Text fontSize="$1" color="$soft" fontFamily="$mono">
            <bdi dir="ltr">{String(job.cost)}</bdi>
          </Text>
        </XStack>
      )}
    </Panel>
  )
}

// ── Audit ───────────────────────────────────────────────────────────────────

/** Rows a page. */
const PAGE_SIZE = 50

/**
 * The resource type every flow event is written with: `audit.Resource{Type: "automations"}`
 * (apps/auto/auto.go:1492 for approvals, triggers, enable, disable, create, update,
 * delete and run-now; auto.go:1529 for a durable run's start; invoke.go:110 for a
 * tool call). The server matches it exactly (sdk/audit/query.go:153-155). It also
 * matches the request rows of `/v1/auto/automations/…`, whose resource is the path's
 * noun (sdk/audit_middleware.go:547-558).
 */
const RESOURCE = 'automations'

/**
 * The results the trail stores under that resource. The server filters on the
 * stored word exactly (sdk/audit/query.go:159-161) and nothing normalises it on the
 * way in (sdk/audit/store.go:398-437), so two vocabularies are stored side by side:
 * flow events are written "ok", "denied" and "error" (apps/auto/approval_http.go:92-155,
 * auto.go:1167, :1255), and request rows "success", "deny" and "error"
 * (sdk/audit_middleware.go:503-516).
 */
type ResultChoice = '' | 'ok' | 'denied' | 'error' | 'success' | 'deny'
const RESULT_CHOICES: readonly ResultChoice[] = ['', 'ok', 'denied', 'error', 'success', 'deny']

/** What a stored result means. A word this screen does not know is unknown and drawn as stored. */
const RESULT_OUTCOME: Readonly<Record<string, Outcome>> = {
  ok: 'succeeded',
  success: 'succeeded',
  denied: 'refused',
  deny: 'refused',
  error: 'failed',
  // A run started by hand is written with its status at that moment (apps/auto/automation.go:605-621, :1228).
  queued: 'queued',
  running: 'running',
  succeeded: 'succeeded',
  failed: 'failed',
  skipped: 'skipped',
  refused: 'refused',
}

/** The result a change is recorded with before it runs; its outcome row follows (sdk/audit_middleware.go:231-233). */
const BEGUN = 'begun'

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** The first or last instant of a day in the reader's own time zone, as RFC 3339. */
function edge(day: string, end: boolean): string | undefined {
  const m = DAY.exec(day)
  if (!m) return undefined
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])]
  const at = end ? new Date(y, mo, d, 23, 59, 59, 999) : new Date(y, mo, d)
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString()
}

function Audit({ client, flowId }: { client: FlowClient; flowId: string | null }) {
  const { t, format } = useI18n()
  const [result, setResult] = useState<ResultChoice>('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [only, setOnly] = useState(false)

  const resourceId = only && flowId !== null ? flowId : undefined
  const since = edge(from, false)
  const until = edge(to, true)
  // What is asked, without the page: when it changes, the reader is back on page 1.
  const asked = JSON.stringify([resourceId ?? '', result, since ?? '', until ?? ''])
  const [turned, setTurned] = useState({ asked, page: 1 })
  const page = turned.asked === asked ? turned.page : 1

  const filter: AuditFilter = { resource: RESOURCE, resourceId, result: result || undefined, since, until, pageSize: PAGE_SIZE, page }
  const trail = useLoad((signal) => client.audit(filter, signal), `${asked}#${page}`)

  const title = t('Audit')
  // A deployment with no tamper-evident store answers 501 (apps/auditlog/auditlog.go:155-159): its own state, not an error.
  if (trail.state === 'failed' && trail.problem.status === 501) {
    return (
      <Section slot="ledger-audit" title={title}>
        <YStack data-slot="ledger-audit-unconfigured" role="status" p="$4" rounded="$4" borderWidth={1} borderColor="$edge" gap="$2" items="flex-start" minW={0}>
          <XStack gap="$2" items="center">
            <ScrollText size={15} aria-hidden />
            <Text fontSize="$3" fontWeight="500" color="$ink">
              {t('This deployment keeps no audit trail to read')}
            </Text>
          </XStack>
          {trail.problem.detail ? (
            <Text fontSize="$2" color="$soft">
              {trail.problem.detail}
            </Text>
          ) : null}
        </YStack>
      </Section>
    )
  }

  const ready = trail.state === 'ready'
  const total = ready ? trail.data.total : null
  const pages = total === null ? null : Math.max(1, Math.ceil(total / PAGE_SIZE))
  const more = ready && (pages === null ? trail.data.events.length === PAGE_SIZE : page < pages)
  const turn = (to: number) => {
    // One page at a time: a press while a page is being read turns nothing.
    if (ready) setTurned({ asked, page: to })
  }
  const backwards = since !== undefined && until !== undefined && since > until

  return (
    <Section slot="ledger-audit" title={title}>
      <Text fontSize="$2" color="$quiet">
        {t("Your organization's audit trail, newest first, for events recorded against automations and flows.")}
      </Text>

      <Panel slot="ledger-audit-filters" label={t('Filter the audit trail')}>
        <YStack gap="$1.5" minW={0}>
          <Text fontSize="$1" color="$quiet">
            {t('Result, as the trail stores it')}
          </Text>
          <XStack role="group" aria-label={t('Result')} gap="$1.5" flexWrap="wrap" minW={0}>
            {RESULT_CHOICES.map((choice) => {
              const on = result === choice
              return (
                <Button key={choice || 'all'} size="sm" variant={on ? 'outline' : 'ghost'} data-slot={`ledger-audit-result-${choice || 'all'}`} aria-pressed={on} onPress={() => setResult(choice)}>
                  {on ? <Check size={12} aria-hidden /> : null}
                  {choice === ''
                    ? t('All')
                    : choice === 'ok'
                      ? t('Flow event: ok')
                      : choice === 'denied'
                        ? t('Flow event: denied')
                        : choice === 'error'
                          ? t('Error')
                          : choice === 'success'
                            ? t('Request: success')
                            : t('Request: deny')}
                </Button>
              )
            })}
          </XStack>
        </YStack>
        <XStack gap="$3" flexWrap="wrap" items="flex-end" minW={0}>
          <YStack gap="$1" minW={0}>
            <Text fontSize="$1" color="$quiet">
              {t('From')}
            </Text>
            <Input data-slot="ledger-audit-from" type="date" aria-label={t('From date')} width={170} value={from} onChangeText={setFrom} />
          </YStack>
          <YStack gap="$1" minW={0}>
            <Text fontSize="$1" color="$quiet">
              {t('To')}
            </Text>
            <Input data-slot="ledger-audit-to" type="date" aria-label={t('To date')} width={170} value={to} onChangeText={setTo} />
          </YStack>
        </XStack>
        {backwards ? (
          <Text data-slot="ledger-audit-range" role="alert" fontSize="$1" color="$ink">
            {t('The first date is after the last date, so nothing can match.')}
          </Text>
        ) : null}
        {flowId !== null ? (
          <YStack gap="$1" minW={0}>
            <Toggle slot="ledger-audit-only" label={t('Only events recorded against this flow')} checked={only} onChange={setOnly} />
            {/*
              The server matches resourceId exactly (sdk/audit/query.go:156-158). The flow id is
              what enable, disable, create, update, delete (apps/auto/auto.go:1255,
              automation.go:931, :1107, :1147) and a durable run's start (auto.go:1415, :1529)
              are written with. An approval is written with its run's id (approval_http.go:92-155)
              and a run started by hand with "<flow>/<run>" (automation.go:1228), so neither matches.
            */}
            <Text fontSize="$1" color="$quiet">
              {t('This keeps turning on, turning off, editing, deleting and run starts. Approval decisions are recorded against the run, not the flow, so they are left out.')}
            </Text>
          </YStack>
        ) : null}
      </Panel>

      {trail.state === 'loading' ? (
        <Loading label={t('Loading audit events')} />
      ) : trail.state === 'failed' ? (
        <Failed problem={trail.problem} onRetry={trail.reload} what={t('The audit trail could not be loaded')} />
      ) : trail.data.events.length === 0 ? (
        <Nothing title={t('No audit events match')} />
      ) : (
        <YStack data-slot="ledger-audit-events" gap="$2.5" minW={0}>
          {trail.data.events.map((event, i) => (
            <EventRow key={`${event.seq ?? ''}:${event.hash || i}`} event={event} />
          ))}
        </YStack>
      )}

      <XStack data-slot="ledger-audit-pager" role="group" aria-label={t('Pages')} gap="$2" items="center" flexWrap="wrap" minW={0}>
        <Button size="sm" variant="outline" data-slot="ledger-audit-previous" disabled={!ready || page <= 1} onPress={() => turn(page - 1)}>
          <ChevronLeft size={14} aria-hidden />
          {t('Previous')}
        </Button>
        <Button size="sm" variant="outline" data-slot="ledger-audit-next" disabled={!more} onPress={() => turn(page + 1)}>
          {t('Next')}
          <ChevronRight size={14} aria-hidden />
        </Button>
        <Text data-slot="ledger-audit-page" role="status" fontSize="$1" color="$quiet">
          {pages === null ? t('Page {page}', { page: format.number(page) }) : t('Page {page} of {pages}', { page: format.number(page), pages: format.number(pages) })}
          {' · '}
          {!ready ? t('reading') : total === null ? t('total not reported') : t(total === 1 ? '{n} event' : '{n} events', { n: format.number(total) })}
        </Text>
      </XStack>
    </Section>
  )
}

/** A stored result as an icon and a word, with the stored word beside it. */
function ResultMark({ result }: { result: string }) {
  const { t } = useI18n()
  if (result === BEGUN) {
    return (
      <XStack data-slot="ledger-audit-result" data-result={result} gap="$1.5" items="center" shrink={0}>
        <CircleDot size={14} aria-hidden />
        <Text fontSize="$2" fontWeight="500" color="$ink">
          {t('Begun')}
        </Text>
        <Text fontSize="$1" color="$quiet">
          {t('recorded before the change ran')}
        </Text>
      </XStack>
    )
  }
  const outcome = RESULT_OUTCOME[result] ?? 'unknown'
  return (
    <XStack data-slot="ledger-audit-result" data-result={result} gap="$1.5" items="center" shrink={0} flexWrap="wrap">
      <OutcomeMark outcome={outcome} said={result} />
      {outcome !== 'unknown' && result ? (
        <Text fontSize="$1" color="$quiet" fontFamily="$mono">
          <bdi dir="ltr">{result}</bdi>
        </Text>
      ) : null}
    </XStack>
  )
}

function EventRow({ event }: { event: AuditEvent }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const who = event.email || event.sub
  // In a support session the platform operator is signed in as the person: sub and email stay the
  // person's, and `act` names who was at the keyboard (sdk/audit/wire.go:37-40, record.go:62-69).
  const operator = event.act ? event.act.name || event.act.sub : ''
  return (
    <Panel slot="ledger-audit-event" tone={RESULT_OUTCOME[event.result] === 'failed' ? 'error' : 'plain'} label={event.action}>
      <XStack gap="$2" items="center" justify="space-between" flexWrap="wrap" minW={0}>
        <Text fontSize="$2" fontWeight="600" color="$ink" fontFamily="$mono" flex={1} minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
          <bdi dir="ltr">{event.action}</bdi>
        </Text>
        <ResultMark result={event.result} />
      </XStack>
      <Stamp at={event.time} />
      {/* A row written before its change ran carries no status (sdk/audit_middleware.go:134): 0 is not a status. */}
      <Fact label={t('HTTP status')}>{event.status ? String(event.status) : undefined}</Fact>
      <Fact label={t('Who')}>
        {operator || who || event.agent ? (
          <>
            {operator ? (
              <>
                {t('Support operator')} <bdi dir="ltr">{operator}</bdi> {who ? t('acting as') : t('acting as a person the platform did not name')}{' '}
              </>
            ) : null}
            {who ? <bdi dir="ltr">{who}</bdi> : null}
            {event.agent ? (
              <>
                {who ? ' ' : ''}
                {t('via')} <bdi dir="ltr">{event.agent}</bdi>
              </>
            ) : null}
          </>
        ) : undefined}
      </Fact>
      {/* Present only on a cross-org action: the org the actor came from, while the row is in the org they acted in (sdk/audit/wire.go:33-36). */}
      {event.home ? (
        <Fact label={t("Actor's home organization")} mono>
          <bdi dir="ltr">{event.home}</bdi>
        </Fact>
      ) : null}
      <Fact label={t('Resource')} mono>
        {event.resource || event.resourceId ? (
          <bdi dir="ltr">
            {event.resource}
            {event.resource && event.resourceId ? ' ' : ''}
            {event.resourceId}
          </bdi>
        ) : undefined}
      </Fact>
      {event.reason ? <Fact label={t('Reason')}>{event.reason}</Fact> : null}
      <Fact label={t('Request id')} mono>
        {event.requestId ? <bdi dir="ltr">{event.requestId}</bdi> : undefined}
      </Fact>
      <XStack>
        <Button size="sm" variant="ghost" data-slot="ledger-audit-more" aria-expanded={open} onPress={() => setOpen((was) => !was)}>
          {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
          {open ? t('Hide request and chain') : t('Show request and chain')}
        </Button>
      </XStack>
      {open ? (
        <YStack data-slot="ledger-audit-chain" gap="$1.5" p="$2.5" rounded="$3" borderWidth={1} borderColor="$edge" bg="$background" minW={0}>
          <Fact label={t('Request')} mono>
            {event.method || event.path ? (
              <bdi dir="ltr">
                {event.method}
                {event.method && event.path ? ' ' : ''}
                {event.path}
              </bdi>
            ) : undefined}
          </Fact>
          <Fact label={t('Sequence')} mono>
            {event.seq === null ? undefined : <bdi dir="ltr">{String(event.seq)}</bdi>}
          </Fact>
          <Fact label={t('Hash')} mono>
            {event.hash ? <bdi dir="ltr">{event.hash}</bdi> : undefined}
          </Fact>
          <Fact label={t('Previous hash')} mono>
            {event.prevHash ? <bdi dir="ltr">{event.prevHash}</bdi> : undefined}
          </Fact>
          <Text fontSize="$1" color="$quiet">
            {t("Each row's hash covers the hash of the row before it, which is what shows the trail was not edited. This screen shows these values as sent; it does not check them.")}
          </Text>
        </YStack>
      ) : null}
    </Panel>
  )
}
