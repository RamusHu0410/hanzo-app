'use client'

/**
 * TRIGGERS: how a durable flow starts, whether that is armed, the connections it
 * leans on, and a run started by hand.
 *
 * Four sections, each said as the platform says it:
 *
 *   1. State: the flow's status, and turning it on or pausing it.
 *   2. Trigger setup: the latest version's trigger, and choosing another from the
 *      connector catalogue with a form made from that trigger's own inputs.
 *   3. Connection health: whether the canvas service answers, and the reader's own
 *      connections with when each token expires.
 *   4. Test run: there is no dry run, so the only run offered is a real one.
 *
 * Operations used, all through the `FlowClient` passed in:
 *   flow, enable, disable, setTrigger, startRun   (/v1/auto/flows/…)
 *   catalog                                       (/v1/auto/provider)
 *   canvasStatus                                  (/v1/flow/status)
 *   connections, refreshConnection                (/v1/connection)
 *
 * Nothing here is assumed: a state shown as on, a trigger shown as saved and a run
 * shown as started are each read from the answer to the request that asked for it.
 * What "turning on" does for a trigger is read from the server's own rules
 * (hanzoai/cloud apps/auto/auto.go setEnabled and armTrigger, automation.go bare).
 */

import { useRef, useState, type ReactNode } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import type { Say } from '@hanzo/i18n'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Input, Switch, Text, Textarea } from '@hanzo/ui'
import { Ban, Check, CheckCircle2, CircleDashed, CircleHelp, Clock, Pause, Play, Power, RefreshCw, TriangleAlert, XCircle, type LucideIcon } from 'lucide-react'
import { outcome, type CanvasStatus, type Catalog, type Connection, type Connector, type ConnectorTrigger, type DurableRun, type FlowClient, type FlowTrigger, type FlowVersion, type PopulatedFlow, type Problem, type Prop } from '../contract'
import { Fact, Failed, Heading, Loading, Nothing, Notice, OutcomeMark, Panel, Raw, Screen, Stamp, Unavailable, explain, useAct, useLoad, type Load } from './kit'

type Act = ReturnType<typeof useAct>

const RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

export function Triggers({ client, flowId, onRunStarted }: { client: FlowClient; flowId: string | null; onRunStarted?: (runId: string) => void }) {
  const { t } = useI18n()
  // One lock for the whole screen: while one action is in flight, every other control waits.
  const act = useAct()
  // Neither of these reads needs a flow, so they load with or without one.
  const canvas = useLoad((signal) => client.canvasStatus(signal), 'canvas')
  const connections = useLoad((signal) => client.connections(signal), 'connections')
  const health = (needs: string | null) => <Health key="health" client={client} act={act} canvas={canvas} connections={connections} needs={needs} />
  return (
    <Screen slot="flow-ops-triggers" title={t('Triggers')} lede={t('How a flow starts, whether that is armed, the connections it uses, and a run started by hand.')}>
      {flowId === null ? (
        <>
          <Nothing title={t('Choose a flow')} body={t('Its state, its trigger and a run started by hand are shown here.')} />
          {health(null)}
        </>
      ) : (
        <ForFlow key={flowId} client={client} flowId={flowId} act={act} onRunStarted={onRunStarted} health={health} />
      )}
    </Screen>
  )
}

// ── Asking first ────────────────────────────────────────────────────────────

/**
 * The confirm in front of an action: what will happen, Cancel first (it takes the
 * focus the dialog opens with, so Enter never says yes by accident), then the yes.
 * Focus goes back to the control that asked.
 */
function Ask({ slot, open, title, body, yes, onYes, onOpenChange }: { slot: string; open: boolean; title: string; body: string; yes: string; onYes: () => void; onOpenChange: (open: boolean) => void }) {
  const { t } = useI18n()
  const from = useRef<HTMLElement | null>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-slot={slot}
        maxW={480}
        width="calc(100vw - 24px)"
        rounded="$6"
        gap="$3"
        onCloseAutoFocus={(e: Event) => {
          e.preventDefault()
          if (from.current?.isConnected) from.current.focus()
        }}
        onOpenAutoFocus={(e: Event) => {
          const box = e.currentTarget as HTMLElement | null
          const was = document.activeElement as HTMLElement | null
          if (was && !box?.contains(was)) from.current = was
          const cancel = box?.querySelector<HTMLElement>(`[data-slot="${slot}-cancel"]`)
          if (!cancel) return
          e.preventDefault()
          cancel.focus()
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription fontSize="$2" color="$soft">
          {body}
        </DialogDescription>
        <XStack gap="$2" justify="flex-end" flexWrap="wrap">
          <Button size="sm" variant="outline" borderColor="var(--border-strong)" focusVisibleStyle={RING} $max-md={{ minH: 44 }} data-slot={`${slot}-cancel`} onPress={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            focusVisibleStyle={RING}
            $max-md={{ minH: 44 }}
            data-slot={`${slot}-yes`}
            onPress={() => {
              // Once: a press while the dialog is closing starts nothing more.
              if (!open) return
              onOpenChange(false)
              onYes()
            }}
          >
            {yes}
          </Button>
        </XStack>
      </DialogContent>
    </Dialog>
  )
}

// ── Saying ──────────────────────────────────────────────────────────────────

/** A state as an icon and a word together, never colour alone. */
function Mark({ slot, icon: Icon, tone, word, children, state }: { slot?: string; icon: LucideIcon; tone?: string; word: string; children?: ReactNode; state?: string }) {
  return (
    <XStack data-slot={slot} data-state={state} gap="$1.5" items="center" flexWrap="wrap" minW={0}>
      <Icon size={14} color={tone} aria-hidden />
      <Text fontSize="$2" fontWeight="500" color="$ink" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
        {word}
      </Text>
      {children}
    </XStack>
  )
}

/** A plain line of explanation. */
function Line({ children, slot }: { children: ReactNode; slot?: string }) {
  return (
    <Text data-slot={slot} fontSize="$2" color="$soft" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
      {children}
    </Text>
  )
}

/** A refusal: what did not happen, a plain hint where the refusal names a known cause, then the platform's own sentence, last and untouched. */
function Refused({ lead, problem }: { lead: string; problem: Problem }) {
  const { t } = useI18n()
  const hint = problem.code === 'automation' ? t('This flow is an automation: it is turned on, paused and run where automations are managed, not here.') : problem.code === 'nothing_to_run' ? t('Add a step, or choose another trigger, first.') : ''
  return (
    <Notice tone="error">
      {lead}
      {hint ? ` ${hint}` : ''} {explain(problem, t)}
    </Notice>
  )
}

/** How a trigger starts a flow, in plain words; null for a strategy this screen does not know. */
function strategyWords(strategy: string, t: Say): string | null {
  switch (strategy) {
    case 'POLLING':
      return t('Checks on a schedule')
    case 'WEBHOOK':
    case 'APP_WEBHOOK':
      return t('Starts when an event arrives')
    case 'MANUAL':
      return t('Starts only when someone runs it')
    default:
      return null
  }
}

function Strategy({ strategy }: { strategy: string }) {
  const { t } = useI18n()
  if (!strategy) return null
  return <>{strategyWords(strategy, t) ?? <bdi dir="ltr">{strategy}</bdi>}</>
}

// ── What turning on does ────────────────────────────────────────────────────

/** The connector whose manual trigger, with no step after it, the server calls a flow that does nothing. */
const CORE = 'core'

/**
 * What the server does with a version's trigger when the flow is turned on,
 * mirrored from its own rules so the screen can say it before the press:
 *
 *   none, bare   refused with 422 `nothing_to_run` (auto.go setEnabled; automation.go bare)
 *   schedule     a POLLING trigger whose input carries a `cron` string arms a schedule (auto.go pollingCron)
 *   events       a WEBHOOK or APP_WEBHOOK trigger naming a connector and an event subscribes (auto.go webhookKey)
 *   manual       accepted; a MANUAL trigger arms nothing by design
 *   nothing      accepted; nothing is armed (an EMPTY trigger, POLLING with no cron, a webhook naming nothing)
 *
 * The server does not read `valid` when it turns a flow on.
 */
type Arming = 'none' | 'bare' | 'schedule' | 'events' | 'manual' | 'nothing'

function arming(version: FlowVersion | null): Arming {
  const trigger = version?.trigger
  if (!trigger) return 'none'
  const s = trigger.settings
  if (version.actions.length === 0 && s.connector === CORE && s.triggerName === 'manual' && (trigger.strategy === '' || trigger.strategy === 'MANUAL')) return 'bare'
  if (trigger.strategy === 'POLLING' && typeof s.input.cron === 'string' && s.input.cron !== '') return 'schedule'
  if ((trigger.strategy === 'WEBHOOK' || trigger.strategy === 'APP_WEBHOOK') && s.connector !== '' && s.triggerName !== '') return 'events'
  if (trigger.strategy === 'MANUAL') return 'manual'
  return 'nothing'
}

function ArmingNote({ flow, version }: { flow: PopulatedFlow; version: FlowVersion | null }) {
  const { t } = useI18n()
  const kind = arming(version)
  const trigger = version?.trigger ?? null
  // Turning on arms the version a run executes: the published one when a version is pinned (auto.go runVersion).
  const pinned = flow.publishedVersionId !== '' && flow.publishedVersionId !== (version?.id ?? '')
  const refused = kind === 'none' || kind === 'bare'
  const arms = kind === 'schedule' || kind === 'events'
  return (
    <YStack data-slot="flow-ops-triggers-arming" data-arming={kind} gap="$1.5" minW={0}>
      {pinned ? (
        <Line slot="flow-ops-triggers-pinned">
          {t('A published version is pinned:')} <bdi dir="ltr">{flow.publishedVersionId}</bdi>
          {'. '}
          {t('Turning on arms that version’s trigger, which this screen does not read. What follows is about the latest version.')}
        </Line>
      ) : null}
      <Mark
        icon={refused ? TriangleAlert : arms ? CheckCircle2 : CircleDashed}
        tone={refused ? 'var(--state-error)' : arms ? 'var(--state-online)' : undefined}
        word={
          refused ? t('Turning on will be refused') : kind === 'schedule' ? t('Turning on arms a schedule') : kind === 'events' ? t('Turning on arms an event subscription') : t('Turning on arms nothing')
        }
      />
      <Line>
        {kind === 'none' ? (
          version ? (
            t('The latest version has no trigger, so there is nothing to arm.')
          ) : (
            t('This flow has no version, so there is nothing to arm.')
          )
        ) : kind === 'bare' ? (
          t('The trigger is manual and no step follows it, so the flow does nothing yet.')
        ) : kind === 'schedule' ? (
          <>
            {t('The schedule is this trigger’s cron expression:')} <bdi dir="ltr">{String(trigger.settings.input.cron)}</bdi>
          </>
        ) : kind === 'events' ? (
          <>
            {t('The flow starts when this event arrives:')}{' '}
            <bdi dir="ltr">
              {trigger.settings.connector}/{trigger.settings.triggerName}
            </bdi>
          </>
        ) : kind === 'manual' ? (
          t('This trigger starts only when someone runs it. Turning on is accepted and changes the state, with no schedule and no event subscription behind it.')
        ) : trigger.type === 'EMPTY' ? (
          t('The trigger is empty. Turning on is accepted, with no schedule and no event subscription behind it.')
        ) : trigger.strategy === 'POLLING' ? (
          t('The trigger checks on a schedule, but its input has no cron expression. Turning on is accepted and arms no schedule.')
        ) : trigger.strategy === 'WEBHOOK' || trigger.strategy === 'APP_WEBHOOK' ? (
          t('The trigger waits for an event, but does not name both a connector and an event. Turning on is accepted and arms no subscription.')
        ) : (
          t('Turning on is accepted, with no schedule and no event subscription behind it.')
        )}
      </Line>
      {trigger && !trigger.valid ? <Line slot="flow-ops-triggers-invalid">{t('The platform marks this trigger as not valid. Turning on does not check that.')}</Line> : null}
    </YStack>
  )
}

// ── A flow's sections ───────────────────────────────────────────────────────

type Said = { lead: string; problem: Problem } | null

function ForFlow({ client, flowId, act, onRunStarted, health }: { client: FlowClient; flowId: string; act: Act; onRunStarted?: (runId: string) => void; health: (needs: string | null) => ReactNode }) {
  const { t } = useI18n()
  const flow = useLoad((signal) => client.flow(flowId, signal), flowId)
  const catalog = useLoad((signal) => client.catalog(signal), 'catalog')

  // What an action's answer said, kept beside the read it was made over. A newer
  // read replaces both, so the screen always shows the platform's latest word.
  const [state, setState] = useState<{ over: PopulatedFlow; status: string } | null>(null)
  const [edited, setEdited] = useState<{ over: PopulatedFlow; version: FlowVersion } | null>(null)

  if (flow.state === 'loading')
    return (
      <>
        <Loading label={t('Loading this flow')} />
        {health(null)}
      </>
    )
  if (flow.state === 'failed')
    return (
      <>
        <Failed problem={flow.problem} onRetry={flow.reload} what={t('This flow could not be loaded')} />
        {health(null)}
      </>
    )

  const read = flow.data
  const status = state && state.over === read ? state.status : read.status
  const version = edited && edited.over === read ? edited.version : read.version
  const trigger = version?.trigger ?? null
  const connector = trigger && catalog.state === 'ready' ? (catalog.data.connectors.find((c) => c.name === trigger.settings.connector) ?? null) : null

  return (
    <>
      <State
        client={client}
        flow={read}
        version={version}
        status={status}
        act={act}
        onAnswer={(said) => setState({ over: read, status: said })}
        // A refusal may follow a change the server already stored, so the flow is read again.
        onRefused={flow.reload}
      />
      <Setup client={client} flow={read} version={version} catalog={catalog} act={act} onSaved={(saved) => setEdited({ over: read, version: saved })} />
      {health(connector && connector.auth.required ? connector.name : null)}
      <TestRun client={client} flowId={flowId} act={act} onRunStarted={onRunStarted} />
    </>
  )
}

// ── 1. State ────────────────────────────────────────────────────────────────

function State({ client, flow, version, status, act, onAnswer, onRefused }: { client: FlowClient; flow: PopulatedFlow; version: FlowVersion | null; status: string; act: Act; onAnswer: (status: string) => void; onRefused: () => void }) {
  const { t } = useI18n()
  const [asking, setAsking] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<Said>(null)
  const busy = act.busy !== null

  const change = (on: boolean) =>
    void act.run(on ? 'enable' : 'disable', async () => {
      setDone(null)
      setRefusal(null)
      const reply = on ? await client.enable(flow.id) : await client.disable(flow.id)
      if (!reply.ok) {
        setRefusal({ lead: on ? t('The flow was not turned on.') : t('The flow was not paused.'), problem: reply.problem })
        // Only an answer can have changed anything; silence changed nothing.
        if (reply.problem.status !== 0) onRefused()
        return
      }
      // The state shown is the one the platform answered with, whatever was asked.
      onAnswer(reply.data.status)
      setDone(reply.data.status)
    })

  return (
    <YStack data-slot="flow-ops-triggers-state" role="region" aria-label={t('State')} gap="$3" minW={0}>
      <Heading>{t('State')}</Heading>
      <Panel>
        {status === 'ENABLED' ? (
          <Mark slot="flow-ops-triggers-status" state={status} icon={Power} tone="var(--state-online)" word={t('On: its trigger is armed')} />
        ) : status === 'DISABLED' ? (
          <Mark slot="flow-ops-triggers-status" state={status} icon={Pause} word={t('Paused: its trigger is not armed')} />
        ) : (
          <Mark slot="flow-ops-triggers-status" state={status} icon={CircleHelp} word={t('Unknown state')}>
            <Text fontSize="$2" color="$quiet">
              {status ? <bdi dir="ltr">{status}</bdi> : t('not reported')}
            </Text>
          </Mark>
        )}
        <ArmingNote flow={flow} version={version} />
        <XStack gap="$2" flexWrap="wrap" items="center">
          {status !== 'ENABLED' ? (
            <Button size="sm" variant="primary" focusVisibleStyle={RING} $max-md={{ minH: 44 }} data-slot="flow-ops-triggers-enable" disabled={busy} aria-busy={act.busy === 'enable'} onPress={() => change(true)}>
              <Power size={14} aria-hidden />
              {act.busy === 'enable' ? t('Turning on…') : t('Turn on')}
            </Button>
          ) : null}
          {status !== 'DISABLED' ? (
            <Button size="sm" variant="outline" borderColor="var(--border-strong)" focusVisibleStyle={RING} $max-md={{ minH: 44 }} data-slot="flow-ops-triggers-disable" disabled={busy} aria-busy={act.busy === 'disable'} onPress={() => setAsking(true)}>
              <Pause size={14} aria-hidden />
              {act.busy === 'disable' ? t('Pausing…') : t('Pause')}
            </Button>
          ) : null}
        </XStack>
        {done !== null ? (
          <Notice tone="done">
            {done === 'ENABLED' ? (
              t('Hanzo Cloud answered: this flow is on.')
            ) : done === 'DISABLED' ? (
              t('Hanzo Cloud answered: this flow is paused.')
            ) : (
              <>
                {t('Hanzo Cloud answered with a state this screen does not know:')} <bdi dir="ltr">{done}</bdi>
              </>
            )}
          </Notice>
        ) : null}
        {refusal ? <Refused lead={refusal.lead} problem={refusal.problem} /> : null}
      </Panel>
      <Ask
        slot="flow-ops-triggers-pause"
        open={asking}
        title={t('Pause this flow?')}
        body={t('Its schedule and event subscriptions are dropped. Runs already in flight are not stopped. It can still be started by hand.')}
        yes={t('Pause')}
        onYes={() => change(false)}
        onOpenChange={setAsking}
      />
    </YStack>
  )
}

// ── 2. Trigger setup ────────────────────────────────────────────────────────

function Setup({ client, flow, version, catalog, act, onSaved }: { client: FlowClient; flow: PopulatedFlow; version: FlowVersion | null; catalog: Load<Catalog>; act: Act; onSaved: (version: FlowVersion) => void }) {
  const { t } = useI18n()
  const trigger = version?.trigger ?? null
  const [saved, setSaved] = useState<FlowVersion | null>(null)
  return (
    <YStack data-slot="flow-ops-triggers-setup" role="region" aria-label={t('Trigger setup')} gap="$3" minW={0}>
      <Heading>{t('Trigger setup')}</Heading>
      {trigger ? (
        <Current trigger={trigger} version={version} />
      ) : (
        <Nothing title={t('No trigger')} body={version ? t('The latest version of this flow has no trigger.') : t('This flow has no version, so it has no trigger.')} />
      )}
      <Unavailable gap="triggerHealth" />
      {saved ? (
        <Notice tone="done">
          {t('Hanzo Cloud saved this trigger to the latest version:')} <bdi dir="ltr">{saved.id}</bdi>
          {'. '}
          {t('A published version keeps running until it is republished on the Install screen.')}
        </Notice>
      ) : null}
      <Panel slot="flow-ops-triggers-change" label={t('Change trigger')}>
        <Text fontSize="$2" fontWeight="500" color="$ink">
          {t('Change trigger')}
        </Text>
        <Line>{t('Saving replaces the trigger and its input on the latest version. A published version keeps running until it is republished; the Install screen does that.')}</Line>
        <Line>{t('Saving does not arm anything. A flow that is on keeps what was armed when it was turned on; pause it and turn it on again to arm the new trigger.')}</Line>
        {catalog.state === 'loading' ? (
          <Loading label={t('Loading connectors')} rows={2} />
        ) : catalog.state === 'failed' ? (
          <Failed problem={catalog.problem} onRetry={catalog.reload} what={t('The connector catalogue could not be loaded')} />
        ) : (
          <Chooser
            client={client}
            flowId={flow.id}
            stepName={trigger?.name || 'trigger'}
            connectors={catalog.data.connectors}
            listed={catalog.data.connectorCount}
            act={act}
            onStart={() => setSaved(null)}
            onSaved={(v) => {
              setSaved(v)
              onSaved(v)
            }}
          />
        )}
      </Panel>
    </YStack>
  )
}

function Current({ trigger, version }: { trigger: FlowTrigger; version: FlowVersion }) {
  const { t } = useI18n()
  const s = trigger.settings
  const hasInput = Object.keys(s.input).length > 0
  return (
    <Panel slot="flow-ops-triggers-current" label={t('Current trigger')}>
      <Text fontSize="$3" fontWeight="600" color="$ink" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
        {trigger.displayName || t('Trigger with no name')}
      </Text>
      <Fact label={t('Connector')} mono>
        {s.connector ? <bdi dir="ltr">{s.connector}</bdi> : null}
      </Fact>
      <Fact label={t('Trigger')} mono>
        {s.triggerName ? <bdi dir="ltr">{s.triggerName}</bdi> : null}
      </Fact>
      <Fact label={t('How it starts')}>{trigger.strategy ? <Strategy strategy={trigger.strategy} /> : null}</Fact>
      <Fact label={t('Kind')} mono>
        {trigger.type ? <bdi dir="ltr">{trigger.type}</bdi> : null}
      </Fact>
      <Fact label={t('Latest version')} mono>
        <bdi dir="ltr">{version.id}</bdi>
      </Fact>
      {hasInput ? (
        <YStack gap="$1" minW={0}>
          <Text fontSize="$1" color="$quiet">
            {t('Input, as stored')}
          </Text>
          <Raw value={s.input} label={t('Trigger input, as stored')} />
        </YStack>
      ) : (
        <Fact label={t('Input')}>{t('none')}</Fact>
      )}
    </Panel>
  )
}

// What a form field holds while it is edited: text for everything typed, a boolean for a switch.
type Draft = Record<string, string | boolean>

/** One input, read from what was typed: the value to send, whether it is filled, and what is wrong with it. */
interface Field {
  value: unknown
  filled: boolean
  error: '' | 'number' | 'json' | 'object' | 'array'
}

function readField(prop: Prop, raw: string | boolean | undefined): Field {
  if (prop.type === 'boolean') return { value: raw === true, filled: true, error: '' }
  const text = typeof raw === 'string' ? raw : ''
  if (text.trim() === '') return { value: undefined, filled: false, error: '' }
  if (prop.type === 'string') return { value: text, filled: true, error: '' }
  if (prop.type === 'number') {
    const n = Number(text.trim())
    return Number.isFinite(n) ? { value: n, filled: true, error: '' } : { value: undefined, filled: true, error: 'number' }
  }
  // An object, an array, or a type this screen does not know: the value is given as JSON.
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { value: undefined, filled: true, error: 'json' }
  }
  if (prop.type === 'object' && (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))) return { value: undefined, filled: true, error: 'object' }
  if (prop.type === 'array' && !Array.isArray(parsed)) return { value: undefined, filled: true, error: 'array' }
  return { value: parsed, filled: true, error: '' }
}

function fieldError(error: Field['error'], t: Say): string {
  switch (error) {
    case 'number':
      return t('This must be a number.')
    case 'json':
      return t('This is not valid JSON.')
    case 'object':
      return t('This must be a JSON object, in braces.')
    case 'array':
      return t('This must be a JSON array, in square brackets.')
    default:
      return ''
  }
}

function Chooser({
  client,
  flowId,
  stepName,
  connectors,
  listed,
  act,
  onStart,
  onSaved,
}: {
  client: FlowClient
  flowId: string
  stepName: string
  connectors: Connector[]
  listed: number | null
  act: Act
  onStart: () => void
  onSaved: (version: FlowVersion) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [find, setFind] = useState('')
  const [chosen, setChosen] = useState<{ connector: string; trigger: string } | null>(null)
  const [name, setName] = useState('')
  const [draft, setDraft] = useState<Draft>({})
  const [refusal, setRefusal] = useState<Said>(null)
  const opener = useRef<HTMLElement | null>(null)
  const busy = act.busy !== null

  const close = () => {
    setOpen(false)
    setChosen(null)
    setDraft({})
    setName('')
    setFind('')
    setRefusal(null)
    opener.current?.focus?.()
  }

  const offering = connectors.filter((c) => c.triggers.length > 0)
  if (offering.length === 0)
    return <Nothing title={t('No connector offers a trigger')} body={listed === null ? t('The catalogue lists no connector with a trigger.') : t('The catalogue lists {count} connectors, none with a trigger.', { count: listed })} />

  // The disclosure that opens the chooser stays where it is, so focus has a home when the chooser closes.
  const toggle = (
    <XStack>
      <Button
        ref={opener as never}
        size="sm"
        variant="outline"
        borderColor="var(--border-strong)"
        focusVisibleStyle={RING}
        $max-md={{ minH: 44 }}
        data-slot="flow-ops-triggers-change-open"
        aria-expanded={open}
        disabled={busy}
        onPress={() => (open ? close() : setOpen(true))}
      >
        {t('Choose another trigger')}
      </Button>
    </XStack>
  )
  if (!open)
    return (
      <YStack data-slot="flow-ops-triggers-chooser" gap="$3" minW={0}>
        {toggle}
      </YStack>
    )

  const needle = find.trim().toLowerCase()
  const shown = needle ? offering.filter((c) => c.name.toLowerCase().includes(needle) || c.displayName.toLowerCase().includes(needle)) : offering
  const connector = chosen ? (offering.find((c) => c.name === chosen.connector) ?? null) : null
  const picked: ConnectorTrigger | null = connector && chosen.trigger ? (connector.triggers.find((x) => x.name === chosen.trigger) ?? null) : null
  const props = picked ? picked.props.filter((p) => p.name !== '') : []
  const fields = props.map((p) => readField(p, draft[p.name]))
  const missing = props.filter((p, i) => p.required && !fields[i].filled)
  const wrong = fields.some((f) => f.error !== '')
  const ready = picked !== null && name.trim() !== '' && missing.length === 0 && !wrong

  const save = () =>
    void act.run('trigger', async () => {
      if (!connector || !picked || !ready) return
      onStart()
      setRefusal(null)
      const input: Record<string, unknown> = {}
      props.forEach((p, i) => {
        if (fields[i].filled) input[p.name] = fields[i].value
      })
      const reply = await client.setTrigger(flowId, { name: stepName, displayName: name.trim(), connector: connector.name, connectorVersion: connector.version, triggerName: picked.name, strategy: picked.strategy, input })
      if (!reply.ok) {
        setRefusal({ lead: t('The trigger was not saved.'), problem: reply.problem })
        return
      }
      // The trigger shown from here on is the one in the version the platform answered with.
      onSaved(reply.data)
      close()
    })

  return (
    <YStack data-slot="flow-ops-triggers-chooser" gap="$3" minW={0}>
      {toggle}
      <YStack gap="$1.5" minW={0}>
        <Text fontSize="$2" fontWeight="500" color="$ink">
          {t('1. Connector')}
        </Text>
        <Input data-slot="flow-ops-triggers-find" aria-label={t('Find a connector')} placeholder={t('Find a connector')} value={find} onChangeText={setFind} maxW={320} />
        {shown.length === 0 ? (
          <Line>{t('No connector with a trigger matches this.')}</Line>
        ) : (
          <XStack role="list" aria-label={t('Connectors that offer a trigger')} gap="$2" flexWrap="wrap" maxH={220} overflowY="auto" overflowX="hidden" minW={0}>
            {shown.map((c) =>
              c.runnable ? (
                <XStack key={c.name} role="listitem" minW={0}>
                  <Button
                    size="sm"
                    variant={chosen?.connector === c.name ? 'primary' : 'outline'}
                    focusVisibleStyle={RING}
                    data-slot={`flow-ops-triggers-connector-${c.name}`}
                    aria-pressed={chosen?.connector === c.name}
                    disabled={busy}
                    onPress={() => {
                      setChosen({ connector: c.name, trigger: '' })
                      setDraft({})
                      setName('')
                      setRefusal(null)
                    }}
                  >
                    {chosen?.connector === c.name ? <Check size={13} aria-hidden /> : null}
                    {c.displayName || c.name}
                  </Button>
                </XStack>
              ) : (
                // A connector this deployment cannot run is named and marked, and is not a control.
                <XStack key={c.name} role="listitem" data-slot={`flow-ops-triggers-connector-${c.name}`} data-runnable="false" gap="$1.5" items="center" px="$2.5" py="$1.5" rounded="$3" borderWidth={1} borderStyle="dashed" borderColor="$edge" minW={0}>
                  <Ban size={13} aria-hidden />
                  <Text fontSize="$2" color="$soft" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
                    {c.displayName || c.name}
                  </Text>
                  <Text fontSize="$1" color="$quiet">
                    {t('Not runnable on this deployment')}
                  </Text>
                </XStack>
              ),
            )}
          </XStack>
        )}
      </YStack>

      {connector ? (
        <YStack gap="$1.5" minW={0}>
          <Text fontSize="$2" fontWeight="500" color="$ink">
            {t('2. Trigger')}
          </Text>
          <YStack role="list" aria-label={t('Triggers of this connector')} gap="$2" minW={0}>
            {connector.triggers.map((x) => {
              const on = chosen?.trigger === x.name
              return (
                <YStack key={x.name} role="listitem" gap="$1" items="flex-start" minW={0}>
                  <Button
                    size="sm"
                    variant={on ? 'primary' : 'outline'}
                    focusVisibleStyle={RING}
                    data-slot={`flow-ops-triggers-trigger-${x.name}`}
                    aria-pressed={on}
                    disabled={busy}
                    onPress={() => {
                      setChosen({ connector: connector.name, trigger: x.name })
                      setDraft({})
                      setName(x.displayName || x.name)
                      setRefusal(null)
                    }}
                  >
                    {on ? <Check size={13} aria-hidden /> : null}
                    {x.displayName || x.name}
                  </Button>
                  <Text fontSize="$1" color="$quiet" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
                    {x.strategy ? <Strategy strategy={x.strategy} /> : t('How it starts: not reported')}
                    {x.description ? ` · ${x.description}` : ''}
                  </Text>
                </YStack>
              )
            })}
          </YStack>
        </YStack>
      ) : null}

      {connector && picked ? (
        <YStack data-slot="flow-ops-triggers-form" gap="$3" minW={0}>
          <Text fontSize="$2" fontWeight="500" color="$ink">
            {t('3. Input')}
          </Text>
          <Labelled label={t('Name')} required>
            <Input data-slot="flow-ops-triggers-name" aria-label={t('Name')} aria-required value={name} onChangeText={setName} maxW={320} disabled={busy} />
          </Labelled>
          {props.length === 0 ? <Line>{t('This trigger takes no input.')}</Line> : null}
          {props.map((p, i) => {
            const label = p.displayName || p.name
            const said = fieldError(fields[i].error, t)
            const set = (v: string | boolean) => setDraft((d) => ({ ...d, [p.name]: v }))
            const text = typeof draft[p.name] === 'string' ? (draft[p.name] as string) : ''
            return (
              <Labelled key={`${i}:${p.name}`} label={label} required={p.required} description={p.description} kind={p.type} error={said}>
                {p.type === 'boolean' ? (
                  <XStack gap="$2" items="center">
                    <Switch data-slot={`flow-ops-triggers-prop-${p.name}`} aria-label={label} checked={draft[p.name] === true} disabled={busy} onCheckedChange={(v) => set(Boolean(v))} />
                    <Text fontSize="$2" color="$soft">
                      {draft[p.name] === true ? t('On') : t('Off')}
                    </Text>
                  </XStack>
                ) : p.type === 'string' || p.type === 'number' ? (
                  <Input
                    data-slot={`flow-ops-triggers-prop-${p.name}`}
                    aria-label={label}
                    aria-required={p.required}
                    aria-invalid={said !== ''}
                    inputMode={p.type === 'number' ? 'decimal' : undefined}
                    value={text}
                    onChangeText={set}
                    maxW={320}
                    disabled={busy}
                  />
                ) : (
                  <Textarea data-slot={`flow-ops-triggers-prop-${p.name}`} aria-label={label} aria-required={p.required} aria-invalid={said !== ''} value={text} onChangeText={set} rows={4} fontFamily="$mono" disabled={busy} />
                )}
              </Labelled>
            )
          })}
          {missing.length > 0 || name.trim() === '' ? (
            <Text data-slot="flow-ops-triggers-missing" role="status" fontSize="$1" color="$quiet">
              {t('Fill in before saving: {fields}', { fields: [...(name.trim() === '' ? [t('Name')] : []), ...missing.map((p) => p.displayName || p.name)].join(', ') })}
            </Text>
          ) : null}
        </YStack>
      ) : null}

      {refusal ? <Refused lead={refusal.lead} problem={refusal.problem} /> : null}

      <XStack gap="$2" flexWrap="wrap" items="center">
        <Button size="sm" variant="primary" focusVisibleStyle={RING} $max-md={{ minH: 44 }} data-slot="flow-ops-triggers-save" disabled={!ready || busy} aria-busy={act.busy === 'trigger'} onPress={save}>
          {act.busy === 'trigger' ? t('Saving…') : t('Save trigger')}
        </Button>
        <Button size="sm" variant="outline" borderColor="var(--border-strong)" focusVisibleStyle={RING} $max-md={{ minH: 44 }} data-slot="flow-ops-triggers-change-cancel" disabled={busy} onPress={close}>
          {t('Cancel')}
        </Button>
      </XStack>
    </YStack>
  )
}

/** A form control under its visible label, with what it is for and, when it is wrong, why. */
function Labelled({ label, required, description, kind, error, children }: { label: string; required?: boolean; description?: string; kind?: string; error?: string; children: ReactNode }) {
  const { t } = useI18n()
  return (
    <YStack gap="$1" minW={0}>
      <XStack gap="$2" items="baseline" flexWrap="wrap" minW={0}>
        <Text fontSize="$2" color="$ink" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
          {label}
        </Text>
        <Text fontSize="$1" color="$quiet">
          {required ? t('Required') : t('Optional')}
        </Text>
        {kind && kind !== 'string' && kind !== 'boolean' ? (
          <Text fontSize="$1" color="$quiet">
            {kind === 'number' ? t('A number') : kind === 'object' ? t('A JSON object') : kind === 'array' ? t('A JSON array') : <bdi dir="ltr">{kind}</bdi>}
          </Text>
        ) : null}
      </XStack>
      {description ? (
        <Text fontSize="$1" color="$quiet" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
          {description}
        </Text>
      ) : null}
      {children}
      {error ? (
        <XStack role="alert" gap="$1.5" items="center" minW={0}>
          <TriangleAlert size={13} color="var(--state-error)" aria-hidden />
          <Text fontSize="$1" color="$ink">
            {error}
          </Text>
        </XStack>
      ) : null}
    </YStack>
  )
}

// ── 3. Connection health ────────────────────────────────────────────────────

function Health({ client, act, canvas, connections, needs }: { client: FlowClient; act: Act; canvas: Load<CanvasStatus>; connections: Load<Connection[]>; needs: string | null }) {
  const { t } = useI18n()
  const [done, setDone] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<Said>(null)
  const busy = act.busy !== null
  // Taken once for a render: the same moment decides every row's expiry.
  const now = Date.now()

  const refresh = (id: string) =>
    void act.run(`refresh:${id}`, async () => {
      setDone(null)
      setRefusal(null)
      const reply = await client.refreshConnection(id)
      if (!reply.ok) {
        setRefusal({ lead: t('The token was not refreshed.'), problem: reply.problem })
        return
      }
      setDone(id)
      // The new expiry is the platform's to say: the connections are read again.
      connections.reload()
    })

  const lacking = needs !== null && connections.state === 'ready' && !connections.data.some((c) => c.provider === needs)

  return (
    <YStack data-slot="flow-ops-triggers-health" role="region" aria-label={t('Connection health')} gap="$3" minW={0}>
      <Heading>{t('Connection health')}</Heading>

      {canvas.state === 'loading' ? (
        <Loading label={t('Checking the canvas service')} rows={1} />
      ) : canvas.state === 'failed' ? (
        // The check itself failed: that says nothing about whether the service is up.
        <YStack data-slot="flow-ops-triggers-canvas" data-state="unchecked" gap="$2" minW={0}>
          <Failed problem={canvas.problem} onRetry={canvas.reload} what={t('Canvas service: could not be checked')} />
        </YStack>
      ) : (
        <Panel slot="flow-ops-triggers-canvas">
          {canvas.data.reachable ? (
            <Mark
              state="reachable"
              icon={CheckCircle2}
              tone="var(--state-online)"
              word={canvas.data.version ? t('Canvas service: reachable, version {version}', { version: canvas.data.version }) : t('Canvas service: reachable, version not reported')}
            />
          ) : (
            <Mark state="unreachable" icon={XCircle} tone="var(--state-error)" word={t('Canvas service: not reachable')} />
          )}
        </Panel>
      )}

      {lacking ? (
        <Panel slot="flow-ops-triggers-needs" tone="attention">
          <Mark icon={TriangleAlert} word={t('This trigger needs a connection to {connector}, and you have none', { connector: needs })} />
          <Line>{t('Connections are your own. This says nothing about the connections of other members.')}</Line>
        </Panel>
      ) : null}

      <Line>{t('These are your own connections. Other members’ connections are not shown here.')}</Line>

      {connections.state === 'loading' ? (
        <Loading label={t('Loading your connections')} rows={2} />
      ) : connections.state === 'failed' ? (
        <Failed problem={connections.problem} onRetry={connections.reload} what={t('Your connections could not be loaded')} />
      ) : connections.data.length === 0 ? (
        <Nothing title={t('You have no connections')} body={t('A connection you make to a provider is listed here with when its token expires.')} />
      ) : (
        <YStack role="list" aria-label={t('Your connections')} gap="$2.5" minW={0}>
          {connections.data.map((c) => (
            <YStack key={c.id} role="listitem" minW={0}>
              <Panel slot={`flow-ops-triggers-connection-${c.id}`}>
                <XStack gap="$2" items="center" justify="space-between" flexWrap="wrap" minW={0}>
                  <YStack gap="$1" flex={1} minW={0}>
                    <Text fontSize="$3" fontWeight="600" color="$ink" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
                      {c.provider ? <bdi dir="ltr">{c.provider}</bdi> : t('Provider not reported')}
                    </Text>
                    <Expiry expiresAt={c.expiresAt} now={now} />
                  </YStack>
                  <Button
                    size="sm"
                    variant="outline"
                    borderColor="var(--border-strong)"
                    focusVisibleStyle={RING}
                    $max-md={{ minH: 44 }}
                    data-slot={`flow-ops-triggers-refresh-${c.id}`}
                    aria-label={t('Refresh token for {connection}', { connection: c.id })}
                    aria-busy={act.busy === `refresh:${c.id}`}
                    disabled={busy}
                    onPress={() => refresh(c.id)}
                  >
                    <RefreshCw size={14} aria-hidden />
                    {act.busy === `refresh:${c.id}` ? t('Refreshing…') : t('Refresh token')}
                  </Button>
                </XStack>
                <Fact label={t('Label')}>{c.label}</Fact>
                <Fact label={t('Account')}>{c.account}</Fact>
                <Fact label={t('Scopes')}>{c.scopes.length === 0 ? t('none') : t('{count} granted', { count: c.scopes.length })}</Fact>
                <Stamp at={c.connectedAt} label={t('Connected')} />
              </Panel>
            </YStack>
          ))}
        </YStack>
      )}

      {done !== null ? (
        <Notice tone="done">
          {t('Hanzo Cloud refreshed the token for')} <bdi dir="ltr">{done}</bdi>
          {'.'}
        </Notice>
      ) : null}
      {refusal ? <Refused lead={refusal.lead} problem={refusal.problem} /> : null}

      <Unavailable gap="connectionHealth" />
    </YStack>
  )
}

/** When a connection's token expires, read against the clock: it does not, it will, or it has. */
function Expiry({ expiresAt, now }: { expiresAt: string; now: number }) {
  const { t } = useI18n()
  if (expiresAt === '') return <Mark slot="flow-ops-triggers-expiry" state="never" icon={CheckCircle2} word={t('Does not expire')} />
  const at = Date.parse(expiresAt)
  if (!Number.isFinite(at))
    return (
      <Mark slot="flow-ops-triggers-expiry" state="unknown" icon={CircleHelp} word={t('Expiry not readable')}>
        <Text fontSize="$1" color="$quiet">
          <bdi dir="ltr">{expiresAt}</bdi>
        </Text>
      </Mark>
    )
  if (at <= now)
    return (
      <YStack gap="$1" minW={0}>
        <Mark slot="flow-ops-triggers-expiry" state="expired" icon={TriangleAlert} tone="var(--state-error)" word={t('Expired')}>
          <Stamp at={at} />
        </Mark>
        <Text fontSize="$1" color="$quiet">
          {t('Where the provider supports refresh, the platform renews a token when it is next read.')}
        </Text>
      </YStack>
    )
  return (
    <Mark slot="flow-ops-triggers-expiry" state="expires" icon={Clock} word={t('Expires')}>
      <Stamp at={at} />
    </Mark>
  )
}

// ── 4. Test run ─────────────────────────────────────────────────────────────

function TestRun({ client, flowId, act, onRunStarted }: { client: FlowClient; flowId: string; act: Act; onRunStarted?: (runId: string) => void }) {
  const { t } = useI18n()
  const [asking, setAsking] = useState(false)
  const [run, setRun] = useState<DurableRun | null>(null)
  const [refusal, setRefusal] = useState<Said>(null)
  const busy = act.busy !== null

  const start = () =>
    void act.run('run', async () => {
      setRun(null)
      setRefusal(null)
      const reply = await client.startRun(flowId)
      if (!reply.ok) {
        setRefusal({ lead: t('No run was started.'), problem: reply.problem })
        return
      }
      setRun(reply.data)
      onRunStarted?.(reply.data.id)
    })

  return (
    <YStack data-slot="flow-ops-triggers-run" role="region" aria-label={t('Test run')} gap="$3" minW={0}>
      <Heading>{t('Test run')}</Heading>
      <Unavailable gap="dryRun" />
      <Panel>
        <Line>{t('A run started here is a real run. It executes the published version when one is pinned, and the latest version otherwise.')}</Line>
        <XStack>
          <Button size="sm" variant="outline" borderColor="var(--border-strong)" focusVisibleStyle={RING} $max-md={{ minH: 44 }} data-slot="flow-ops-triggers-run-start" disabled={busy} aria-busy={act.busy === 'run'} onPress={() => setAsking(true)}>
            <Play size={14} aria-hidden />
            {act.busy === 'run' ? t('Starting…') : t('Start a real run')}
          </Button>
        </XStack>
        {run ? (
          <YStack data-slot="flow-ops-triggers-run-result" gap="$2" minW={0}>
            <Notice tone="done">
              {t('Hanzo Cloud answered with run')} <bdi dir="ltr">{run.id}</bdi>
              {', '}
              {t('status as sent:')} {run.status ? <bdi dir="ltr">{run.status}</bdi> : t('not reported')}
            </Notice>
            <OutcomeMark outcome={outcome(run.status)} said={run.status} />
          </YStack>
        ) : null}
        {refusal ? <Refused lead={refusal.lead} problem={refusal.problem} /> : null}
      </Panel>
      <Ask
        slot="flow-ops-triggers-run-confirm"
        open={asking}
        title={t('Start a real run?')}
        body={t('This is a real run, not a test. Its steps send messages, post, and may charge. There is no dry run.')}
        yes={t('Start a real run')}
        onYes={start}
        onOpenChange={setAsking}
      />
    </YStack>
  )
}
