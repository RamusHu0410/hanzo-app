'use client'

/**
 * Inbox — the runs that are waiting for a person's decision, and the approval
 * each one holds.
 *
 * The platform has no list of open approvals (GAPS.approvalList), so this screen
 * assembles one: it reads the latest runs (`client.runs`), keeps those whose
 * status reads as waiting, and asks each in turn for the approval it is parked on
 * (`client.approval`: `POST /v1/auto/runs/{id}/resume` with nothing presented,
 * which answers 428 with the record and decides nothing). A decision presents the
 * id and digest that were shown (`client.decide`). What a card says after a
 * decision is the server's own answer, never a guess made before it.
 *
 * Operations: `runs`, `approval`, `decide`.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, Button, Label, Text, Textarea } from '@hanzo/ui'
import { Ban, Check, CircleDashed, Hourglass, RefreshCw, TimerOff, X } from 'lucide-react'
import { outcome, type Approval, type ApprovalLookup, type DurableRun, type FlowClient } from '../contract'
import { Fact, Failed, Heading, Loading, Nothing, Notice, Panel, Raw, Screen, Stamp, Unavailable, explain, useAct, useLoad } from './kit'

export interface InboxProps {
  client: FlowClient
  /** Opens a run where its timeline is drawn. Without it no "Open run" control is drawn. */
  onOpenRun?: (runId: string, flowId: string) => void
}

/** How many of the latest runs are searched for waiting ones. */
const LATEST = 100
/** How many runs are asked for their approval at once. */
const ASKING = 4
/** The longest note this screen sends. The platform bounds the whole body at 64 KiB. */
const NOTE_MAX = 2000

type Decision = 'approve' | 'deny'

/** A waiting run and what asking it for its approval found. */
interface Row {
  run: DurableRun
  lookup: ApprovalLookup
}

/** The rows read for one answer of the run list. */
interface Snapshot {
  of: DurableRun[]
  rows: Row[]
}

/** What a decision came to, when the row it was made on is no longer listed. */
type Result = { kind: 'decided'; run: DurableRun; decision: string; resumed: boolean } | { kind: 'hidden'; run: DurableRun }

/** Asks one run for its approval. A lookup that did not finish is a failure, never an empty answer. */
async function ask(client: FlowClient, runId: string, signal?: AbortSignal): Promise<ApprovalLookup> {
  try {
    return await client.approval(runId, signal)
  } catch {
    return { state: 'failed', problem: { status: 0, code: '', detail: '' } }
  }
}

/** Asks every run, at most `ASKING` at a time, and answers in the order of `runs`. */
async function askAll(client: FlowClient, runs: DurableRun[], signal: AbortSignal): Promise<ApprovalLookup[]> {
  const found: ApprovalLookup[] = new Array<ApprovalLookup>(runs.length)
  let next = 0
  const worker = async () => {
    while (next < runs.length && !signal.aborted) {
      const i = next++
      found[i] = await ask(client, runs[i].id, signal)
    }
  }
  await Promise.all(Array.from({ length: Math.min(ASKING, runs.length) }, worker))
  return found
}

const past = (approval: Approval, clock: number): boolean => approval.expiresAt !== null && approval.expiresAt <= clock

export function Inbox({ client, onOpenRun }: InboxProps) {
  const { t } = useI18n()
  const via = useRef(client)
  via.current = client
  const list = useLoad((signal) => client.runs({ limit: LATEST }, signal), 'inbox')
  const { busy, run: act } = useAct()
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  /** This device's clock, read when an answer lands or a decision is opened. No timer moves it. */
  const [clock, setClock] = useState(() => Date.now())
  /** Why a decision on a run was refused, in the platform's words, by run id. */
  const [said, setSaid] = useState<Record<string, string>>({})
  /** Approvals the platform answered as expired, with its sentence, by approval id. */
  const [lapsed, setLapsed] = useState<Record<string, string>>({})
  const [results, setResults] = useState<Result[]>([])
  const resultsAt = useRef<HTMLElement | null>(null)

  // Lookups made outside the batch (one row read again) stop with the screen.
  const gone = useRef<AbortController | null>(null)
  useEffect(() => {
    const stop = new AbortController()
    gone.current = stop
    return () => stop.abort()
  }, [])

  const listed = list.state === 'ready' ? list.data : null
  useEffect(() => {
    if (!listed) return
    const stop = new AbortController()
    const waiting = listed.filter((r) => outcome(r.status) === 'waiting')
    void askAll(via.current, waiting, stop.signal).then((found) => {
      if (stop.signal.aborted) return
      setClock(Date.now())
      setSnapshot({ of: listed, rows: waiting.map((run, i) => ({ run, lookup: found[i] })) })
    })
    return () => stop.abort()
  }, [listed])

  /** True while the rows on screen are older than the read in flight. */
  const reading = list.refreshing || (listed !== null && snapshot !== null && snapshot.of !== listed)
  const locked = busy !== null || reading

  const put = useCallback((runId: string, lookup: ApprovalLookup) => {
    setSnapshot((s) => (s ? { of: s.of, rows: s.rows.map((row) => (row.run.id === runId ? { run: row.run, lookup } : row)) } : s))
  }, [])

  const hush = useCallback((runId: string) => {
    setSaid((was) => {
      if (!(runId in was)) return was
      const { [runId]: _dropped, ...rest } = was
      return rest
    })
  }, [])

  /** Reads one run's approval again and puts the answer in its row. */
  const reread = useCallback(
    async (run: DurableRun) => {
      const signal = gone.current?.signal
      const lookup = await ask(via.current, run.id, signal)
      if (signal?.aborted) return
      setClock(Date.now())
      put(run.id, lookup)
    },
    [put],
  )

  const reload = list.reload
  const decide = useCallback(
    (run: DurableRun, approval: Approval, decision: Decision, note: string) =>
      act(`${decision}:${run.id}`, async () => {
        const result = await via.current.decide(run.id, approval, decision, note).catch(() => ({ state: 'failed' as const, problem: { status: 0, code: '', detail: '' } }))
        if (gone.current?.signal.aborted) return
        switch (result.state) {
          case 'decided':
            hush(run.id)
            setResults((was) => [...was, { kind: 'decided', run, decision: result.decision, resumed: result.resumed }])
            setSnapshot((s) => (s ? { of: s.of, rows: s.rows.filter((row) => row.run.id !== run.id) } : s))
            reload()
            return
          case 'conflict':
            setSaid((was) => ({ ...was, [run.id]: explain({ status: 409, code: '', detail: result.detail }, t) }))
            await reread(run)
            return
          case 'expired':
            hush(run.id)
            setLapsed((was) => ({ ...was, [approval.id]: explain({ status: 410, code: '', detail: result.detail }, t) }))
            return
          case 'forbidden':
            hush(run.id)
            put(run.id, { state: 'forbidden', detail: result.detail })
            return
          case 'hidden':
            hush(run.id)
            put(run.id, { state: 'hidden' })
            setResults((was) => [...was, { kind: 'hidden', run }])
            return
          case 'failed':
            setSaid((was) => ({ ...was, [run.id]: explain(result.problem, t) }))
        }
      }),
    [act, hush, put, reread, reload, t],
  )

  // A decision's answer replaces the card it was made on, so focus goes to the answer.
  const told = results.length
  useEffect(() => {
    if (told > 0) resultsAt.current?.focus?.()
  }, [told])

  const refresh = () => {
    if (locked) return
    setSaid({})
    setResults([])
    reload()
  }

  const rows = snapshot ? snapshot.rows.filter((row) => row.lookup.state !== 'hidden') : []
  const hidden = snapshot ? snapshot.rows.length - rows.length : 0

  return (
    <Screen
      slot="flow-ops-inbox"
      title={t('Inbox')}
      lede={t('Runs that wait for a person to decide. This inbox is assembled by asking each waiting run among the latest {count} runs.', { count: LATEST })}
      actions={
        <Button size="sm" variant="outline" data-slot="flow-ops-inbox-refresh" disabled={locked || list.state === 'loading'} onPress={refresh}>
          <RefreshCw size={14} aria-hidden />
          {t('Refresh')}
        </Button>
      }
    >
      <Unavailable gap="approvalList" />

      {results.length > 0 ? (
        <YStack ref={resultsAt as never} tabIndex={-1} data-slot="flow-ops-inbox-results" role="group" aria-label={t('Decisions made here')} gap="$2" minW={0}>
          {results.map((result, i) => (
            <Notice key={`${result.run.id}:${i}`} tone={result.kind === 'decided' ? 'done' : 'error'}>
              {result.kind === 'hidden'
                ? t('Hanzo Cloud answered that this run is not visible to you. Only an organization admin on their own sign-in can decide approvals.')
                : result.decision === 'approved'
                  ? result.resumed
                    ? t('Approved. The run was released to continue.')
                    : t('Approved. Hanzo Cloud did not report the run as released.')
                  : result.decision === 'denied'
                    ? result.resumed
                      ? t('Denied. Hanzo Cloud reported the run as released.')
                      : t('Denied. The run was not released.')
                    : result.resumed
                      ? t('Hanzo Cloud recorded the decision as {decision}. The run was released.', { decision: result.decision })
                      : t('Hanzo Cloud recorded the decision as {decision}. The run was not released.', { decision: result.decision })}{' '}
              <bdi dir="ltr">{result.run.id}</bdi>
            </Notice>
          ))}
        </YStack>
      ) : null}

      {list.state === 'loading' ? (
        <Loading label={t('Loading the latest runs')} />
      ) : list.state === 'failed' ? (
        <Failed problem={list.problem} onRetry={reload} what={t('The runs could not be loaded')} />
      ) : snapshot === null ? (
        <Loading label={t('Asking each waiting run for its approval')} />
      ) : snapshot.rows.length === 0 ? (
        <Nothing title={t('Nothing is waiting for a decision')} body={t('None of the latest {count} runs listed for you is waiting.', { count: LATEST })} />
      ) : (
        <YStack data-slot="flow-ops-inbox-list" gap="$2.5" minW={0}>
          {reading ? (
            <Text role="status" data-slot="flow-ops-inbox-reading" fontSize="$1" color="$quiet">
              {t('Asking the waiting runs again. Decisions are held until the answers are in.')}
            </Text>
          ) : null}
          {rows.map(({ run, lookup }) => (
            <YStack key={lookup.state === 'pending' ? `${run.id}:${lookup.approval.id}` : `${run.id}:${lookup.state}`} data-slot="flow-ops-inbox-row" data-run={run.id} data-state={lookup.state} minW={0}>
              {lookup.state === 'pending' ? (
                <ApprovalCard
                  run={run}
                  approval={lookup.approval}
                  clock={clock}
                  lapsed={lapsed[lookup.approval.id]}
                  said={said[run.id]}
                  locked={locked}
                  working={busy === `approve:${run.id}` ? 'approve' : busy === `deny:${run.id}` ? 'deny' : null}
                  onClock={setClock}
                  onDecide={(decision, note) => void decide(run, lookup.approval, decision, note)}
                  onOpenRun={onOpenRun}
                />
              ) : lookup.state === 'failed' ? (
                <Panel label={t('Run {id}', { id: run.id })}>
                  <RunLine run={run} onOpenRun={onOpenRun} />
                  <Failed problem={lookup.problem} what={t('The approval for this run could not be read')} onRetry={() => void act(`lookup:${run.id}`, () => reread(run))} />
                </Panel>
              ) : (
                <Panel label={t('Run {id}', { id: run.id })}>
                  <XStack gap="$2" items="center" flexWrap="wrap" minW={0}>
                    {lookup.state === 'forbidden' ? <Ban size={14} aria-hidden /> : <CircleDashed size={14} aria-hidden />}
                    <Text fontSize="$2" fontWeight="500" color="$ink">
                      {lookup.state === 'forbidden' ? t('You cannot decide this one') : t('This run is not waiting on an approval')}
                    </Text>
                  </XStack>
                  {said[run.id] ? <Notice tone="error">{said[run.id]}</Notice> : null}
                  {lookup.state === 'forbidden' ? (
                    <Text fontSize="$2" color="$soft" data-slot="flow-ops-inbox-said">
                      {explain({ status: 403, code: '', detail: lookup.detail }, t)}
                    </Text>
                  ) : lookup.state === 'none' && lookup.detail ? (
                    <Text fontSize="$2" color="$soft" data-slot="flow-ops-inbox-said">
                      {lookup.detail}
                    </Text>
                  ) : null}
                  <RunLine run={run} onOpenRun={onOpenRun} />
                </Panel>
              )}
            </YStack>
          ))}
          {hidden > 0 ? (
            <Text data-slot="flow-ops-inbox-hidden" fontSize="$2" color="$quiet">
              {t('Waiting runs that are not visible to you: {count}. Only an organization admin on their own sign-in can decide approvals.', { count: hidden })}
            </Text>
          ) : null}
        </YStack>
      )}
    </Screen>
  )
}

/** The run a row is about, and the way to its timeline when the shell gave one. */
function RunLine({ run, onOpenRun }: { run: DurableRun; onOpenRun?: (runId: string, flowId: string) => void }) {
  const { t } = useI18n()
  return (
    <XStack gap="$2" items="center" justify="space-between" flexWrap="wrap" minW={0}>
      <YStack gap="$1" flex={1} minW={0}>
        <Fact label={t('Run')} mono>
          <bdi dir="ltr">{run.id}</bdi>
        </Fact>
        <Fact label={t('Flow')} mono>
          {run.flowId ? <bdi dir="ltr">{run.flowId}</bdi> : undefined}
        </Fact>
      </YStack>
      {onOpenRun ? (
        <Button size="sm" variant="outline" data-slot="flow-ops-inbox-open" aria-label={t('Open run {id}', { id: run.id })} onPress={() => onOpenRun(run.id, run.flowId)}>
          {t('Open run')}
        </Button>
      ) : null}
    </XStack>
  )
}

/** One approval a run waits on: what it covers, and the decision. */
function ApprovalCard({
  run,
  approval,
  clock,
  lapsed,
  said,
  locked,
  working,
  onClock,
  onDecide,
  onOpenRun,
}: {
  run: DurableRun
  approval: Approval
  clock: number
  /** The platform's sentence when it answered a decision on this approval as expired. */
  lapsed?: string
  /** The platform's sentence when it refused a decision and left the approval as it was. */
  said?: string
  locked: boolean
  working: Decision | null
  onClock: (now: number) => void
  onDecide: (decision: Decision, note: string) => void
  onOpenRun?: (runId: string, flowId: string) => void
}) {
  const { t } = useI18n()
  const noteId = useId()
  const countId = useId()
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState<{ open: boolean; decision: Decision }>({ open: false, decision: 'approve' })
  const expired = lapsed !== undefined || past(approval, clock)
  const blind = approval.params === undefined
  const deny = asking.decision === 'deny'

  const open = (decision: Decision) => {
    if (locked) return
    // The clock is read at the press: an approval that lapsed while the card was on screen opens no decision.
    const now = Date.now()
    if (past(approval, now)) {
      onClock(now)
      return
    }
    setAsking({ open: true, decision })
  }

  return (
    <Panel tone="attention" label={t('Approval for run {id}', { id: run.id })}>
      <XStack gap="$2" items="center" justify="space-between" flexWrap="wrap" minW={0}>
        <YStack gap="$1" flex={1} minW={0}>
          <Heading>{approval.step ? <bdi dir="ltr">{approval.step}</bdi> : t('Approval request')}</Heading>
          <XStack gap="$1.5" items="center" data-slot="flow-ops-inbox-mark" data-expired={expired ? 'true' : 'false'}>
            {expired ? <TimerOff size={14} color="var(--state-error)" aria-hidden /> : <Hourglass size={14} aria-hidden />}
            <Text fontSize="$2" fontWeight="500" color="$ink">
              {expired ? t('Expired') : t('Waiting for a decision')}
            </Text>
          </XStack>
        </YStack>
        {onOpenRun ? (
          <Button size="sm" variant="outline" data-slot="flow-ops-inbox-open" aria-label={t('Open run {id}', { id: run.id })} onPress={() => onOpenRun(run.id, run.flowId)}>
            {t('Open run')}
          </Button>
        ) : null}
      </XStack>

      {said ? <Notice tone="error">{said}</Notice> : null}

      <YStack gap="$1" minW={0} data-slot="flow-ops-inbox-facts">
        <Fact label={t('Operation')} mono>
          {approval.operation ? <bdi dir="ltr">{approval.operation}</bdi> : undefined}
        </Fact>
        <Fact label={t('Target')} mono>
          {approval.target ? <bdi dir="ltr">{approval.target}</bdi> : undefined}
        </Fact>
        <Fact label={t('Step that asked')} mono>
          {approval.step ? <bdi dir="ltr">{approval.step}</bdi> : undefined}
        </Fact>
        <Fact label={t('Reason')}>{approval.reason}</Fact>
        <Fact label={t('Approver')}>{approval.approver ? <bdi dir="ltr">{approval.approver}</bdi> : t('any organization admin')}</Fact>
        <Stamp at={approval.created} label={t('Requested')} />
        <Stamp at={approval.expiresAt} label={t('Expires')} />
        <Fact label={t('Policy version')}>{approval.policyVersion === null ? undefined : String(approval.policyVersion)}</Fact>
        <Fact label={t('Digest')} mono>
          {approval.paramsDigest ? <bdi dir="ltr">{approval.paramsDigest}</bdi> : undefined}
        </Fact>
        <Fact label={t('Run')} mono>
          <bdi dir="ltr">{run.id}</bdi>
        </Fact>
        <Fact label={t('Flow')} mono>
          {run.flowId ? <bdi dir="ltr">{run.flowId}</bdi> : undefined}
        </Fact>
      </YStack>

      {blind ? (
        <Unavailable gap="approvalParams" inline />
      ) : (
        <YStack gap="$1" minW={0}>
          <Text fontSize="$2" fontWeight="500" color="$ink">
            {t('What will run')}
          </Text>
          <Raw value={approval.params} label={t('What will run, as Hanzo Cloud sent it')} />
        </YStack>
      )}

      {expired ? (
        lapsed !== undefined ? (
          <Notice tone="error">{lapsed}</Notice>
        ) : (
          <Text fontSize="$2" color="$soft" data-slot="flow-ops-inbox-said">
            {t('This request is past its expiry by this device’s clock, so no decision is offered. Hanzo Cloud refuses a decision made after the expiry.')}
          </Text>
        )
      ) : (
        <>
          <YStack gap="$1" minW={0}>
            <Label htmlFor={noteId} fontSize="$1" color="$quiet">
              {t('Note for the steps after this approval')}
            </Label>
            <Textarea
              id={noteId}
              data-slot="flow-ops-inbox-note"
              value={note}
              onChangeText={(text: string) => setNote(text.slice(0, NOTE_MAX))}
              maxLength={NOTE_MAX}
              rows={2}
              maxRows={8}
              disabled={locked}
              aria-describedby={countId}
            />
            <Text id={countId} data-slot="flow-ops-inbox-note-count" fontSize="$1" color="$quiet">
              {t('Optional. {count} of {max} characters.', { count: note.length, max: NOTE_MAX })}
            </Text>
          </YStack>
          <XStack gap="$2" items="center" flexWrap="wrap">
            <Button size="sm" variant="primary" data-slot="flow-ops-inbox-approve" aria-label={t('Approve run {id}', { id: run.id })} disabled={locked} onPress={() => open('approve')}>
              <Check size={14} aria-hidden />
              {working === 'approve' ? t('Approving') : t('Approve')}
            </Button>
            <Button size="sm" variant="outline" data-slot="flow-ops-inbox-deny" aria-label={t('Deny run {id}', { id: run.id })} disabled={locked} onPress={() => open('deny')}>
              <X size={14} aria-hidden />
              {working === 'deny' ? t('Denying') : t('Deny')}
            </Button>
          </XStack>
        </>
      )}

      <AlertDialog open={asking.open} onOpenChange={(next: boolean) => setAsking((was) => (next ? was : { open: false, decision: was.decision }))}>
        <AlertDialogContent data-slot="flow-ops-inbox-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>{deny ? t('Deny this request?') : t('Approve this request?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {deny ? t('The run ends at this step as failed. The first decision stands and cannot be changed.') : t('The run continues with the steps after this approval. The first decision stands and cannot be changed.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <YStack gap="$1" minW={0}>
            <Fact label={t('Operation')} mono>
              {approval.operation ? <bdi dir="ltr">{approval.operation}</bdi> : undefined}
            </Fact>
            <Fact label={t('Target')} mono>
              {approval.target ? <bdi dir="ltr">{approval.target}</bdi> : undefined}
            </Fact>
            <Fact label={t('Digest')} mono>
              {approval.paramsDigest ? <bdi dir="ltr">{approval.paramsDigest}</bdi> : undefined}
            </Fact>
          </YStack>
          {blind ? (
            <Text fontSize="$2" fontWeight="500" color="$ink" data-slot="flow-ops-inbox-blind">
              {t('You are deciding without seeing the parameters, only their digest.')}
            </Text>
          ) : null}
          <AlertDialogFooter flexWrap="wrap">
            <AlertDialogCancel data-slot="flow-ops-inbox-confirm-cancel">{t('Cancel')}</AlertDialogCancel>
            <AlertDialogAction data-slot="flow-ops-inbox-confirm-go" variant={deny ? 'destructive' : 'primary'} disabled={locked} onPress={() => onDecide(asking.decision, note)}>
              {deny ? t('Deny') : t('Approve')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  )
}
