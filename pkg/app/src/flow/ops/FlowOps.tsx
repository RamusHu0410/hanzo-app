'use client'

/**
 * FLOW OPERATIONS — the five screens a durable flow is run from, in one frame:
 * Inbox (approvals), Runs (the timeline), Triggers (setup, health, on and off,
 * a test run), Install (starters, versions and their differences) and Ledger
 * (handoff, costs, audit).
 *
 * The frame owns two things the screens share: which screen is open, and which
 * flow is in view. Both live in the address (`/flow/ops/<screen>/<flow>/<run>`),
 * so a screen can be linked to, reloaded and gone back to. Every screen talks to
 * the platform through the one client made here (`contract.ts`).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import type { Say } from '@hanzo/i18n'
import { XStack, YStack } from '@hanzo/gui'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Text } from '@hanzo/ui'
import { History, Inbox as InboxIcon, PackagePlus, ReceiptText, Zap, type LucideIcon } from 'lucide-react'
import { flowClient, send as appSend, type DurableFlow, type FlowClient, type Send } from '../contract'
import { FLOW_OPS_SCREENS, flowOpsPath, type FlowOpsScreen } from '../types'
import { Inbox } from './Inbox'
import { Install } from './Install'
import { explain, useLoad } from './kit'
import { Ledger } from './Ledger'
import { Timeline } from './Timeline'
import { Triggers } from './Triggers'

const ICONS: Record<FlowOpsScreen, LucideIcon> = { inbox: InboxIcon, runs: History, triggers: Zap, install: PackagePlus, ledger: ReceiptText }

/** A screen's name, in words. */
export function flowOpsLabel(screen: FlowOpsScreen, t: Say): string {
  switch (screen) {
    case 'inbox':
      return t('Inbox')
    case 'runs':
      return t('Runs')
    case 'triggers':
      return t('Triggers')
    case 'install':
      return t('Install')
    case 'ledger':
      return t('Ledger')
  }
}

/** How many unnamed flows have their name read at once, and how many at most. */
const NAME_READS = 4
const NAME_LIMIT = 40

/**
 * The names of the org's flows. The flow list carries none, so they come from
 * two reads: the automations list names every flow that is an automation in one
 * call, and the rest are read one flow at a time, a few at once, up to a bound.
 * A flow whose name could not be read is shown by its id, which is the truth.
 */
function useFlowNames(client: FlowClient, flows: readonly DurableFlow[] | undefined): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({})
  const ids = useMemo(() => (flows ?? []).map((f) => f.id).join('\n'), [flows])
  useEffect(() => {
    if (!ids) return
    const stop = new AbortController()
    const all = ids.split('\n')
    void (async () => {
      const found: Record<string, string> = {}
      const autos = await client.automations(stop.signal).catch(() => null)
      if (stop.signal.aborted) return
      if (autos?.ok) for (const a of autos.data) if (a.name) found[a.id] = a.name
      setNames({ ...found })
      const rest = all.filter((id) => !found[id]).slice(0, NAME_LIMIT)
      let next = 0
      const worker = async () => {
        while (next < rest.length && !stop.signal.aborted) {
          const id = rest[next++]
          const got = await client.flow(id, stop.signal).catch(() => null)
          if (stop.signal.aborted) return
          const name = got?.ok ? got.data.version?.displayName : ''
          if (name) {
            found[id] = name
            setNames({ ...found })
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(NAME_READS, rest.length) }, worker))
    })()
    return () => stop.abort()
  }, [client, ids])
  return names
}

/** Which flow is in view: a select over the org's durable flows. */
function FlowPicker({ client, flowId, onPick }: { client: FlowClient; flowId: string | null; onPick: (flowId: string) => void }) {
  const { t } = useI18n()
  const flows = useLoad((signal) => client.flows(signal), 'flows')
  const names = useFlowNames(client, flows.data)

  if (flows.state === 'loading')
    return (
      <Text data-slot="flow-ops-picker-loading" role="status" fontSize="$2" color="$quiet">
        {t('Loading flows')}
      </Text>
    )
  if (flows.state === 'failed')
    return (
      <Text data-slot="flow-ops-picker-failed" role="alert" fontSize="$2" color="var(--state-error)">
        {t('Flows could not be loaded: {why}', { why: explain(flows.problem, t) })}
      </Text>
    )
  if (flows.data.length === 0)
    return (
      <Text data-slot="flow-ops-picker-empty" fontSize="$2" color="$quiet">
        {t('This organization has no flows yet. Install one to begin.')}
      </Text>
    )
  // A flow the address names but the list does not hold (deleted, or beyond the page) is still shown, by its id.
  const known = flows.data.some((f) => f.id === flowId)
  return (
    <XStack data-slot="flow-ops-picker" items="center" gap="$2" minW={0} flexWrap="wrap">
      <Text fontSize="$2" color="$quiet" shrink={0}>
        {t('Flow')}
      </Text>
      <Select value={flowId ?? ''} onValueChange={(id: string) => id && onPick(id)}>
        <SelectTrigger data-slot="flow-ops-picker-trigger" aria-label={t('Flow in view')} minW={200} maxW={320}>
          <SelectValue placeholder={t('Choose a flow')} />
        </SelectTrigger>
        <SelectContent>
          {flowId && !known ? (
            <SelectItem value={flowId}>
              <bdi dir="ltr">{flowId}</bdi>
            </SelectItem>
          ) : null}
          {flows.data.map((f) => (
            <SelectItem key={f.id} value={f.id}>
              {names[f.id] ? names[f.id] : <bdi dir="ltr">{f.id}</bdi>}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </XStack>
  )
}

export function FlowOps({
  screen,
  flowId,
  runId,
  onNavigate,
  send = appSend,
}: {
  screen: FlowOpsScreen
  /** The durable flow in view, or null for none. */
  flowId: string | null
  /** The run the Runs screen opens on. */
  runId?: string | null
  onNavigate: (to: string) => void
  /** The transport; the app's own unless a test passes one. */
  send?: Send
}) {
  const { t } = useI18n()
  const client = useMemo(() => flowClient(send), [send])
  const go = useRef(onNavigate)
  go.current = onNavigate

  return (
    <YStack data-slot="flow-ops" flex={1} minW={0} minH={0}>
      <XStack
        data-slot="flow-ops-bar"
        px="$5"
        py="$2"
        gap="$3"
        items="center"
        justify="space-between"
        flexWrap="wrap"
        borderBottomWidth={1}
        borderColor="$edge"
        shrink={0}
        $max-md={{ px: '$3', gap: '$2' }}
      >
        <XStack render="nav" aria-label={t('Flow operations')} gap="$1" items="center" maxW="100%" overflowX="auto" overflowY="hidden">
          {FLOW_OPS_SCREENS.map((id) => {
            const active = id === screen
            const Icon = ICONS[id]
            return (
              <XStack
                key={id}
                render="button"
                {...{ type: 'button' }}
                data-slot={`flow-ops-tab-${id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => go.current(flowOpsPath(id, flowId))}
                px="$2.5"
                py="$1.5"
                rounded="$3"
                gap="$1.5"
                items="center"
                shrink={0}
                borderWidth={0}
                bg={active ? '$raised' : 'transparent'}
                cursor="pointer"
                hoverStyle={{ bg: active ? '$raised' : '$hover' }}
                focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
              >
                <Icon size={13} aria-hidden />
                <Text fontSize="$2" fontWeight={active ? '600' : '400'} color={active ? '$ink' : '$soft'}>
                  {flowOpsLabel(id, t)}
                </Text>
              </XStack>
            )
          })}
        </XStack>
        {screen === 'inbox' ? null : <FlowPicker client={client} flowId={flowId} onPick={(id) => go.current(flowOpsPath(screen, id))} />}
      </XStack>

      {screen === 'inbox' ? (
        <Inbox client={client} onOpenRun={(run, flow) => go.current(flowOpsPath('runs', flow || null, run))} />
      ) : screen === 'runs' ? (
        <Timeline client={client} flowId={flowId} focusRunId={runId ?? null} />
      ) : screen === 'triggers' ? (
        <Triggers client={client} flowId={flowId} onRunStarted={(run) => go.current(flowOpsPath('runs', flowId, run))} />
      ) : screen === 'install' ? (
        <Install client={client} flowId={flowId} onInstalled={(id) => go.current(flowOpsPath('install', id))} />
      ) : (
        <Ledger client={client} flowId={flowId} />
      )}
    </YStack>
  )
}
