'use client'

/**
 * INSTALL — put a starter flow in the org, and see what changed between the
 * versions of the flow in hand.
 *
 * Two sections, each reading the platform and nothing else:
 *
 *   1. Starters. `starters()` lists what can be installed and `automations()`
 *      what the org already has; a starter is "installed" only when an
 *      automation carries its exact name and its exact instructions — two
 *      documents the platform sent, compared as they came. `install(starter)`
 *      creates one automation that is OFF and asks before it acts, so nothing
 *      runs until someone turns it on in Triggers.
 *   2. Versions. `flow(id)` and `versions(id)` list a flow's revisions and which
 *      one runs; `diffVersions` (contract) compares two of them step by step;
 *      `publish(id, version)` pins the version runs execute and
 *      `publish(id, '')` clears the pin so the latest runs.
 *
 * Nothing here runs a flow, and nothing is shown as done until the platform
 * says so. A starter has no version (GAPS.templateVersion) and a durable flow
 * has no canvas to open (GAPS.canvasLink): both are drawn as unavailable.
 */

import { useId, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import type { Say } from '@hanzo/i18n'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Picker, Text } from '@hanzo/ui'
import { CheckCircle2, ChevronDown, ChevronRight, CircleDashed, CircleHelp, Download, Equal, FileDiff, Minus, PenLine, Pin, PinOff, Plus, TriangleAlert, type LucideIcon } from 'lucide-react'
import { diffVersions, type Automation, type FlowClient, type FlowVersion, type PopulatedFlow, type Reply, type Schedule, type Starter, type StepChange } from '../contract'
import { Fact, Failed, Heading, Loading, Nothing, Notice, Panel, Raw, Screen, Stamp, Unavailable, explain, useAct, useLoad } from './kit'

const RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

type Act = ReturnType<typeof useAct>

export function Install({ client, flowId, onInstalled }: { client: FlowClient; flowId: string | null; onInstalled?: (flowId: string) => void }) {
  const { t } = useI18n()
  // One lock for the whole screen: while an install or a publish is in flight, every other action waits.
  const act = useAct()
  return (
    <Screen slot="flow-ops-install" title={t('Install')} lede={t('Install a starter as an automation that is off, and compare or publish the versions of a flow.')}>
      <Starters client={client} act={act} onInstalled={onInstalled} />
      <YStack data-slot="flow-ops-install-versions" role="region" aria-label={t('Versions')} gap="$3" minW={0}>
        <Heading>{t('Versions')}</Heading>
        {flowId === null ? <Nothing title={t('Choose a flow')} body={t('Its versions, what changed between them and which one runs are shown here.')} /> : <Versions client={client} flowId={flowId} act={act} />}
        <Unavailable gap="canvasLink" />
      </YStack>
    </Screen>
  )
}

// ── Asking first ────────────────────────────────────────────────────────────

/**
 * The confirm in front of a change: what will happen, Cancel first (it takes the
 * focus the dialog opens with, so Enter never says yes by accident), then the yes.
 * Focus goes back to the control that asked.
 */
function Ask({ slot, open, title, body, yes, children, onYes, onOpenChange }: { slot: string; open: boolean; title: string; body: string; yes: string; children?: ReactNode; onYes: () => void; onOpenChange: (open: boolean) => void }) {
  const { t } = useI18n()
  const from = useRef<HTMLElement | null>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-slot={slot}
        maxW={520}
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
        {children ? (
          <YStack gap="$2" minW={0} maxH={320} overflowY="auto" overflowX="hidden">
            {children}
          </YStack>
        ) : null}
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

/** A state as an icon and a word together, never colour alone. */
function Mark({ slot, state, icon: Icon, tone, children }: { slot: string; state?: string; icon: LucideIcon; tone?: string; children: ReactNode }) {
  return (
    <XStack data-slot={slot} data-state={state} gap="$1.5" items="center" minW={0}>
      <Icon size={14} color={tone} aria-hidden />
      <Text fontSize="$2" fontWeight="500" color="$ink" minW={0}>
        {children}
      </Text>
    </XStack>
  )
}

// ── Starters ────────────────────────────────────────────────────────────────

function dayWord(day: string, t: Say): string {
  switch (day) {
    case 'mon':
      return t('Monday')
    case 'tue':
      return t('Tuesday')
    case 'wed':
      return t('Wednesday')
    case 'thu':
      return t('Thursday')
    case 'fri':
      return t('Friday')
    case 'sat':
      return t('Saturday')
    case 'sun':
      return t('Sunday')
    default:
      return day
  }
}

/** A schedule in plain words, from the fields the platform sent and nothing else: no next run is worked out here. */
function scheduleWords(s: Schedule | null, t: Say): string {
  if (!s) return t('No schedule: it runs only when asked')
  const { at, cron } = s
  switch (s.kind) {
    case 'manual':
      return t('Only when asked')
    case 'hourly':
      return at ? t('Every hour, at minute {at}', { at }) : t('Every hour')
    case 'daily':
      return at ? t('Every day at {at}', { at }) : t('Every day, time not reported')
    case 'weekdays':
      return at ? t('Every weekday at {at}', { at }) : t('Every weekday, time not reported')
    case 'weekly': {
      const day = dayWord(s.day, t)
      if (day && at) return t('Every week on {day} at {at}', { day, at })
      if (day) return t('Every week on {day}, time not reported', { day })
      return at ? t('Every week at {at}, day not reported', { at }) : t('Every week, day and time not reported')
    }
    case 'cron':
      return cron ? t('On the cron expression {cron}', { cron }) : t('Cron, expression not reported')
    case 'once':
      return at ? t('Once, at {at}', { at }) : t('Once, with no time')
    default:
      return s.kind
  }
}

/** A `once` schedule with no time is run by the platform as it is created, whether or not it is created off (apps/auto automation.go). */
const runsOnCreate = (s: Schedule | null): boolean => s?.kind === 'once' && !s.at

/** What the org already has for a starter: an exact copy, one of the same name with other instructions, or nothing. */
type Match = { state: 'unknown' } | { state: 'absent' } | { state: 'installed'; found: Automation[] } | { state: 'differs'; found: Automation[] }

function matchOf(starter: Starter, automations: Automation[] | undefined): Match {
  if (!automations) return { state: 'unknown' }
  const named = automations.filter((a) => a.name === starter.name)
  const same = named.filter((a) => a.instructions === starter.instructions)
  if (same.length) return { state: 'installed', found: same }
  return named.length ? { state: 'differs', found: named } : { state: 'absent' }
}

type Said = { tone: 'done'; id: string; name: string; enabled: boolean } | { tone: 'error'; name: string; why: string }

function Starters({ client, act, onInstalled }: { client: FlowClient; act: Act; onInstalled?: (flowId: string) => void }) {
  const { t } = useI18n()
  const starters = useLoad((signal) => client.starters(signal), 'starters')
  const automations = useLoad((signal) => client.automations(signal), 'automations')
  const [asked, setAsked] = useState<Starter | null>(null)
  const [open, setOpen] = useState(false)
  const [said, setSaid] = useState<Said | null>(null)

  const install = (starter: Starter) =>
    act.run(`install:${starter.key}`, async () => {
      setSaid(null)
      const reply = await client.install(starter)
      if (!reply.ok) {
        setSaid({ tone: 'error', name: starter.name, why: explain(reply.problem, t) })
        return
      }
      // Everything said from here is the platform's own answer: the id it made and whether it is on.
      setSaid({ tone: 'done', id: reply.data.id, name: reply.data.name || starter.name, enabled: reply.data.enabled })
      onInstalled?.(reply.data.id)
      automations.reload()
    })

  const known = automations.state === 'ready' ? automations.data : undefined
  const askedMatch = asked ? matchOf(asked, known) : null

  return (
    <YStack data-slot="flow-ops-install-starters" role="region" aria-label={t('Starters')} gap="$3" minW={0}>
      <Heading>{t('Starters')}</Heading>
      {said?.tone === 'done' ? (
        <Notice tone="done">
          {t('Installed {name}. The new automation is {id}.', { name: said.name, id: <bdi dir="ltr">{said.id}</bdi> })} {t(said.enabled ? 'Hanzo Cloud reports it is on.' : 'It is off: turn it on in Triggers.')}
        </Notice>
      ) : said?.tone === 'error' ? (
        <Notice tone="error">{t('{name} was not installed. {why}', { name: said.name, why: said.why })}</Notice>
      ) : null}
      {automations.state === 'failed' ? <Failed what={t('What is already installed could not be read')} problem={automations.problem} onRetry={automations.reload} /> : null}
      {starters.state === 'loading' ? (
        <Loading label={t('Loading starters')} />
      ) : starters.state === 'failed' ? (
        <Failed what={t('The starters could not be loaded')} problem={starters.problem} onRetry={starters.reload} />
      ) : starters.data.length === 0 ? (
        <Nothing title={t('No starters')} body={t('Hanzo Cloud lists no starter flows for this organization.')} />
      ) : (
        <YStack gap="$2.5" minW={0}>
          {starters.data.map((starter) => (
            <StarterRow
              key={starter.key}
              starter={starter}
              match={matchOf(starter, known)}
              checking={automations.state === 'loading'}
              busy={act.busy}
              onAsk={() => {
                setAsked(starter)
                setOpen(true)
              }}
            />
          ))}
        </YStack>
      )}
      <Unavailable gap="templateVersion" />
      <Ask
        slot="flow-ops-install-confirm"
        open={open && asked !== null}
        title={asked ? t('Install {name}?', { name: asked.name }) : ''}
        body={t('This creates one automation and leaves it off. Nothing runs until someone turns it on in Triggers.')}
        yes={t('Install')}
        onOpenChange={setOpen}
        onYes={() => {
          if (asked) void install(asked)
        }}
      >
        {asked ? (
          <>
            <Fact label={t('Name')}>{asked.name}</Fact>
            <Fact label={t('Schedule')}>{scheduleWords(asked.schedule, t)}</Fact>
            {asked.schedule ? <Fact label={t('Time zone')}>{asked.schedule.tz}</Fact> : null}
            <Fact label={t('Created')}>{t('Off (enabled: false). Its schedule is not armed.')}</Fact>
            <Fact label={t('Permissions')}>{t('ask: each run proposes what it would do and changes nothing.')}</Fact>
            <Fact label={t('Made in')} mono>
              workflow
            </Fact>
            <Raw label={t('Instructions that will be created')} value={asked.instructions} />
            {asked.schedule && !asked.schedule.tz ? (
              <Text fontSize="$1" color="$soft" data-slot="flow-ops-install-confirm-zone">
                {t('The starter names no time zone, and none is sent. Hanzo Cloud reads a schedule with no zone in UTC.')}
              </Text>
            ) : null}
            {runsOnCreate(asked.schedule) ? (
              <Notice tone="error">{t('This schedule is once with no time. Hanzo Cloud runs such an automation one time as it is created, even when it is created off.')}</Notice>
            ) : null}
            {askedMatch?.state === 'installed' || askedMatch?.state === 'differs' ? (
              <Text fontSize="$1" color="$soft" data-slot="flow-ops-install-confirm-again">
                {t('An automation with this name already exists. This creates another one beside it.')}
              </Text>
            ) : askedMatch?.state === 'unknown' ? (
              <Text fontSize="$1" color="$soft" data-slot="flow-ops-install-confirm-again">
                {t('What is already installed has not been read, so this may create a second copy.')}
              </Text>
            ) : null}
          </>
        ) : null}
      </Ask>
    </YStack>
  )
}

function StarterRow({ starter, match, checking, busy, onAsk }: { starter: Starter; match: Match; checking: boolean; busy: string | null; onAsk: () => void }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const body = useId()
  const installing = busy === `install:${starter.key}`
  return (
    <Panel slot={`flow-ops-install-starter-${starter.key}`} label={starter.name || starter.key} tone={match.state === 'differs' ? 'attention' : 'plain'}>
      <XStack items="flex-start" justify="space-between" gap="$3" flexWrap="wrap" minW={0}>
        <YStack gap="$1" flex={1} minW={200}>
          <Text fontSize="$3" fontWeight="600" color="$ink" $platform-web={{ overflowWrap: 'anywhere' }}>
            {starter.name || <bdi dir="ltr">{starter.key}</bdi>}
          </Text>
          {starter.description ? (
            <Text fontSize="$2" color="$soft">
              {starter.description}
            </Text>
          ) : null}
        </YStack>
        <Button size="sm" variant="outline" borderColor="var(--border-strong)" focusVisibleStyle={RING} $max-md={{ minH: 44 }} data-slot={`flow-ops-install-go-${starter.key}`} disabled={busy !== null} aria-busy={installing || undefined} onPress={onAsk}>
          <Download size={14} aria-hidden />
          {installing ? t('Installing') : t(match.state === 'installed' || match.state === 'differs' ? 'Install another copy' : 'Install')}
        </Button>
      </XStack>

      {match.state === 'installed' ? (
        <Mark slot="flow-ops-install-starter-state" state="installed" icon={CheckCircle2} tone="var(--state-online)">
          {t('Installed')}
        </Mark>
      ) : match.state === 'differs' ? (
        <Mark slot="flow-ops-install-starter-state" state="differs" icon={TriangleAlert}>
          {t('Installed, instructions differ')}
        </Mark>
      ) : match.state === 'absent' ? (
        <Mark slot="flow-ops-install-starter-state" state="absent" icon={CircleDashed}>
          {t('Not installed')}
        </Mark>
      ) : (
        <Mark slot="flow-ops-install-starter-state" state="unknown" icon={CircleHelp}>
          {t(checking ? 'Checking what is installed' : 'Not known whether this is installed')}
        </Mark>
      )}
      {match.state === 'installed'
        ? match.found.map((a) => (
            <Fact key={a.id} label={t('Automation')}>
              <bdi dir="ltr">{a.id}</bdi> · {t(a.enabled ? 'on' : 'off')}
            </Fact>
          ))
        : null}

      <Fact label={t('Suggested schedule')}>{scheduleWords(starter.schedule, t)}</Fact>
      {starter.schedule ? <Fact label={t('Time zone')}>{starter.schedule.tz}</Fact> : null}

      {match.state === 'differs' ? (
        <XStack data-slot="flow-ops-install-starter-differs" gap="$3" flexWrap="wrap" items="flex-start" minW={0}>
          <YStack gap="$1" flex={1} minW={220}>
            <Text fontSize="$1" color="$quiet">
              {t('The starter says')}
            </Text>
            <Raw label={t('Instructions of the starter {name}', { name: starter.name })} value={starter.instructions} />
          </YStack>
          {match.found.map((a) => (
            <YStack key={a.id} gap="$1" flex={1} minW={220}>
              <Text fontSize="$1" color="$quiet">
                {t('Automation {id} says', { id: <bdi dir="ltr">{a.id}</bdi> })}
              </Text>
              {a.instructions ? (
                <Raw label={t('Instructions of the automation {id}', { id: a.id })} value={a.instructions} />
              ) : (
                <Text fontSize="$1" color="$quiet">
                  {t('No instructions reported')}
                </Text>
              )}
            </YStack>
          ))}
        </XStack>
      ) : (
        <>
          <XStack>
            <Button size="sm" variant="ghost" focusVisibleStyle={RING} data-slot={`flow-ops-install-expand-${starter.key}`} aria-expanded={open} aria-controls={body} onPress={() => setOpen((o) => !o)}>
              {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
              {t(open ? 'Hide instructions' : 'Show instructions')}
            </Button>
          </XStack>
          {open ? (
            <YStack id={body} minW={0}>
              <Raw label={t('Instructions of the starter {name}', { name: starter.name })} value={starter.instructions} />
            </YStack>
          ) : null}
        </>
      )}
    </Panel>
  )
}

// ── Versions ────────────────────────────────────────────────────────────────

type Pinned = { tone: 'done'; pinned: string } | { tone: 'error'; why: string }

/** What a confirm is about: pinning one version, or clearing the pin. */
type Change = { kind: 'publish'; version: FlowVersion } | { kind: 'latest' }

function Versions({ client, flowId, act }: { client: FlowClient; flowId: string; act: Act }) {
  const { t, format } = useI18n()
  const got = useLoad(async (signal): Promise<Reply<{ flow: PopulatedFlow; versions: FlowVersion[] }>> => {
    const [flow, versions] = await Promise.all([client.flow(flowId, signal), client.versions(flowId, signal)])
    if (!flow.ok) return { ok: false, problem: flow.problem }
    if (!versions.ok) return { ok: false, problem: versions.problem }
    return { ok: true, data: { flow: flow.data, versions: versions.data } }
  }, flowId)
  const [asked, setAsked] = useState<Change | null>(null)
  const [open, setOpen] = useState(false)
  const [said, setSaid] = useState<Pinned | null>(null)
  const [beforeId, setBeforeId] = useState('')
  const [afterId, setAfterId] = useState('')

  const publish = (versionId: string) =>
    act.run(`publish:${versionId}`, async () => {
      setSaid(null)
      const reply = await client.publish(flowId, versionId)
      if (!reply.ok) {
        setSaid({ tone: 'error', why: explain(reply.problem, t) })
        return
      }
      // What is said is what the platform answered it now runs, not what was asked of it.
      setSaid({ tone: 'done', pinned: reply.data.publishedVersionId })
      got.reload()
    })

  if (got.state === 'loading') return <Loading label={t('Loading versions')} />
  if (got.state === 'failed') return <Failed what={t('The versions could not be loaded')} problem={got.problem} onRetry={got.reload} />

  const { flow, versions } = got.data
  const pinned = flow.publishedVersionId
  const latestId = flow.version?.id ?? ''
  const notice =
    said?.tone === 'done' ? (
      <Notice tone="done">{said.pinned ? t('Hanzo Cloud now reports version {id} as the one runs execute.', { id: <bdi dir="ltr">{said.pinned}</bdi> }) : t('Hanzo Cloud now reports no pinned version: runs execute the latest version.')}</Notice>
    ) : said?.tone === 'error' ? (
      <Notice tone="error">{t('Nothing was changed. {why}', { why: said.why })}</Notice>
    ) : null

  if (versions.length === 0)
    return (
      <>
        {notice}
        <Nothing title={t('No versions')} body={t('Hanzo Cloud lists no versions for this flow.')} />
      </>
    )

  // The newest is the one the platform names as the flow's latest; the list itself comes newest first.
  const newest = versions.find((v) => v.id === latestId) ?? versions[0]
  const published = versions.find((v) => v.id === pinned)
  const after = versions.find((v) => v.id === afterId) ?? newest
  const before = versions.find((v) => v.id === beforeId) ?? (published && published.id !== newest.id ? published : versions.find((v) => v.id !== newest.id))
  const label = (v: FlowVersion): string => [v.displayName || t('No name reported'), v.created ? format.date(v.created, { dateStyle: 'medium', timeStyle: 'short' }) : '', v.id].filter(Boolean).join(' · ')

  return (
    <>
      {notice}
      <Panel slot="flow-ops-install-flow" label={t('Which version runs')}>
        <Fact label={t('Flow')} mono>
          <bdi dir="ltr">{flow.id}</bdi>
        </Fact>
        <Fact label={t('Status')}>{flow.status}</Fact>
        {pinned === '' ? (
          <Mark slot="flow-ops-install-runs" state="latest" icon={PinOff}>
            {t('No version is published. Runs execute the latest version.')}
          </Mark>
        ) : (
          <>
            <Mark slot="flow-ops-install-runs" state="pinned" icon={Pin}>
              {t('Runs execute the published version {id}.', { id: <bdi dir="ltr">{pinned}</bdi> })}
            </Mark>
            {published ? null : (
              <Text fontSize="$1" color="$soft">
                {t('That version is not in the list Hanzo Cloud sent.')}
              </Text>
            )}
            <XStack>
              <Button
                size="sm"
                variant="outline"
                borderColor="var(--border-strong)"
                focusVisibleStyle={RING}
                $max-md={{ minH: 44 }}
                data-slot="flow-ops-install-unpin"
                disabled={act.busy !== null}
                aria-busy={act.busy === 'publish:' || undefined}
                onPress={() => {
                  setAsked({ kind: 'latest' })
                  setOpen(true)
                }}
              >
                <PinOff size={14} aria-hidden />
                {act.busy === 'publish:' ? t('Changing') : t('Run the latest version instead')}
              </Button>
            </XStack>
          </>
        )}
      </Panel>

      <YStack gap="$2.5" minW={0} role="list" aria-label={t('Versions, newest first')}>
        {versions.map((v) => {
          const isPublished = v.id === pinned
          const isLatest = v.id === latestId
          const publishing = act.busy === `publish:${v.id}`
          return (
            <YStack key={v.id} role="listitem" minW={0}>
              <Panel slot={`flow-ops-install-version-${v.id}`} tone={isPublished ? 'attention' : 'plain'}>
                <XStack items="flex-start" justify="space-between" gap="$3" flexWrap="wrap" minW={0}>
                  <YStack gap="$1" flex={1} minW={200}>
                    <Text fontSize="$3" fontWeight="600" color="$ink" $platform-web={{ overflowWrap: 'anywhere' }}>
                      {v.displayName || t('No name reported')}
                    </Text>
                    <Text fontSize="$1" color="$quiet" fontFamily="$mono" $platform-web={{ overflowWrap: 'anywhere' }}>
                      <bdi dir="ltr">{v.id}</bdi>
                    </Text>
                  </YStack>
                  {isPublished ? null : (
                    <Button
                      size="sm"
                      variant="outline"
                      borderColor="var(--border-strong)"
                      focusVisibleStyle={RING}
                      $max-md={{ minH: 44 }}
                      data-slot={`flow-ops-install-publish-${v.id}`}
                      disabled={act.busy !== null}
                      aria-busy={publishing || undefined}
                      aria-label={t('Publish this version: {name}', { name: label(v) })}
                      onPress={() => {
                        setAsked({ kind: 'publish', version: v })
                        setOpen(true)
                      }}
                    >
                      <Pin size={14} aria-hidden />
                      {publishing ? t('Publishing') : t('Publish this version')}
                    </Button>
                  )}
                </XStack>
                <XStack gap="$3" flexWrap="wrap" items="center" minW={0}>
                  {isPublished ? (
                    <Mark slot="flow-ops-install-version-runs" state="published" icon={Pin}>
                      {t('Published — runs execute this')}
                    </Mark>
                  ) : isLatest && pinned === '' ? (
                    <Mark slot="flow-ops-install-version-runs" state="latest" icon={CheckCircle2}>
                      {t('Latest — runs execute this')}
                    </Mark>
                  ) : isLatest ? (
                    <Mark slot="flow-ops-install-version-latest" icon={CircleDashed}>
                      {t('Latest')}
                    </Mark>
                  ) : null}
                  {v.valid ? (
                    <Mark slot="flow-ops-install-version-valid" state="valid" icon={CheckCircle2} tone="var(--state-online)">
                      {t('Valid')}
                    </Mark>
                  ) : (
                    <Mark slot="flow-ops-install-version-valid" state="invalid" icon={TriangleAlert} tone="var(--state-error)">
                      {t('Not valid')}
                    </Mark>
                  )}
                </XStack>
                <Fact label={t('State')}>{v.state}</Fact>
                <XStack gap="$3" flexWrap="wrap" minW={0}>
                  <Stamp at={v.created} label={t('Created')} />
                  <Stamp at={v.updated} label={t('Updated')} />
                </XStack>
              </Panel>
            </YStack>
          )
        })}
      </YStack>

      <Panel slot="flow-ops-install-compare" label={t('Compare two versions')}>
        <XStack gap="$2" items="center">
          <FileDiff size={15} aria-hidden />
          <Text fontSize="$3" fontWeight="500" color="$ink">
            {t('Compare two versions')}
          </Text>
        </XStack>
        {!before ? (
          <Text fontSize="$2" color="$quiet" data-slot="flow-ops-install-compare-none">
            {t('This flow has one version, so there is nothing to compare.')}
          </Text>
        ) : (
          <>
            <XStack gap="$3" flexWrap="wrap" minW={0}>
              <Choose slot="flow-ops-install-compare-before" label={t('Compare')} value={before.id} versions={versions} say={label} onChoose={setBeforeId} />
              <Choose slot="flow-ops-install-compare-after" label={t('With')} value={after.id} versions={versions} say={label} onChoose={setAfterId} />
            </XStack>
            <Text fontSize="$1" color="$quiet">
              {t('Steps are matched by name. This compares the two documents Hanzo Cloud sent; nothing is run.')}
            </Text>
            <Diff changes={diffVersions(before, after)} />
          </>
        )}
      </Panel>

      <Ask
        slot="flow-ops-install-publish-confirm"
        open={open && asked !== null}
        title={asked?.kind === 'publish' ? t('Publish this version?') : t('Run the latest version instead?')}
        body={asked?.kind === 'publish' ? t('Runs of this flow will execute this version from now on.') : t('The published version is no longer pinned. Runs of this flow will execute the latest version from now on.')}
        yes={asked?.kind === 'publish' ? t('Publish') : t('Run the latest')}
        onOpenChange={setOpen}
        onYes={() => {
          if (asked) void publish(asked.kind === 'publish' ? asked.version.id : '')
        }}
      >
        <Fact label={t('Flow')} mono>
          <bdi dir="ltr">{flow.id}</bdi>
        </Fact>
        {asked?.kind === 'publish' ? (
          <>
            <Fact label={t('Version')}>{asked.version.displayName}</Fact>
            <Fact label={t('Version id')} mono>
              <bdi dir="ltr">{asked.version.id}</bdi>
            </Fact>
            <Fact label={t('State')}>{asked.version.state}</Fact>
            <Fact label={t('Checked')}>{t(asked.version.valid ? 'Hanzo Cloud marks this version valid.' : 'Hanzo Cloud marks this version not valid.')}</Fact>
          </>
        ) : (
          <Fact label={t('Published now')} mono>
            <bdi dir="ltr">{pinned}</bdi>
          </Fact>
        )}
      </Ask>
    </>
  )
}

/** One side of the comparison: the platform's own select, which a long list wants on a phone. */
function Choose({ slot, label, value, versions, say, onChoose }: { slot: string; label: string; value: string; versions: FlowVersion[]; say: (v: FlowVersion) => string; onChoose: (id: string) => void }) {
  const id = useId()
  return (
    <YStack gap="$1" flex={1} minW={220}>
      <Text render="label" {...{ htmlFor: id }} fontSize="$1" color="$quiet">
        {label}
      </Text>
      <Picker id={id} data-slot={slot} aria-label={label} value={value} onChange={(e) => onChoose(e.target.value)}>
        {versions.map((v) => (
          <option key={v.id} value={v.id}>
            {say(v)}
          </option>
        ))}
      </Picker>
    </YStack>
  )
}

const CHANGE: Record<StepChange['change'], { icon: LucideIcon; tone?: string }> = {
  added: { icon: Plus, tone: 'var(--state-online)' },
  removed: { icon: Minus, tone: 'var(--state-error)' },
  changed: { icon: PenLine },
  same: { icon: Equal },
}

function changeWord(change: StepChange['change'], t: Say): string {
  switch (change) {
    case 'added':
      return t('Added')
    case 'removed':
      return t('Removed')
    case 'changed':
      return t('Changed')
    case 'same':
      return t('Unchanged')
  }
}

/** What `diffVersions` returned, row for row: nothing is counted, ranked or read into it here. */
function Diff({ changes }: { changes: StepChange[] }) {
  const { t } = useI18n()
  if (changes.length === 0)
    return (
      <Text fontSize="$2" color="$quiet" data-slot="flow-ops-install-diff-empty">
        {t('Neither version has a step.')}
      </Text>
    )
  return (
    <YStack data-slot="flow-ops-install-diff" role="list" aria-label={t('Steps, compared')} gap="$2" minW={0}>
      {changes.map((step) => (
        <YStack key={step.name} role="listitem" data-slot={`flow-ops-install-diff-${step.name}`} data-change={step.change} gap="$1.5" p="$2.5" rounded="$3" borderWidth={1} borderColor="$edge" minW={0}>
          <XStack gap="$2" items="center" flexWrap="wrap" minW={0}>
            <Mark slot="flow-ops-install-diff-change" state={step.change} icon={CHANGE[step.change].icon} tone={CHANGE[step.change].tone}>
              {changeWord(step.change, t)}
            </Mark>
            <Text fontSize="$2" color="$ink" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
              {step.displayName}
            </Text>
            <Text fontSize="$1" color="$quiet" fontFamily="$mono" minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
              <bdi dir="ltr">{step.name}</bdi>
            </Text>
          </XStack>
          {step.fields.map((f) => (
            <YStack key={f.field} data-slot="flow-ops-install-diff-field" data-field={f.field} gap="$1" minW={0}>
              <Text fontSize="$1" color="$soft" fontFamily="$mono" $platform-web={{ overflowWrap: 'anywhere' }}>
                <bdi dir="ltr">{f.field}</bdi>
              </Text>
              <XStack gap="$2" flexWrap="wrap" items="flex-start" minW={0}>
                <Side label={t('Before')} name={t('{field} before', { field: f.field })} value={f.before} />
                <Side label={t('After')} name={t('{field} after', { field: f.field })} value={f.after} />
              </XStack>
            </YStack>
          ))}
        </YStack>
      ))}
    </YStack>
  )
}

/** One side of a changed field, verbatim; a side with no value says so rather than drawing an empty box. */
function Side({ label, name, value }: { label: string; name: string; value: string }) {
  const { t } = useI18n()
  return (
    <YStack gap="$1" flex={1} minW={200}>
      <Text fontSize="$1" color="$quiet">
        {label}
      </Text>
      {value === '' ? (
        <Text fontSize="$1" color="$quiet" aria-label={name}>
          {t('not set')}
        </Text>
      ) : (
        <Raw label={name} value={value} />
      )}
    </YStack>
  )
}
