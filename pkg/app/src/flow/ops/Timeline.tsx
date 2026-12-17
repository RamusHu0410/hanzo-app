'use client'

/**
 * Runs — what ran, how it ended, and what can be done about it.
 *
 * Two sections, because the platform keeps two kinds of run and they are not alike:
 *
 *   1. Durable runs (`/v1/auto`). Stored by the platform. Each reports ONE status
 *      for the whole run and no steps. Read with `client.runs` (GET /v1/auto/runs);
 *      a single run is read again with `client.run` (GET /v1/auto/runs/{id}), where
 *      the server asks the durable engine about a run still in flight before it
 *      answers. That re-read is the only action this screen can offer: the platform
 *      serves no retry, no cancel, no step timeline and no cost for a durable run,
 *      and each of those is drawn as unavailable rather than as a button.
 *
 *   2. Canvas runs (`/v1/flow`). The step-by-step trace that exists today. Read
 *      with `client.canvasWorkflows` (GET /v1/flow/workflows) and `client.canvasRuns`
 *      (GET /v1/flow/runs?workflow=). These traces are held in the server's memory:
 *      the latest 50 for a workflow, gone when the service restarts.
 *
 * Nothing here runs a flow, nothing is read on a timer, and a status on screen
 * is always one the server sent.
 */

import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import type { Format, Say } from '@hanzo/i18n'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Picker, Text } from '@hanzo/ui'
import { Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, RefreshCw, SkipForward, TriangleAlert, XCircle, type LucideIcon } from 'lucide-react'
import { outcome, settled, type CanvasRun, type CanvasStep, type DurableRun, type FlowClient, type Outcome } from '../contract'
import { Fact, Failed, Heading, Loading, Nothing, Notice, OutcomeMark, Panel, Raw, Screen, Stamp, Unavailable, explain, outcomeLabel, useAct, useLoad } from './kit'

/** How many durable runs one read asks for. The filter searches this page and no further. */
const PAGE = 100

const RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

type Filter = 'all' | 'attention' | 'waiting' | 'running'

const FILTERS: readonly Filter[] = ['all', 'attention', 'waiting', 'running']

/** A run that ended badly, or in a way this app cannot read. */
const needsAttention = (o: Outcome): boolean => o === 'failed' || o === 'timed_out' || o === 'refused' || o === 'unknown'

/** A run that is still going, or may be. */
const inFlight = (o: Outcome): boolean => o === 'running' || o === 'queued' || o === 'waiting'

/**
 * Whether the server asks the durable engine about this run before it answers a
 * read: only a run that has not ended and is not waiting on a person
 * (hanzoai/cloud apps/auto auto.go, getRun). For every other run it answers from
 * its own record.
 */
const asksEngine = (o: Outcome): boolean => !settled(o) && o !== 'waiting'

const matches = (filter: Filter, o: Outcome): boolean => (filter === 'all' ? true : filter === 'attention' ? needsAttention(o) : filter === 'waiting' ? o === 'waiting' : o === 'running')

/** A durable status in words; an unrecognised one keeps the server's own word beside it. */
function word(status: string, t: Say): string {
  const o = outcome(status)
  return o === 'unknown' && status ? t('Unknown ({said})', { said: status }) : outcomeLabel(o, t)
}

/** A length of time worked out from two moments the server sent. */
function span(ms: number, t: Say, format: Format): string {
  if (ms < 1000) return t('{n} ms', { n: format.number(ms) })
  if (ms < 60_000) return t('{n} s', { n: format.number(ms / 1000, { maximumFractionDigits: 1 }) })
  const seconds = Math.round(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return t('{m} min {s} s', { m: minutes, s: seconds % 60 })
  return t('{h} h {m} min', { h: Math.floor(minutes / 60), m: minutes % 60 })
}

/** What a check of one run came to, said beside that run. */
interface Said {
  tone: 'done' | 'error'
  text: string
}

/** What this screen learned after the list was read: newer answers for single runs, and what each check said. */
interface Checked {
  /** The list these answers belong to. A new read of the list supersedes them. */
  base: DurableRun[] | null
  runs: Record<string, DurableRun>
  said: Record<string, Said>
}

const NOTHING_CHECKED: Checked = { base: null, runs: {}, said: {} }

export function Timeline({ client, flowId, focusRunId }: { client: FlowClient; flowId: string | null; focusRunId?: string | null }) {
  const { t } = useI18n()
  const runs = useLoad((signal) => client.runs({ flowId: flowId ?? undefined, limit: PAGE }, signal), `runs:${flowId ?? ''}`)
  const reading = runs.state === 'loading' || runs.refreshing

  return (
    <Screen
      slot="flow-ops-timeline"
      title={t('Runs')}
      lede={
        flowId
          ? t('The latest {count} runs of this flow, newest first. Nothing here refreshes on its own.', { count: PAGE })
          : t('Your latest {count} runs across every flow in this organization, most recently updated first. Nothing here refreshes on its own.', { count: PAGE })
      }
      actions={
        <Button size="sm" variant="outline" data-slot="flow-ops-runs-refresh" disabled={reading} aria-busy={runs.refreshing || undefined} onPress={runs.reload}>
          <RefreshCw size={14} aria-hidden />
          {runs.refreshing ? t('Refreshing') : t('Refresh')}
        </Button>
      }
    >
      <YStack data-slot="flow-ops-durable" gap="$3" minW={0}>
        <YStack gap="$1">
          <Heading>{t('Durable runs')}</Heading>
          <Text fontSize="$2" color="$quiet">
            {t('Stored by the platform. Each run reports one status for the whole run.')}
          </Text>
        </YStack>
        {runs.state === 'loading' ? (
          <Loading label={t('Loading runs')} />
        ) : runs.state === 'failed' ? (
          <Failed problem={runs.problem} onRetry={runs.reload} what={t('Runs could not be loaded')} />
        ) : (
          <Durable client={client} page={runs.data} focusRunId={focusRunId ?? null} />
        )}
      </YStack>

      <Canvas client={client} />
    </Screen>
  )
}

// ── Durable runs ────────────────────────────────────────────────────────────

function Durable({ client, page, focusRunId }: { client: FlowClient; page: DurableRun[]; focusRunId: string | null }) {
  const { t } = useI18n()
  const act = useAct()
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const [checked, setChecked] = useState<Checked>(NOTHING_CHECKED)
  const toggles = useRef(new Map<string, HTMLElement>())
  const focused = useRef<string | null>(null)

  // Answers from a check belong to the list they were made against; a fresh list is newer than all of them.
  const mine = checked.base === page ? checked : NOTHING_CHECKED
  const rows = page.map((run) => mine.runs[run.id] ?? run)
  // A run just checked stays in view with what the check said, even when its new status no longer matches the filter.
  const shown = rows.filter((run) => matches(filter, outcome(run.status)) || mine.said[run.id] !== undefined)
  const present = focusRunId !== null && page.some((run) => run.id === focusRunId)

  useEffect(() => {
    if (!focusRunId || !present || focused.current === focusRunId) return
    if (filter !== 'all') {
      setFilter('all')
      return
    }
    focused.current = focusRunId
    setOpen((was) => new Set(was).add(focusRunId))
    const toggle = toggles.current.get(focusRunId)
    toggle?.focus({ preventScroll: true })
    // Brought into view at once: `instant` overrides a smooth-scrolling container.
    toggle?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' as ScrollBehavior })
  }, [focusRunId, present, filter])

  const choose = (next: Filter) => {
    setFilter(next)
    setChecked((was) => (was.base === page ? { ...was, said: {} } : NOTHING_CHECKED))
  }

  const flip = (id: string) =>
    setOpen((was) => {
      const next = new Set(was)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const check = (run: DurableRun) =>
    act.run(`check:${run.id}`, async () => {
      const say = (said: Said, fresh?: DurableRun) =>
        setChecked((was) => {
          const kept = was.base === page ? was : NOTHING_CHECKED
          return { base: page, runs: fresh ? { ...kept.runs, [run.id]: fresh } : kept.runs, said: { ...kept.said, [run.id]: said } }
        })
      const reply = await client.run(run.id)
      if (!reply.ok) return say({ tone: 'error', text: explain(reply.problem, t) })
      // An answer about some other run is not an answer about this one.
      if (reply.data.id !== run.id) return say({ tone: 'error', text: explain({ status: 200, code: 'malformed_answer', detail: '' }, t) })
      const fresh = reply.data
      say(
        {
          tone: 'done',
          text: fresh.status === run.status ? t('Status confirmed: {status}', { status: word(fresh.status, t) }) : t('Status changed from {before} to {after}', { before: word(run.status, t), after: word(fresh.status, t) }),
        },
        fresh,
      )
    })

  if (page.length === 0)
    return (
      <>
        {focusRunId ? <Missing id={focusRunId} /> : null}
        <Nothing title={t('No runs yet')} body={t('A run appears here once a flow has been started, by its trigger or by a person.')} />
      </>
    )

  const filterName = (f: Filter): string => (f === 'all' ? t('All') : f === 'attention' ? t('Needs attention') : f === 'waiting' ? t('Waiting') : t('Running'))

  return (
    <YStack gap="$3" minW={0}>
      <YStack gap="$2" minW={0}>
        <XStack data-slot="flow-ops-runs-filter" role="group" aria-label={t('Show, in the latest {count} runs', { count: PAGE })} gap="$2" items="center" flexWrap="wrap" minW={0}>
          <Text fontSize="$2" color="$soft">
            {t('Show, in the latest {count} runs', { count: PAGE })}
          </Text>
          {FILTERS.map((f) => {
            const on = filter === f
            return (
              <Button key={f} size="sm" variant={on ? 'outline' : 'ghost'} data-slot={`flow-ops-runs-filter-${f}`} aria-pressed={on} onPress={() => choose(f)}>
                {on ? <Check size={13} aria-hidden /> : null}
                {filterName(f)}
              </Button>
            )
          })}
        </XStack>
        <Unavailable gap="runFilter" inline />
        <Text fontSize="$1" color="$quiet" role="status" data-slot="flow-ops-runs-count">
          {t('{shown} of {total} runs shown', { shown: shown.length, total: rows.length })}
        </Text>
      </YStack>

      {focusRunId && !present ? <Missing id={focusRunId} /> : null}

      {shown.length === 0 ? (
        <Nothing title={t('No runs match this filter')} body={t('Only the latest {count} runs were searched.', { count: PAGE })} />
      ) : (
        <YStack role="list" aria-label={t('Durable runs')} gap="$2.5" minW={0}>
          {shown.map((run) => (
            <YStack key={run.id} role="listitem" minW={0}>
              <Run
                run={run}
                expanded={open.has(run.id)}
                onFlip={() => flip(run.id)}
                said={mine.said[run.id]}
                busy={act.busy}
                onCheck={() => void check(run)}
                toggleRef={(el) => {
                  if (el) toggles.current.set(run.id, el)
                  else toggles.current.delete(run.id)
                }}
              />
            </YStack>
          ))}
        </YStack>
      )}
    </YStack>
  )
}

/** The run a link pointed at is not among the runs that were read. */
function Missing({ id }: { id: string }) {
  const { t } = useI18n()
  return (
    <Text fontSize="$2" color="$soft" role="status" data-slot="flow-ops-run-missing" $platform-web={{ overflowWrap: 'anywhere' }}>
      {t('The run you followed is not in the latest {count} runs:', { count: PAGE })} <bdi dir="ltr">{id}</bdi>
    </Text>
  )
}

function Run({
  run,
  expanded,
  onFlip,
  said,
  busy,
  onCheck,
  toggleRef,
}: {
  run: DurableRun
  expanded: boolean
  onFlip: () => void
  said: Said | undefined
  busy: string | null
  onCheck: () => void
  toggleRef: (el: HTMLElement | null) => void
}) {
  const { t, format } = useI18n()
  const o = outcome(run.status)
  const checking = busy === `check:${run.id}`
  const engine = asksEngine(o)
  const took = run.startTime !== null && run.finishTime !== null && run.finishTime >= run.startTime ? run.finishTime - run.startTime : null
  const body = `flow-ops-run-body-${run.id}`

  return (
    <Panel slot={`flow-ops-run-${run.id}`} tone={o === 'failed' || o === 'timed_out' || o === 'refused' ? 'error' : o === 'waiting' || o === 'unknown' ? 'attention' : 'plain'}>
      <XStack
        render="button"
        {...{ type: 'button' }}
        ref={toggleRef as never}
        data-slot={`flow-ops-run-toggle-${run.id}`}
        aria-expanded={expanded}
        aria-controls={expanded ? body : undefined}
        aria-label={t('Run {id}: {status}', { id: run.id, status: word(run.status, t) })}
        onClick={onFlip}
        items="center"
        gap="$2"
        flexWrap="wrap"
        minW={0}
        bg="transparent"
        borderWidth={0}
        p={0}
        cursor="pointer"
        focusVisibleStyle={RING}
      >
        {expanded ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        <OutcomeMark outcome={o} said={run.status} />
        <Text fontSize="$2" color="$soft" fontFamily="$mono" text="start" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
          <bdi dir="ltr">{run.id}</bdi>
        </Text>
      </XStack>

      <XStack gap="$3" rowGap="$1" flexWrap="wrap" items="baseline" minW={0}>
        <Fact label={t('Flow')} mono>
          {run.flowId ? <bdi dir="ltr">{run.flowId}</bdi> : null}
        </Fact>
        <Fact label={t('Version')} mono>
          {run.flowVersionId ? <bdi dir="ltr">{run.flowVersionId}</bdi> : null}
        </Fact>
        <Stamp at={run.startTime} label={t('Started')} />
        <Stamp at={run.finishTime} label={t('Finished')} />
        {took !== null ? <Fact label={t('Duration')}>{span(took, t, format)}</Fact> : null}
      </XStack>

      {expanded ? (
        <YStack id={body} data-slot={body} gap="$2.5" pt="$1" minW={0}>
          <Unavailable gap="durableSteps" />

          <YStack data-slot={`flow-ops-run-check-${run.id}`} gap="$2" items="flex-start" minW={0}>
            <Text fontSize="$1" color="$soft">
              {engine
                ? t('The platform asks the durable engine about this run before it answers. If the engine does not answer, the platform sends the status it last stored and does not say so.')
                : o === 'waiting'
                  ? t('A run waiting on an approval is answered from the platform record: the engine is not asked.')
                  : t('This run has ended, so the platform answers from its own record: the engine is not asked again.')}
            </Text>
            <Button size="sm" variant="outline" data-slot={`flow-ops-run-check-button-${run.id}`} disabled={busy !== null} aria-busy={checking || undefined} onPress={onCheck}>
              <RefreshCw size={14} aria-hidden />
              {checking ? t('Checking') : engine ? t('Check with the engine') : t('Read status again')}
            </Button>
            {said ? <Notice tone={said.tone}>{said.text}</Notice> : null}
          </YStack>

          {o === 'timed_out' || o === 'unknown' ? (
            <XStack data-slot={`flow-ops-run-partial-${run.id}`} role="note" gap="$2" items="flex-start" p="$2.5" rounded="$3" borderWidth={1} borderColor="var(--border-strong)" minW={0}>
              <YStack pt="$0.5" shrink={0}>
                <TriangleAlert size={14} aria-hidden />
              </YStack>
              <Text fontSize="$2" color="$ink" flex={1} minW={0}>
                {o === 'timed_out'
                  ? t('Warning: this run timed out. Some of its steps may have run, and their effects are not known. Starting the flow again could repeat them.')
                  : t('Warning: the platform sent a status this screen does not recognise. Some steps may have run, and their effects are not known. Starting the flow again could repeat them.')}
              </Text>
            </XStack>
          ) : null}

          {needsAttention(o) ? <Unavailable gap="retry" /> : null}
          {inFlight(o) ? <Unavailable gap="cancel" /> : null}

          {o === 'waiting' ? (
            <Text fontSize="$2" color="$soft" data-slot={`flow-ops-run-waiting-${run.id}`}>
              {t('This run waits on an approval. It is decided in the Inbox, not here.')}
            </Text>
          ) : null}

          <Unavailable gap="runCost" inline />
        </YStack>
      ) : null}
    </Panel>
  )
}

// ── Canvas runs ─────────────────────────────────────────────────────────────

function Canvas({ client }: { client: FlowClient }) {
  const { t } = useI18n()
  const workflows = useLoad((signal) => client.canvasWorkflows(signal), 'canvas-workflows')
  const [chosen, setChosen] = useState('')
  const list = workflows.state === 'ready' ? workflows.data : []
  // Only a workflow the server traces can be read, whatever the select was told.
  const subject = list.find((w) => w.id === chosen && w.traced) ?? null
  const untraced = list.filter((w) => !w.traced).length

  return (
    <YStack data-slot="flow-ops-canvas" gap="$3" minW={0}>
      <YStack gap="$1">
        <Heading>{t('Canvas runs (held in memory)')}</Heading>
        <Text fontSize="$2" color="$quiet">
          {t('A workflow drawn on the canvas is traced step by step when it runs. These traces are separate from the durable runs above.')}
        </Text>
      </YStack>
      <Unavailable gap="canvasHistory" />

      {workflows.state === 'loading' ? (
        <Loading label={t('Loading canvas workflows')} rows={1} />
      ) : workflows.state === 'failed' ? (
        <Failed problem={workflows.problem} onRetry={workflows.reload} what={t('Canvas workflows could not be loaded')} />
      ) : list.length === 0 ? (
        <Nothing title={t('No canvas workflows')} body={t('A workflow drawn on the canvas appears here once it is saved.')} />
      ) : (
        <>
          <YStack gap="$1.5" maxW={320} minW={0}>
            <Text render="label" {...{ htmlFor: 'flow-ops-canvas-workflow' }} fontSize="$2" color="$soft">
              {t('Canvas workflow')}
            </Text>
            <Picker id="flow-ops-canvas-workflow" data-slot="flow-ops-canvas-workflow" size="sm" value={subject ? subject.id : ''} placeholder={t('Choose a workflow')} onChange={(e) => setChosen(e.target.value)}>
              {list.map((w) => (
                <option key={w.id} value={w.id} disabled={!w.traced}>
                  {w.traced ? w.name || w.id : t('{name} (no step trace: not a hanzo.flow/v1 graph)', { name: w.name || w.id })}
                </option>
              ))}
            </Picker>
          </YStack>
          {untraced > 0 ? (
            <Text fontSize="$1" color="$quiet" data-slot="flow-ops-canvas-untraced">
              {t('{count} listed with no step trace cannot be chosen: only a hanzo.flow/v1 graph is traced.', { count: untraced })}
            </Text>
          ) : null}
          {subject ? <CanvasRuns key={subject.id} client={client} workflowId={subject.id} /> : null}
        </>
      )}
    </YStack>
  )
}

function CanvasRuns({ client, workflowId }: { client: FlowClient; workflowId: string }) {
  const { t } = useI18n()
  const runs = useLoad((signal) => client.canvasRuns(workflowId, signal), `canvas-runs:${workflowId}`)
  const [open, setOpen] = useState<Record<string, boolean>>({})

  if (runs.state === 'loading') return <Loading label={t('Loading canvas runs')} rows={2} />
  if (runs.state === 'failed') return <Failed problem={runs.problem} onRetry={runs.reload} what={t('Canvas runs could not be loaded')} />

  return (
    <YStack data-slot="flow-ops-canvas-runs" gap="$2.5" minW={0}>
      <XStack>
        <Button size="sm" variant="outline" data-slot="flow-ops-canvas-refresh" disabled={runs.refreshing} aria-busy={runs.refreshing || undefined} onPress={runs.reload}>
          <RefreshCw size={14} aria-hidden />
          {runs.refreshing ? t('Reading canvas runs') : t('Read canvas runs again')}
        </Button>
      </XStack>
      {runs.data.length === 0 ? (
        <Nothing title={t('No canvas runs in memory')} body={t('The server holds no runs of this workflow. Either it has not run since the service last started, or it has never run.')} />
      ) : (
        <YStack role="list" aria-label={t('Canvas runs (held in memory)')} gap="$2.5" minW={0}>
          {runs.data.map((run, i) => (
            <YStack key={run.id} role="listitem" minW={0}>
              <CanvasRunRow run={run} expanded={open[run.id] ?? i === 0} onFlip={() => setOpen((was) => ({ ...was, [run.id]: !(was[run.id] ?? i === 0) }))} />
            </YStack>
          ))}
        </YStack>
      )}
    </YStack>
  )
}

/** A canvas run's status as an outcome: the two words the server documents, and nothing guessed beyond them. */
const canvasOutcome = (status: string): Outcome => (status === 'completed' ? 'succeeded' : status === 'failed' ? 'failed' : 'unknown')

function CanvasRunRow({ run, expanded, onFlip }: { run: CanvasRun; expanded: boolean; onFlip: () => void }) {
  const { t } = useI18n()
  const o = canvasOutcome(run.status)
  const body = `flow-ops-canvas-steps-${run.id}`
  const status = o === 'unknown' && run.status ? t('Unknown ({said})', { said: run.status }) : outcomeLabel(o, t)

  return (
    <Panel slot={`flow-ops-canvas-run-${run.id}`} tone={o === 'failed' ? 'error' : o === 'unknown' ? 'attention' : 'plain'}>
      <XStack
        render="button"
        {...{ type: 'button' }}
        data-slot={`flow-ops-canvas-run-toggle-${run.id}`}
        aria-expanded={expanded}
        aria-controls={expanded ? body : undefined}
        aria-label={t('Steps of canvas run {id}: {status}', { id: run.id, status })}
        onClick={onFlip}
        items="center"
        gap="$2"
        flexWrap="wrap"
        minW={0}
        bg="transparent"
        borderWidth={0}
        p={0}
        cursor="pointer"
        focusVisibleStyle={RING}
      >
        {expanded ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        <OutcomeMark outcome={o} said={run.status} />
        <Text fontSize="$2" color="$soft" fontFamily="$mono" text="start" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
          <bdi dir="ltr">{run.id}</bdi>
        </Text>
      </XStack>

      <XStack gap="$3" rowGap="$1" flexWrap="wrap" items="baseline" minW={0}>
        <Stamp at={run.startedAt} label={t('Started')} />
        <Stamp at={run.completedAt} label={t('Completed')} />
        <Fact label={t('Total latency')}>{run.totalLatencyMs !== null ? t('{n} ms', { n: run.totalLatencyMs }) : null}</Fact>
      </XStack>
      <Fact label={t('Summary')}>{run.summary}</Fact>

      {o === 'failed' ? <Unavailable gap="retry" inline /> : null}

      {expanded ? (
        <YStack id={body} data-slot={body} gap="$2" pt="$1" minW={0}>
          {run.steps.length === 0 ? (
            <Text fontSize="$2" color="$soft" data-slot="flow-ops-canvas-no-steps">
              {t('The server recorded no steps for this run.')}
            </Text>
          ) : (
            <YStack render="ol" role="list" aria-label={t('Steps, in the order the server sent them')} gap="$2" p={0} m={0} minW={0} $platform-web={{ listStyleType: 'none' }}>
              {run.steps.map((step, i) => (
                <Step key={`${i}:${step.id}`} step={step} index={i + 1} />
              ))}
            </YStack>
          )}
        </YStack>
      ) : null}
    </Panel>
  )
}

const STEP: Record<'completed' | 'skipped' | 'failed', { icon: LucideIcon; tone: string }> = {
  completed: { icon: CheckCircle2, tone: 'var(--state-online)' },
  skipped: { icon: SkipForward, tone: '$quiet' },
  failed: { icon: XCircle, tone: 'var(--state-error)' },
}

function Step({ step, index }: { step: CanvasStep; index: number }) {
  const { t } = useI18n()
  const [shown, setShown] = useState(false)
  const known = step.status === 'completed' || step.status === 'skipped' || step.status === 'failed' ? step.status : null
  const Icon = known ? STEP[known].icon : CircleHelp
  const name = step.label || step.id
  const output = `flow-ops-canvas-step-output-${index}-${step.id}`

  return (
    <YStack render="li" data-slot="flow-ops-canvas-step" data-status={step.status} gap="$1.5" p="$2.5" rounded="$3" borderWidth={1} borderColor={known === 'failed' ? 'var(--state-error)' : '$edge'} minW={0}>
      <XStack gap="$2" rowGap="$1" items="center" flexWrap="wrap" minW={0}>
        <Text fontSize="$1" color="$quiet" fontFamily="$mono" shrink={0}>
          {t('{n}.', { n: index })}
        </Text>
        <Text fontSize="$2" fontWeight="500" color="$ink" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
          {name ? <bdi>{name}</bdi> : t('not reported')}
        </Text>
        <XStack data-slot="flow-ops-canvas-step-status" gap="$1.5" items="center" shrink={0}>
          <Icon size={14} color={known ? STEP[known].tone : '$ink'} aria-hidden />
          <Text fontSize="$2" color="$ink">
            {known === 'completed' ? t('Completed') : known === 'skipped' ? t('Skipped') : known === 'failed' ? t('Failed') : t('Unknown')}
          </Text>
          {known === null && step.status ? (
            <Text fontSize="$1" color="$quiet">
              <bdi dir="ltr">{step.status}</bdi>
            </Text>
          ) : null}
        </XStack>
      </XStack>

      <XStack gap="$3" rowGap="$1" flexWrap="wrap" items="baseline" minW={0}>
        <Fact label={t('Kind')} mono>
          {step.kind ? <bdi dir="ltr">{step.kind}</bdi> : null}
        </Fact>
        <Fact label={t('Latency')}>{step.latencyMs !== null ? t('{n} ms', { n: step.latencyMs }) : null}</Fact>
        {step.branch ? (
          <Fact label={t('Branch')} mono>
            <bdi dir="ltr">{step.branch}</bdi>
          </Fact>
        ) : null}
      </XStack>

      {step.error ? (
        <XStack data-slot="flow-ops-canvas-step-error" gap="$2" items="flex-start" minW={0}>
          <YStack pt="$0.5" shrink={0}>
            <TriangleAlert size={13} color="var(--state-error)" aria-hidden />
          </YStack>
          <Text fontSize="$2" color="var(--state-error)" flex={1} minW={0} $platform-web={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {t('Error:')} {step.error}
          </Text>
        </XStack>
      ) : null}

      {step.output === undefined ? (
        <Fact label={t('Output')} />
      ) : (
        <YStack gap="$1.5" items="flex-start" minW={0}>
          <XStack
            render="button"
            {...{ type: 'button' }}
            data-slot="flow-ops-canvas-step-output-toggle"
            aria-expanded={shown}
            aria-controls={shown ? output : undefined}
            aria-label={t('Output of step {n}', { n: index })}
            onClick={() => setShown((was) => !was)}
            items="center"
            gap="$1.5"
            bg="transparent"
            borderWidth={0}
            p={0}
            cursor="pointer"
            focusVisibleStyle={RING}
          >
            {shown ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
            <Text fontSize="$1" color="$soft">
              {t('Output')}
            </Text>
          </XStack>
          {shown ? (
            <YStack id={output} width="100%" minW={0}>
              <Raw value={step.output} label={t('Output of step {n}, as the server sent it', { n: index })} />
            </YStack>
          ) : null}
        </YStack>
      )}
    </YStack>
  )
}
