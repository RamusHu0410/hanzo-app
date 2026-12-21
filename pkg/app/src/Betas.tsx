'use client'

// The apps in beta: which this reader may open, the canonical catalog
// (HIP-1418), and the progressive unlock game (pick first 3 beta apps, then
// unlock +1 per day under controlled cohort admission).
//
// WHO MAY OPEN ONE is the cloud's answer, never this page's. Each app in beta is
// either granted via principal switch `beta.<id>` (GET /v1/flag/platform) or
// unlocked via the progressive beta program (GET /v1/marketing/beta).
//
// PROGRESSIVE UNLOCK CONTRACT:
// - GET  /v1/marketing/beta          status ('none' | 'pending' | 'admitted'),
//                                    unlocked, completed, initialPicks, dailyRate,
//                                    availableSlots, nextUnlockAt, queuePosition,
//                                    totalApps, plus legacy `betas`.
// - POST /v1/marketing/beta/apply    join the controlled admission waitlist.
// - POST /v1/marketing/beta/unlock   { appIds } spend initial picks or daily slot.
// - POST /v1/marketing/beta/complete { appId, completed } mark an unlocked app tried.
// - POST /v1/marketing/beta/request  legacy per-app request fallback.
//
// Older cloud backends that omit progressive fields degrade cleanly to existing
// flags / asked / public-optin behavior with zero crashes.
//
// Signed out, still loading, or on any error nothing is open: a flags outage
// cannot leak an unfinished app.

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowUpRight, Check, Clock, Compass, FlaskConical, Globe, Lock, Search, Sparkles, Unlock } from 'lucide-react'
import { useI18n } from '@hanzo/i18n/react'
import { useIam } from '@hanzo/iam/react'
import { Button, Dialog, DialogContent, DialogTitle, Input, Progress, Text, XStack, YStack } from '@hanzo/ui'
import { api } from './lib/api'
import { CatalogAppIcon } from './CatalogAppIcon'
import { CoScientistDialog } from './CoScientist'
import { PublishWithHanzoDialog } from './PublishWithHanzo'
import {
  BETAS,
  CATALOG,
  CATALOG_SUITE_HEADING,
  CATALOG_SUITES,
  GROUPS,
  HEADING,
  catalogApp,
  catalogLaunchUrl,
  opens,
  type Beta,
  type CatalogApp,
  type CatalogSuite,
} from './lib/betas'
import { hosted } from './lib/host'
import { useHydrated } from './lib/hydrated'
import { CHANGED, optin } from './lib/optin'
import { payUrl } from './lib/pay'
import { bearer, org as currentOrg, scope, superAdmin } from './lib/session'
import { track } from './lib/tags'

export type BetaStatus = 'none' | 'pending' | 'admitted'

/** Payload shape returned by GET /v1/marketing/beta and its POST mutations. */
export interface BetaProgram {
  status?: BetaStatus
  unlocked?: string[]
  completed?: string[]
  initialPicks?: number
  dailyRate?: number
  availableSlots?: number
  nextUnlockAt?: string | null
  queuePosition?: number | null
  totalApps?: number
  founders?: boolean
  /** Legacy field: per-app requests from POST /v1/marketing/beta/request. */
  betas?: string[]
}

/** What the cloud said for one token: flags, progressive unlock state, and opt-ins. */
interface Said {
  flags: Record<string, boolean>
  asked: string[]
  /** The public betas' ids, and the reader's opt-in as the cloud holds it. */
  public: string[]
  blocked: boolean
  /** Whether the backend returned progressive-unlock fields. */
  progressive: boolean
  status: BetaStatus
  unlocked: string[]
  completed: string[]
  initialPicks: number
  dailyRate: number
  availableSlots: number
  nextUnlockAt: string | null
  queuePosition: number | null
  totalApps: number
  founders: boolean
}

const DEFAULT_INITIAL_PICKS = 3
const DEFAULT_DAILY_RATE = 1

const NONE: Said = {
  flags: {},
  asked: [],
  public: [],
  blocked: false,
  progressive: false,
  status: 'none',
  unlocked: [],
  completed: [],
  initialPicks: DEFAULT_INITIAL_PICKS,
  dailyRate: DEFAULT_DAILY_RATE,
  availableSlots: 0,
  nextUnlockAt: null,
  queuePosition: null,
  totalApps: CATALOG.length,
  founders: false,
}

/** One read per token, shared by every caller on the page. */
let held: { token: string; said: Said; at: number } | null = null
let reading: Promise<void> | null = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((f) => f())

/** Reset the shared in-memory cache (for tests and sign-out). */
export function resetBetasCache(): void {
  held = null
  reading = null
  tell()
}

/** A switch read this long ago is read again on the next mount. */
const FRESH = 30_000

const dedupe = (ids: readonly string[] | undefined): string[] => [...new Set((ids ?? []).filter((s): s is string => typeof s === 'string' && s.length > 0))]

function parseStatus(raw: unknown, asked: readonly string[], unlocked: readonly string[]): BetaStatus {
  if (raw === 'none' || raw === 'pending' || raw === 'admitted') return raw
  if (unlocked.length > 0) return 'admitted'
  if (asked.length > 0) return 'pending'
  return 'none'
}

function mergeProgram(prev: Said, b: BetaProgram | null): Said {
  if (!b) return prev
  const hasProgressive =
    b.status !== undefined ||
    b.unlocked !== undefined ||
    b.completed !== undefined ||
    b.availableSlots !== undefined ||
    b.initialPicks !== undefined ||
    b.dailyRate !== undefined ||
    b.nextUnlockAt !== undefined ||
    b.queuePosition !== undefined ||
    b.founders !== undefined
  const asked = b.betas !== undefined ? dedupe(b.betas) : prev.asked
  const unlocked = b.unlocked !== undefined ? dedupe(b.unlocked) : prev.unlocked
  const completed = b.completed !== undefined ? dedupe(b.completed) : prev.completed
  const status = b.status !== undefined ? b.status : prev.progressive || hasProgressive ? parseStatus(b.status, asked, unlocked) : parseStatus(undefined, asked, unlocked)
  return {
    ...prev,
    asked,
    progressive: prev.progressive || hasProgressive,
    status,
    unlocked,
    completed,
    initialPicks: typeof b.initialPicks === 'number' && b.initialPicks > 0 ? b.initialPicks : prev.initialPicks,
    dailyRate: typeof b.dailyRate === 'number' && b.dailyRate > 0 ? b.dailyRate : prev.dailyRate,
    availableSlots: typeof b.availableSlots === 'number' && b.availableSlots >= 0 ? b.availableSlots : prev.availableSlots,
    nextUnlockAt: b.nextUnlockAt !== undefined ? b.nextUnlockAt : prev.nextUnlockAt,
    queuePosition: b.queuePosition !== undefined ? b.queuePosition : prev.queuePosition,
    totalApps: typeof b.totalApps === 'number' && b.totalApps > 0 ? b.totalApps : prev.totalApps,
    founders: typeof b.founders === 'boolean' ? b.founders : prev.founders,
  }
}

async function get<T>(path: string): Promise<T | null> {
  const r = await fetch(`${api()}${path}`, { headers: scope() })
  return r.ok ? ((await r.json()) as T) : null
}

function read(token: string): Promise<void> {
  if (reading) return reading
  reading = Promise.all([
    get<{ flags?: Record<string, boolean> }>('/v1/flag/platform').catch(() => null),
    get<BetaProgram>('/v1/marketing/beta').catch(() => null),
    optin().catch(() => null),
  ])
    .then(([f, b, o]) => {
      const base: Said = {
        ...NONE,
        flags: f?.flags ?? {},
        public: o?.public ?? [],
        blocked: o?.blocked ?? false,
      }
      held = { token, said: mergeProgram(base, b), at: Date.now() }
    })
    .finally(() => {
      reading = null
      tell()
    })
  return reading
}

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

/**
 * Format remaining time until `nextUnlockAt` (ISO string) as a concise human
 * countdown (e.g. `"13h 42m"`, `"45m"`, `"< 1m"`). Returns `null` when absent
 * or already elapsed.
 */
export function formatCountdown(nextUnlockAt: string | null | undefined, nowMs = Date.now()): string | null {
  if (!nextUnlockAt) return null
  const target = Date.parse(nextUnlockAt)
  if (!Number.isFinite(target)) return null
  const diffMs = target - nowMs
  if (diffMs <= 0) return null
  const totalMinutes = Math.floor(diffMs / 60_000)
  if (totalMinutes < 1) return '< 1m'
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours <= 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

/** The apps in beta as this reader stands: switches, requests, and progressive unlock state. */
export function useBetas(): {
  /** The one predicate: whether this reader may open the app `id`. */
  open: (id: string) => boolean
  /** Whether they asked for it. */
  asked: (id: string) => boolean
  /** Whether it is a public beta, one an admin promoted (lib/optin). */
  promoted: (id: string) => boolean
  /** Their organization turned experimental features off. */
  blocked: boolean
  /** Ask for these apps (legacy per-app request). */
  request: (ids: string[]) => Promise<void>
  /** The cloud has answered for this reader. */
  ready: boolean
  /** Whether the backend returned progressive-unlock fields. */
  progressive: boolean
  /** Progressive beta program status. */
  status: BetaStatus
  /** Beta app IDs unlocked via the progressive unlock program. */
  unlocked: readonly string[]
  /** Beta app IDs marked tried/completed by this user. */
  completed: readonly string[]
  /** Number of initial beta picks required on admission (default 3). */
  initialPicks: number
  /** Daily beta unlocks granted per day after initial picks (default 1). */
  dailyRate: number
  /** Unlock slots currently available to spend right now. */
  availableSlots: number
  /** ISO timestamp when the next daily unlock slot opens. */
  nextUnlockAt: string | null
  /** Waitlist queue position when status === 'pending'. */
  queuePosition: number | null
  /** Total apps in the catalog. */
  totalApps: number
  /** Whether the user holds Founders Edition. */
  founders: boolean
  /** Join the controlled admission waitlist (POST /v1/marketing/beta/apply). */
  apply: () => Promise<void>
  /** Spend available unlock slots on `appIds` (POST /v1/marketing/beta/unlock). */
  unlock: (appIds: string[]) => Promise<void>
  /** Toggle whether an unlocked beta app is marked tried (POST /v1/marketing/beta/complete). */
  complete: (appId: string, done?: boolean) => Promise<void>
  /** Re-fetch current switches and progressive beta status from cloud. */
  refresh: () => Promise<void>
} {
  const { t } = useI18n()
  const { accessToken } = useIam()
  const hydrated = useHydrated()
  const [adminRev, setAdminRev] = useState(0)
  const local = hydrated && here()
  const sudo = hydrated && superAdmin()
  const token = accessToken ? bearer() ?? '' : ''
  const now = useSyncExternalStore(subscribe, () => held, () => null)
  useEffect(() => {
    if (token && (!held || held.token !== token || Date.now() - held.at > FRESH)) void read(token)
  }, [token])
  // A change of the opt-in or admin beta override changes what opens: read it all again.
  useEffect(() => {
    const again = () => {
      setAdminRev((n) => n + 1)
      if (token) void read(token)
    }
    window.addEventListener(CHANGED, again)
    window.addEventListener('storage', again)
    return () => {
      window.removeEventListener(CHANGED, again)
      window.removeEventListener('storage', again)
    }
  }, [token])
  const said = token && now?.token === token ? now.said : NONE
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const open = useCallback((id: string) => said.unlocked.includes(id) || opens(id, said.flags, sudo, local), [said, sudo, local, adminRev])
  const asked = useCallback((id: string) => said.asked.includes(id), [said])
  const promoted = useCallback((id: string) => said.public.includes(id), [said])

  const updateHeld = useCallback(
    (patch: (prev: Said) => Said) => {
      const base = held && held.token === token ? held.said : said
      held = { token, said: patch(base), at: Date.now() }
      tell()
    },
    [token, said],
  )

  const request = useCallback(
    async (ids: string[]) => {
      const r = await fetch(`${api()}/v1/marketing/beta/request`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...scope() },
        body: JSON.stringify({ betas: ids }),
      })
      if (!r.ok) throw new Error(r.status === 401 ? t('Sign in to ask for access.') : t('The request was not taken ({status}).', { status: r.status }))
      const record = (await r.json()) as BetaProgram
      updateHeld((prev) => mergeProgram({ ...prev, asked: record.betas ?? dedupe([...prev.asked, ...ids]) }, record))
    },
    [updateHeld, t],
  )

  const apply = useCallback(async () => {
    const r = await fetch(`${api()}/v1/marketing/beta/apply`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...scope() },
      body: JSON.stringify({}),
    })
    if (r.status === 404) {
      // Older backend without /apply: degrade cleanly to legacy waitlist state.
      updateHeld((prev) => ({ ...prev, status: 'pending' }))
      return
    }
    if (!r.ok) {
      throw new Error(r.status === 401 ? t('Sign in to apply for Beta.') : t('Could not submit your application ({status}).', { status: r.status }))
    }
    const record = (await r.json().catch(() => ({}))) as BetaProgram
    updateHeld((prev) => mergeProgram({ ...prev, progressive: true, status: record.status ?? 'pending' }, record))
  }, [updateHeld, t])

  const unlock = useCallback(
    async (appIds: string[]) => {
      const clean = dedupe(appIds)
      if (clean.length === 0) return
      const r = await fetch(`${api()}/v1/marketing/beta/unlock`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...scope() },
        body: JSON.stringify({ appIds: clean }),
      })
      if (!r.ok) {
        throw new Error(r.status === 401 ? t('Sign in to unlock beta apps.') : t('Could not unlock selected apps ({status}).', { status: r.status }))
      }
      const record = (await r.json().catch(() => ({}))) as BetaProgram
      updateHeld((prev) => {
        const nextUnlocked = record.unlocked ? dedupe(record.unlocked) : dedupe([...prev.unlocked, ...clean])
        const nextSlots =
          typeof record.availableSlots === 'number'
            ? record.availableSlots
            : Math.max(0, prev.availableSlots - clean.length)
        return mergeProgram(
          {
            ...prev,
            progressive: true,
            status: record.status ?? 'admitted',
            unlocked: nextUnlocked,
            availableSlots: nextSlots,
          },
          record,
        )
      })
      track('workflow.completed', { workflow: 'beta_unlock', appIds: clean, count: clean.length })
    },
    [updateHeld, t],
  )

  const complete = useCallback(
    async (appId: string, done = true) => {
      const r = await fetch(`${api()}/v1/marketing/beta/complete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...scope() },
        body: JSON.stringify({ appId, completed: done }),
      })
      if (!r.ok) {
        throw new Error(r.status === 401 ? t('Sign in to track progress.') : t('Could not update progress ({status}).', { status: r.status }))
      }
      const record = (await r.json().catch(() => ({}))) as BetaProgram
      updateHeld((prev) => {
        const fallbackCompleted = done
          ? dedupe([...prev.completed, appId])
          : prev.completed.filter((id) => id !== appId)
        return mergeProgram(
          {
            ...prev,
            completed: record.completed ? dedupe(record.completed) : fallbackCompleted,
          },
          record,
        )
      })
      track('workflow.completed', { workflow: 'beta_app_tried', appId, completed: done })
    },
    [updateHeld, t],
  )

  const refresh = useCallback(async () => {
    if (token) await read(token)
  }, [token])

  return {
    open,
    asked,
    promoted,
    blocked: said.blocked,
    request,
    ready: Boolean(token) && now?.token === token,
    progressive: said.progressive,
    status: said.status,
    unlocked: said.unlocked,
    completed: said.completed,
    initialPicks: said.initialPicks,
    dailyRate: said.dailyRate,
    availableSlots: said.availableSlots,
    nextUnlockAt: said.nextUnlockAt,
    queuePosition: said.queuePosition,
    totalApps: said.totalApps,
    founders: said.founders,
    apply,
    unlock,
    complete,
    refresh,
  }
}

/**
 * Whether this page is served from a developer's own machine, where every app
 * opens: an app nobody can open is an app nobody can work on. The ORIGIN, which
 * no deployment can acquire by configuration.
 */
function here(): boolean {
  if (typeof window === 'undefined') return false
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local') || /^10\./.test(host) || /^192\.168\./.test(host)
}

/** One app's action: Open where it may (in the app, for one that draws inside it), Requested once asked, else Request access. */
export function Ask({ beta, go }: { beta: Beta; go?: (href: string) => void }) {
  const { t } = useI18n()
  const { open, asked, promoted, blocked, request } = useBetas()
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState<string | null>(null)
  if (open(beta.id)) {
    const to = beta.embed !== undefined ? hosted(beta.id) : beta.href
    return to && go ? (
      <Button
        size="sm"
        variant="secondary"
        rounded="$3"
        minH={36}
        borderColor="var(--border-strong)"
        focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
        $max-sm={{ minH: 44 }}
        onPress={() => go(to)}
        data-slot="beta-open"
      >
        {t('Open')}
      </Button>
    ) : (
      <XStack items="center" gap="$1.5" px="$2.5" py="$1" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge" data-slot="beta-on">
        <YStack width={7} height={7} rounded={999} bg="var(--state-online)" aria-hidden />
        <Text fontSize="$1" fontWeight="500" color="$ink">
          {t('You’re in')}
        </Text>
      </XStack>
    )
  }
  if (promoted(beta.id)) {
    return (
      <Text fontSize="$1" color="$soft" data-slot="beta-optin">
        {t(blocked ? 'Turned off by your organization' : 'Turn on experimental features in Settings')}
      </Text>
    )
  }
  if (asked(beta.id)) {
    return (
      <XStack items="center" gap="$1.5" px="$2.5" py="$1" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge" data-slot="beta-requested">
        <YStack width={6} height={6} rounded={999} bg="$soft" aria-hidden />
        <Text fontSize="$1" fontWeight="500" color="$aside">
          {t('Requested')}
        </Text>
      </XStack>
    )
  }
  return (
    <YStack items="flex-start" gap="$1">
      <Button
        size="sm"
        rounded="$3"
        minH={36}
        variant="outline"
        borderColor="var(--border-strong)"
        focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
        $max-sm={{ minH: 44 }}
        disabled={busy}
        data-slot="beta-request"
        onPress={() => {
          setBusy(true)
          setWrong(null)
          request([beta.id])
            .catch((e: unknown) => setWrong(e instanceof Error ? e.message : String(e)))
            .finally(() => setBusy(false))
        }}
      >
        {t(busy ? 'Requesting…' : 'Request access')}
      </Button>
      {wrong ? (
        <Text role="alert" fontSize="$1" color="var(--state-error)">
          {wrong}
        </Text>
      ) : null}
    </YStack>
  )
}

/** Every app in beta, by group, each rendered as a responsive 2-column desktop / 1-column mobile card with status indicator. */
export function BetasList({ go }: { go?: (href: string) => void }) {
  const { t } = useI18n()
  const { open, asked, promoted } = useBetas()
  return (
    <YStack gap="$6" minW={0} data-slot="betas">
      {GROUPS.map((group) => (
        <YStack key={group} gap="$3" minW={0}>
          <Text render="h2" m={0} fontSize="$4" fontWeight="600" color="$ink">
            {t(HEADING[group])}
          </Text>
          <XStack
            display="grid"
            gridTemplateColumns="repeat(2, minmax(0, 1fr))"
            $max-sm={{ gridTemplateColumns: 'minmax(0, 1fr)' }}
            gap="$3"
            minW={0}
          >
            {BETAS.filter((b) => b.group === group).map((b) => {
              const isOpen = open(b.id)
              const isPublic = promoted(b.id)
              const isAsked = asked(b.id)
              return (
                <YStack
                  key={b.id}
                  data-beta={b.id}
                  p="$4"
                  rounded="$5"
                  bg="$panel"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$4"
                  justify="space-between"
                  minW={0}
                  transition="quickest"
                  hoverStyle={{ bg: '$hover', borderColor: 'var(--border-strong)' }}
                >
                  <YStack gap="$1.5" minW={0}>
                    <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                      <XStack items="center" gap="$2.5" minW={0} flex={1}>
                        <CatalogAppIcon id={b.id} size={28} framed decorative />
                        <YStack
                          width={7}
                          height={7}
                          rounded={999}
                          shrink={0}
                          bg={isOpen ? 'var(--state-online)' : isAsked ? '$aside' : '$edge'}
                          aria-hidden
                        />
                        <Text fontSize="$3" fontWeight="600" color="$ink" numberOfLines={1}>
                          {b.name}
                        </Text>
                      </XStack>
                      {isPublic ? (
                        <XStack px="$2" py="$0.5" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge" data-slot="beta-public">
                          <Text fontSize="$1" fontWeight="500" color="$aside">
                            {t('Public beta')}
                          </Text>
                        </XStack>
                      ) : null}
                    </XStack>
                    <Text fontSize="$2" color="$soft" lineHeight="$3">
                      {t(b.line)}
                    </Text>
                  </YStack>
                  <XStack items="center" justify="flex-end" flexWrap="wrap" gap="$2">
                    <Ask beta={b} go={go} />
                  </XStack>
                </YStack>
              )
            })}
          </XStack>
        </YStack>
      ))}
    </YStack>
  )
}

/** The Betas list in a dialog, from the rail's More. */
export function BetasDialog({ open, onOpenChange, go }: { open: boolean; onOpenChange: (open: boolean) => void; go?: (href: string) => void }) {
  const { t } = useI18n()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent maxW={680} width="calc(100vw - 24px)" rounded="$6" gap="$4">
        <YStack gap="$1.5">
          <DialogTitle>{t('Betas')}</DialogTitle>
          <Text fontSize="$2" color="$soft" lineHeight="$3" maxW={540}>
            {t('Apps we have not opened to everyone yet. Ask for the ones you want and we will let you in.')}
          </Text>
        </YStack>
        <YStack maxH="62vh" overflowY="auto" overflowX="hidden" paddingInlineEnd="$1">
          <BetasList go={go} />
        </YStack>
        <XStack items="center" justify="space-between" pt="$3" borderTopWidth={1} borderColor="$edge" flexWrap="wrap" gap="$3">
          <Text fontSize="$2" color="$soft">
            {t('Looking for community plugins and MCP tools?')}
          </Text>
          <Button
            size="sm"
            variant="outline"
            rounded="$3"
            minH={36}
            borderColor="var(--border-strong)"
            focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
            $max-sm={{ minH: 44 }}
            onPress={() => window.open('https://hanzo.market', '_blank', 'noopener,noreferrer')}
          >
            <XStack items="center" gap="$1.5">
              <Compass size={14} aria-hidden />
              <Text fontSize="$2" color="$ink">{t('Explore on hanzo.market')}</Text>
              <ArrowUpRight size={13} aria-hidden />
            </XStack>
          </Button>
        </XStack>
      </DialogContent>
    </Dialog>
  )
}

type StatusFilter = 'all' | 'live' | 'beta' | 'unlocked'

const BETA_BY_ID: ReadonlyMap<string, Beta> = new Map(BETAS.map((b) => [b.id, b]))

function readQueryApp(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const id = new URLSearchParams(window.location.search).get('app')
    return id ? id.trim().toLowerCase() : null
  } catch {
    return null
  }
}

function foundersCheckoutHref(): string {
  const returnUrl = typeof window !== 'undefined' ? window.location.href : undefined
  return payUrl('/cart', { plan: 'founders', org: currentOrg(), returnUrl })
}

interface CatalogCardProps {
  entry: CatalogApp
  unlockedNow: boolean
  isSelected: boolean
  isTried: boolean
  isPublic: boolean
  blocked: boolean
  status: BetaStatus
  canSelect: boolean
  canDailyUnlock: boolean
  pickCapReached: boolean
  isUnlocking: boolean
  isCompleting: boolean
  t: (key: string, params?: Record<string, string | number>) => string
  onToggleSelect: (id: string) => void
  onLaunch: (entry: CatalogApp) => void
  onUnlockOne: (id: string) => void
  onToggleComplete: (id: string) => void
  onContribute: (entry: CatalogApp) => void
  onPublish: (entry: CatalogApp) => void
}

/** Memoized card so selecting or unlocking one app never re-renders the other 98 cards. */
const CatalogCard = memo(function CatalogCard({
  entry,
  unlockedNow,
  isSelected,
  isTried,
  isPublic,
  blocked,
  status,
  canSelect,
  canDailyUnlock,
  pickCapReached,
  isUnlocking,
  isCompleting,
  t,
  onToggleSelect,
  onLaunch,
  onUnlockOne,
  onToggleComplete,
  onContribute,
  onPublish,
}: CatalogCardProps) {
  const isLive = entry.status === 'live'
  return (
    <YStack
      data-catalog-app={entry.id}
      data-app-status={entry.status}
      data-app-unlocked={unlockedNow ? 'true' : 'false'}
      data-app-selected={isSelected ? 'true' : 'false'}
      p="$4"
      rounded="$5"
      bg={isSelected ? '$raised' : '$panel'}
      borderWidth={1}
      borderColor={isSelected ? 'var(--foreground)' : '$edge'}
      gap="$3"
      justify="space-between"
      minW={0}
      cursor={canSelect && !pickCapReached ? 'pointer' : 'default'}
      transition="quickest"
      hoverStyle={{ bg: '$hover', borderColor: 'var(--border-strong)' }}
      onPress={canSelect ? () => onToggleSelect(entry.id) : undefined}
    >
      <YStack gap="$1.5" minW={0}>
        <XStack items="center" justify="space-between" gap="$2">
          <XStack items="center" gap="$2.5" minW={0} flex={1}>
            <CatalogAppIcon id={entry.id} size={32} framed decorative />
            <YStack minW={0} flex={1} gap={1}>
              <Text fontSize="$3" fontWeight="600" color="$ink" numberOfLines={1}>
                {entry.name}
              </Text>
              <XStack items="center" gap="$1.5">
                <YStack
                  width={6}
                  height={6}
                  rounded={999}
                  shrink={0}
                  bg={isLive || unlockedNow ? 'var(--state-online)' : isSelected ? 'var(--foreground)' : '$edge'}
                  aria-hidden
                />
                <Text fontFamily="$mono" fontSize="$1" color="$aside" shrink={0}>
                  #{entry.number}
                </Text>
              </XStack>
            </YStack>
          </XStack>
          {isSelected ? (
            <XStack
              items="center"
              gap="$1"
              px="$2"
              py="$0.5"
              rounded={999}
              bg="$panel"
              borderWidth={1}
              borderColor="var(--foreground)"
              data-slot="beta-card-selected"
            >
              <Check size={11} color="var(--foreground)" aria-hidden />
              <Text fontSize="$1" fontWeight="500" color="$ink">
                {t('Selected')}
              </Text>
            </XStack>
          ) : isLive ? (
            <XStack px="$2" py="$0.5" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge" data-slot="beta-badge-live">
              <Text fontSize="$1" fontWeight="500" color="$ink">
                {t('Live')}
              </Text>
            </XStack>
          ) : unlockedNow ? (
            <XStack px="$2" py="$0.5" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge" data-slot="beta-badge-unlocked">
              <Text fontSize="$1" fontWeight="500" color="$ink">
                {t('Unlocked')}
              </Text>
            </XStack>
          ) : isPublic ? (
            <XStack px="$2" py="$0.5" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge" data-slot="beta-badge-public">
              <Text fontSize="$1" fontWeight="500" color="$aside">
                {t('Public beta')}
              </Text>
            </XStack>
          ) : (
            <XStack px="$2" py="$0.5" rounded={999} bg="$sunken" borderWidth={1} borderColor="$edge" data-slot="beta-badge-beta">
              <Text fontSize="$1" fontWeight="500" color="$soft">
                {t('Beta')}
              </Text>
            </XStack>
          )}
        </XStack>

        <Text fontSize="$2" color="$soft" lineHeight="$3">
          {t(entry.summary)}
        </Text>
      </YStack>

      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <XStack items="center" gap="$1.5">
          <Text fontFamily="$mono" fontSize="$1" color="$aside">
            {entry.hip}
          </Text>
          <Text fontSize="$1" color="$aside">
            · {t(CATALOG_SUITE_HEADING[entry.suite])}
          </Text>
        </XStack>

        <XStack items="center" gap="$1.5" flexWrap="wrap">
          <Button
            size="xs"
            variant="ghost"
            rounded="$3"
            onPress={(e?: { stopPropagation?: () => void }) => {
              e?.stopPropagation?.()
              onContribute(entry)
            }}
            data-slot="beta-card-contribute"
          >
            {t('Contribute')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            rounded="$3"
            onPress={(e?: { stopPropagation?: () => void }) => {
              e?.stopPropagation?.()
              onPublish(entry)
            }}
            data-slot="beta-card-publish"
          >
            {t('Publish')}
          </Button>
          {unlockedNow ? (
            <>
              {!isLive && status === 'admitted' ? (
                <Button
                  size="xs"
                  variant={isTried ? 'secondary' : 'ghost'}
                  rounded="$3"
                  disabled={isCompleting}
                  onPress={() => onToggleComplete(entry.id)}
                  data-slot="beta-card-complete"
                >
                  <XStack items="center" gap="$1">
                    {isTried ? <Check size={12} aria-hidden /> : null}
                    <Text fontSize="$1" color={isTried ? '$ink' : '$soft'}>
                      {isTried ? t('Tried') : t('Mark tried')}
                    </Text>
                  </XStack>
                </Button>
              ) : null}
              <Button
                size="xs"
                variant="secondary"
                rounded="$3"
                borderColor="var(--border-strong)"
                onPress={() => onLaunch(entry)}
                data-slot="beta-card-open"
              >
                {t('Open')}
              </Button>
            </>
          ) : canSelect ? (
            <Button
              size="xs"
              variant={isSelected ? 'secondary' : 'outline'}
              rounded="$3"
              borderColor={isSelected ? 'var(--foreground)' : 'var(--border-strong)'}
              disabled={pickCapReached}
              onPress={(e?: { stopPropagation?: () => void }) => {
                e?.stopPropagation?.()
                onToggleSelect(entry.id)
              }}
              data-slot="beta-card-select"
            >
              {isSelected ? t('Selected') : t('Select')}
            </Button>
          ) : canDailyUnlock ? (
            <Button
              size="xs"
              variant="outline"
              rounded="$3"
              borderColor="var(--border-strong)"
              disabled={isUnlocking}
              onPress={() => onUnlockOne(entry.id)}
              data-slot="beta-card-unlock"
            >
              {isUnlocking ? t('Unlocking…') : t('Unlock')}
            </Button>
          ) : isPublic ? (
            <Text fontSize="$1" color="$soft">
              {t(blocked ? 'Org off' : 'Enable in Settings')}
            </Text>
          ) : (
            <XStack items="center" gap="$1" data-slot="beta-card-locked">
              <Lock size={12} color="var(--muted-foreground)" aria-hidden />
              <Text fontSize="$1" color="$aside">
                {status === 'pending' ? t('On waitlist') : t('Locked')}
              </Text>
            </XStack>
          )}
        </XStack>
      </XStack>
    </YStack>
  )
})

/**
 * The interactive `/beta` Progressive Unlock Game & App Catalog rendered
 * inside the app's main pane under `/beta` (and `/<betaId>`).
 */
export function BetasPane({ go, app: focusedProp }: { go?: (href: string) => void; app?: string }) {
  const { t } = useI18n()
  const {
    open,
    promoted,
    blocked,
    status,
    unlocked,
    completed,
    initialPicks,
    dailyRate,
    availableSlots,
    nextUnlockAt,
    queuePosition,
    totalApps,
    founders,
    ready,
    apply,
    unlock,
    complete,
  } = useBetas()

  const [selectedSuite, setSelectedSuite] = useState<'all' | CatalogSuite>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [query, setQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [busyApply, setBusyApply] = useState(false)
  const [busyUnlock, setBusyUnlock] = useState(false)
  const [unlockingId, setUnlockingId] = useState<string | null>(null)
  const [completingId, setCompletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [dismissedFocus, setDismissedFocus] = useState(false)
  const [coScientistApp, setCoScientistApp] = useState<CatalogApp | null>(null)
  const [publishApp, setPublishApp] = useState<CatalogApp | null>(null)
  const viewedRef = useRef(false)

  // Live countdown ticker for next daily unlock slot.
  useEffect(() => {
    if (!nextUnlockAt || availableSlots > 0) return
    setNowMs(Date.now())
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [nextUnlockAt, availableSlots])

  // Emit canonical catalog.view event once per visit when ready (or immediately if signed out).
  useEffect(() => {
    if (viewedRef.current) return
    if (!ready && typeof window !== 'undefined') {
      // Wait for ready when signed in, or fire once if ready flips.
      return
    }
    viewedRef.current = true
    track('catalog.view', { totalApps, status, unlockedCount: unlocked.length })
  }, [ready, totalApps, status, unlocked.length])

  // Reset focus dismissal when prop changes.
  useEffect(() => {
    setDismissedFocus(false)
  }, [focusedProp])

  const focusedId = dismissedFocus ? null : (focusedProp ?? readQueryApp())
  const focusedApp = focusedId ? catalogApp(focusedId) ?? null : null

  const unlockedSet = useMemo(() => new Set(unlocked), [unlocked])
  const completedSet = useMemo(() => new Set(completed), [completed])

  const isAppUnlocked = useCallback(
    (entry: CatalogApp) => entry.status === 'live' || unlockedSet.has(entry.id) || open(entry.id),
    [unlockedSet, open],
  )

  const isOnboarding = status === 'admitted' && unlocked.length < initialPicks
  const isDailyProgression = status === 'admitted' && unlocked.length >= initialPicks
  const remainingInitial = Math.max(0, initialPicks - unlocked.length)
  const pickLimit = isOnboarding ? (availableSlots > 0 ? Math.min(availableSlots, remainingInitial) : remainingInitial) : 0

  // Prune any already-unlocked ids from local onboarding selection.
  useEffect(() => {
    setSelectedIds((prev) => {
      const next = prev.filter((id) => !unlockedSet.has(id)).slice(0, pickLimit || prev.length)
      return next.length === prev.length ? prev : next
    })
  }, [unlockedSet, pickLimit])

  const liveCount = useMemo(() => CATALOG.filter((a) => a.status === 'live').length, [])
  const betaCount = CATALOG.length - liveCount
  const totalUnlockedCount = useMemo(
    () => CATALOG.filter((a) => isAppUnlocked(a)).length,
    [isAppUnlocked],
  )
  const suitesStarted = useMemo(
    () => CATALOG_SUITES.filter((s) => CATALOG.some((a) => a.suite === s && isAppUnlocked(a))).length,
    [isAppUnlocked],
  )
  const masteryPct = Math.min(100, Math.round((totalUnlockedCount / Math.max(1, totalApps)) * 100))
  const countdown = formatCountdown(nextUnlockAt, nowMs)

  const launchApp = useCallback(
    (entry: CatalogApp) => {
      const legacy = BETA_BY_ID.get(entry.id)
      const target = catalogLaunchUrl(entry, {
        href: legacy?.href,
        embed: legacy?.embed !== undefined,
      })
      track('app.launched', {
        appId: entry.id,
        number: entry.number,
        suite: entry.suite,
        status: entry.status,
        route: target,
      })
      if (/^https?:\/\//.test(target)) {
        if (go) go(target)
        else window.open(target, '_blank', 'noopener,noreferrer')
        return
      }
      if (go) go(target)
      else if (typeof window !== 'undefined') window.location.assign(target)
    },
    [go],
  )

  const openEvolution = useCallback(
    (appId: string) => {
      const target = `/science/evolution/${encodeURIComponent(appId)}`
      if (go) go(target)
      else if (typeof window !== 'undefined') window.location.assign(target)
    },
    [go],
  )

  const handleContribute = useCallback((entry: CatalogApp) => {
    setCoScientistApp(entry)
  }, [])

  const handlePublish = useCallback((entry: CatalogApp) => {
    setPublishApp(entry)
  }, [])

  const openFounders = useCallback(() => {
    const href = foundersCheckoutHref()
    track('app.launched', { appId: 'founders', route: href })
    if (typeof window !== 'undefined') window.location.assign(href)
  }, [])

  const toggleSelect = useCallback(
    (id: string) => {
      if (!isOnboarding) return
      setError(null)
      setSelectedIds((prev) => {
        if (prev.includes(id)) return prev.filter((x) => x !== id)
        if (prev.length >= pickLimit) return prev
        return [...prev, id]
      })
    },
    [isOnboarding, pickLimit],
  )

  const handleApply = useCallback(async () => {
    setBusyApply(true)
    setError(null)
    try {
      await apply()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusyApply(false)
    }
  }, [apply])

  const handleUnlockSelected = useCallback(async () => {
    if (selectedIds.length === 0) return
    setBusyUnlock(true)
    setError(null)
    try {
      await unlock(selectedIds)
      setSelectedIds([])
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusyUnlock(false)
    }
  }, [selectedIds, unlock])

  const handleUnlockOne = useCallback(
    async (id: string) => {
      setUnlockingId(id)
      setError(null)
      try {
        await unlock([id])
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setUnlockingId(null)
      }
    },
    [unlock],
  )

  const handleToggleComplete = useCallback(
    async (id: string) => {
      setCompletingId(id)
      setError(null)
      try {
        await complete(id, !completedSet.has(id))
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setCompletingId(null)
      }
    },
    [complete, completedSet],
  )

  const filteredApps = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return CATALOG.filter((entry) => {
      if (selectedSuite !== 'all' && entry.suite !== selectedSuite) return false
      if (statusFilter === 'live' && entry.status !== 'live') return false
      if (statusFilter === 'beta' && entry.status !== 'beta') return false
      if (statusFilter === 'unlocked' && !isAppUnlocked(entry)) return false
      if (!needle) return true
      return (
        entry.name.toLowerCase().includes(needle) ||
        entry.id.toLowerCase().includes(needle) ||
        entry.suite.toLowerCase().includes(needle) ||
        entry.hip.toLowerCase().includes(needle) ||
        entry.summary.toLowerCase().includes(needle) ||
        `#${entry.number}` === needle
      )
    })
  }, [selectedSuite, statusFilter, query, isAppUnlocked])

  const suiteCounts = useMemo(() => {
    const map = new Map<CatalogSuite, number>()
    for (const s of CATALOG_SUITES) map.set(s, 0)
    for (const entry of CATALOG) map.set(entry.suite, (map.get(entry.suite) ?? 0) + 1)
    return map
  }, [])

  return (
    <YStack
      flex={1}
      minH={0}
      minW={0}
      maxW={1080}
      mx="auto"
      width="100%"
      px="$4"
      pt="$6"
      pb="$9"
      $max-sm={{ px: '$3', pt: '$4', pb: '$7' }}
      gap="$6"
      data-slot="betas-pane"
      data-beta-status={status}
    >
      {/* Focused app spotlight when routed to /<betaId> or /beta?app=<id> */}
      {focusedApp ? (
        <YStack
          p="$5"
          rounded="$5"
          bg="$raised"
          borderWidth={1}
          borderColor="var(--border-strong)"
          gap="$3"
          data-slot="beta-spotlight"
          data-spotlight-app={focusedApp.id}
        >
          <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
            <XStack items="center" gap="$2.5" flexWrap="wrap">
              <CatalogAppIcon id={focusedApp.id} size={40} framed decorative />
              <Text fontFamily="$mono" fontSize="$1" color="$aside">
                #{focusedApp.number}
              </Text>
              <Text fontSize="$5" fontWeight="600" color="$ink">
                {focusedApp.name}
              </Text>
              <XStack px="$2" py="$0.5" rounded={999} bg="$panel" borderWidth={1} borderColor="$edge">
                <Text fontSize="$1" fontWeight="500" color="$soft">
                  {focusedApp.status === 'live' ? t('Live') : isAppUnlocked(focusedApp) ? t('Unlocked') : t('Beta')}
                </Text>
              </XStack>
              <Text fontFamily="$mono" fontSize="$1" color="$aside">
                {focusedApp.hip}
              </Text>
            </XStack>
            <Button
              size="sm"
              variant="ghost"
              rounded="$3"
              onPress={() => {
                setDismissedFocus(true)
                if (go) go('/beta')
              }}
              data-slot="beta-spotlight-close"
            >
              {t('All {n} apps', { n: CATALOG.length })}
            </Button>
          </XStack>
          <Text fontSize="$3" color="$soft" lineHeight="$4" maxW={680}>
            {t(focusedApp.summary)}
          </Text>
          <XStack items="center" gap="$2.5" flexWrap="wrap">
            {isAppUnlocked(focusedApp) ? (
              <>
                {focusedApp.status === 'live' || BETA_BY_ID.get(focusedApp.id)?.href || BETA_BY_ID.get(focusedApp.id)?.embed ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    rounded="$3"
                    borderColor="var(--border-strong)"
                    onPress={() => launchApp(focusedApp)}
                    data-slot="beta-spotlight-open"
                  >
                    {t('Open')}
                  </Button>
                ) : (
                  <XStack items="center" gap="$1.5" px="$2.5" py="$1" rounded={999} bg="$panel" borderWidth={1} borderColor="$edge">
                    <YStack width={7} height={7} rounded={999} bg="var(--state-online)" aria-hidden />
                    <Text fontSize="$1" fontWeight="500" color="$ink">
                      {t('Unlocked in your Beta workspace')}
                    </Text>
                  </XStack>
                )}
                {focusedApp.status === 'beta' ? (
                  <Button
                    size="sm"
                    variant="outline"
                    rounded="$3"
                    borderColor="var(--border-strong)"
                    disabled={completingId === focusedApp.id}
                    onPress={() => void handleToggleComplete(focusedApp.id)}
                    data-slot="beta-spotlight-complete"
                  >
                    {completedSet.has(focusedApp.id) ? t('Tried') : t('Mark tried')}
                  </Button>
                ) : null}
              </>
            ) : isDailyProgression && availableSlots > 0 ? (
              <Button
                size="sm"
                variant="primary"
                rounded="$3"
                disabled={unlockingId === focusedApp.id}
                onPress={() => void handleUnlockOne(focusedApp.id)}
                data-slot="beta-spotlight-unlock"
              >
                {unlockingId === focusedApp.id ? t('Unlocking…') : t('Unlock now')}
              </Button>
            ) : isOnboarding ? (
              <Button
                size="sm"
                variant={selectedIds.includes(focusedApp.id) ? 'secondary' : 'outline'}
                rounded="$3"
                borderColor="var(--border-strong)"
                onPress={() => toggleSelect(focusedApp.id)}
                data-slot="beta-spotlight-select"
              >
                {selectedIds.includes(focusedApp.id) ? t('Selected') : t('Select for initial unlock')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              rounded="$3"
              borderColor="var(--border-strong)"
              onPress={() => handleContribute(focusedApp)}
              data-slot="beta-spotlight-contribute"
            >
              <XStack items="center" gap="$1.5">
                <FlaskConical size={13} aria-hidden />
                <Text fontSize="$2" color="$ink">{t('Co-scientist')}</Text>
              </XStack>
            </Button>
            <Button
              size="sm"
              variant="outline"
              rounded="$3"
              borderColor="var(--border-strong)"
              onPress={() => handlePublish(focusedApp)}
              data-slot="beta-spotlight-publish"
            >
              <XStack items="center" gap="$1.5">
                <Globe size={13} aria-hidden />
                <Text fontSize="$2" color="$ink">{t('Publish')}</Text>
              </XStack>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              rounded="$3"
              onPress={() => openEvolution(focusedApp.id)}
              data-slot="beta-spotlight-evolution"
            >
              <Text fontSize="$2" color="$soft">{t('Evolution lineage')}</Text>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              rounded="$3"
              onPress={() => window.open(focusedApp.siteUrl, '_blank', 'noopener,noreferrer')}
            >
              <XStack items="center" gap="$1">
                <Text fontSize="$2" color="$soft">hanzo.ai/{focusedApp.id}</Text>
                <ArrowUpRight size={13} aria-hidden />
              </XStack>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              rounded="$3"
              onPress={() => window.open(focusedApp.issueUrl, '_blank', 'noopener,noreferrer')}
            >
              <XStack items="center" gap="$1">
                <Text fontSize="$2" color="$soft">{t('Track #{num}', { num: 588 + focusedApp.number })}</Text>
                <ArrowUpRight size={13} aria-hidden />
              </XStack>
            </Button>
          </XStack>
        </YStack>
      ) : null}

      {/* Top Header */}
      <YStack gap="$2.5" maxW={720}>
        <XStack items="center" gap="$2" flexWrap="wrap" data-slot="beta-catalog-badges">
          <XStack px="$2.5" py="$0.5" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge">
            <Text fontFamily="$mono" fontSize="$1" fontWeight="500" color="$ink">
              {t('HIP-1418 · App Catalog ({n})', { n: CATALOG.length })}
            </Text>
          </XStack>
          <XStack px="$2.5" py="$0.5" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge" items="center" gap="$1.5">
            <YStack width={6} height={6} rounded={999} bg="var(--state-online)" aria-hidden />
            <Text fontFamily="$mono" fontSize="$1" fontWeight="500" color="$ink">
              {t('{count} Live', { count: liveCount })}
            </Text>
          </XStack>
          <XStack px="$2.5" py="$0.5" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge">
            <Text fontFamily="$mono" fontSize="$1" fontWeight="500" color="$soft">
              {t('{count} Beta', { count: betaCount })}
            </Text>
          </XStack>
        </XStack>
        <XStack items="center" gap="$2.5">
          <FlaskConical size={20} color="var(--foreground)" aria-hidden />
          <Text render="h1" m={0} fontSize="$7" lineHeight="$8" fontWeight="600" letterSpacing={-0.42} color="$ink">
            {t('Hanzo App Beta')}
          </Text>
        </XStack>
        <Text fontSize="$3" color="$soft" lineHeight="$4">
          {t('Pick your first {picks} beta apps when admitted, then unlock {rate} more every day as you explore all {total}.', {
            picks: initialPicks,
            rate: dailyRate,
            total: totalApps,
          })}
        </Text>
      </YStack>

      {/* Error alert */}
      {error ? (
        <XStack p="$3" rounded="$4" bg="$panel" borderWidth={1} borderColor="var(--state-error)" role="alert" data-slot="beta-error">
          <Text fontSize="$2" color="var(--state-error)">
            {error}
          </Text>
        </XStack>
      ) : null}

      {/* STATE 1: Not yet admitted (none / pending) */}
      {status !== 'admitted' ? (
        <YStack
          p="$5"
          rounded="$5"
          bg="$panel"
          borderWidth={1}
          borderColor="$edge"
          gap="$4"
          data-slot={status === 'pending' ? 'beta-pending' : 'beta-waitlist'}
        >
          {status === 'none' ? (
            <YStack gap="$3">
              <YStack gap="$1">
                <Text render="h2" m={0} fontSize="$4" fontWeight="600" color="$ink">
                  {t('Controlled daily cohort admission')}
                </Text>
                <Text fontSize="$2" color="$soft" lineHeight="$3" maxW={620}>
                  {t('Join the beta waitlist for free. We admit new cohorts every day so every app stays fast—pick 3 beta apps on day one, then unlock 1 new app every 24 hours.')}
                </Text>
              </YStack>
              <XStack items="center" gap="$3" flexWrap="wrap">
                <Button
                  size="sm"
                  variant="primary"
                  rounded="$3"
                  minH={38}
                  disabled={busyApply}
                  onPress={() => void handleApply()}
                  data-slot="beta-apply"
                >
                  {busyApply ? t('Applying…') : t('Apply for Beta')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  rounded="$3"
                  minH={38}
                  borderColor="var(--border-strong)"
                  onPress={openFounders}
                  data-slot="beta-founders"
                >
                  <XStack items="center" gap="$1.5">
                    <Sparkles size={14} aria-hidden />
                    <Text fontSize="$2" color="$ink">
                      {t('Skip waitlist with Founders Edition ($99 one-time)')}
                    </Text>
                  </XStack>
                </Button>
              </XStack>
              <Text fontSize="$1" color="$soft" lineHeight="$2" maxW={640} data-slot="beta-founders-note">
                {t('Founders Edition is $99 one-time for immediate catalog admission. Metered inference, hosted compute, hosted storage, third-party services, and additional seats are billed separately.')}
              </Text>
            </YStack>
          ) : (
            <YStack gap="$3">
              <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
                <XStack items="center" gap="$2">
                  <YStack width={8} height={8} rounded={999} bg="var(--state-online)" aria-hidden />
                  <Text render="h2" m={0} fontSize="$4" fontWeight="600" color="$ink">
                    {t('You’re on the Beta list')}
                  </Text>
                </XStack>
                {queuePosition !== null ? (
                  <XStack px="$2.5" py="$1" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge" data-slot="beta-queue-position">
                    <Text fontFamily="$mono" fontSize="$1" fontWeight="500" color="$ink">
                      {t('Queue #{pos}', { pos: queuePosition })}
                    </Text>
                  </XStack>
                ) : null}
              </XStack>
              <Text fontSize="$2" color="$soft" lineHeight="$3" maxW={640}>
                {t('We admit new members in daily cohorts so every app stays fast. Browse all {n} apps below while you wait—live apps are open right now.', { n: CATALOG.length })}
              </Text>
              <XStack items="center" gap="$3" flexWrap="wrap">
                <Button
                  size="sm"
                  variant="outline"
                  rounded="$3"
                  minH={36}
                  borderColor="var(--border-strong)"
                  onPress={openFounders}
                  data-slot="beta-founders"
                >
                  <XStack items="center" gap="$1.5">
                    <Sparkles size={14} aria-hidden />
                    <Text fontSize="$2" color="$ink">
                      {t('Skip waitlist with Founders Edition ($99 one-time)')}
                    </Text>
                  </XStack>
                </Button>
              </XStack>
              <Text fontSize="$1" color="$soft" lineHeight="$2" maxW={640} data-slot="beta-founders-note">
                {t('Founders Edition is $99 one-time for immediate catalog admission. Metered inference, hosted compute, hosted storage, third-party services, and additional seats are billed separately.')}
              </Text>
            </YStack>
          )}
        </YStack>
      ) : null}

      {/* STATE 2: Admitted — Initial 3-Pick Onboarding */}
      {isOnboarding ? (
        <YStack
          p="$5"
          rounded="$5"
          bg="$panel"
          borderWidth={1}
          borderColor="var(--border-strong)"
          gap="$4"
          data-slot="beta-onboarding"
        >
          <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
            <YStack gap="$1" flex={1} minW={240}>
              <Text render="h2" m={0} fontSize="$5" fontWeight="600" color="$ink">
                {t('Pick your first {count} beta apps to unlock', { count: initialPicks })}
              </Text>
              <Text fontSize="$2" color="$soft" lineHeight="$3">
                {t('Click any locked beta app card below to select up to {limit}. After your first {count}, you unlock {rate} more every day.', {
                  limit: pickLimit,
                  count: initialPicks,
                  rate: dailyRate,
                })}
              </Text>
            </YStack>
            <XStack items="center" gap="$2.5" flexWrap="wrap">
              <XStack
                px="$3"
                py="$1.5"
                rounded={999}
                bg="$raised"
                borderWidth={1}
                borderColor={selectedIds.length === pickLimit ? 'var(--foreground)' : '$edge'}
                data-slot="beta-selection-counter"
              >
                <Text fontFamily="$mono" fontSize="$2" fontWeight="600" color="$ink">
                  {selectedIds.length === pickLimit
                    ? t('{picked} / {limit} ready', { picked: selectedIds.length, limit: pickLimit })
                    : t('{picked} / {limit} selected', { picked: selectedIds.length, limit: pickLimit })}
                </Text>
              </XStack>
              {selectedIds.length > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  rounded="$3"
                  disabled={busyUnlock}
                  onPress={() => setSelectedIds([])}
                  data-slot="beta-clear-selection"
                >
                  {t('Clear')}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="primary"
                rounded="$3"
                minH={38}
                disabled={selectedIds.length === 0 || busyUnlock}
                onPress={() => void handleUnlockSelected()}
                data-slot="beta-unlock-selected"
              >
                {busyUnlock
                  ? t('Unlocking…')
                  : t('Unlock Selected ({count})', { count: selectedIds.length })}
              </Button>
            </XStack>
          </XStack>
        </YStack>
      ) : null}

      {/* STATE 3: Admitted — Daily Progression Game */}
      {isDailyProgression ? (
        <YStack gap="$3" data-slot="beta-progression">
          {/* Compact mastery bar */}
          <YStack p="$4" rounded="$5" bg="$panel" borderWidth={1} borderColor="$edge" gap="$3" data-slot="beta-mastery">
            <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
              <XStack items="center" gap="$3" flexWrap="wrap">
                <Text fontSize="$3" fontWeight="600" color="$ink" data-slot="beta-unlocked-count">
                  {t('{unlocked} / {total} apps unlocked', { unlocked: totalUnlockedCount, total: totalApps })}
                </Text>
                <Text fontSize="$2" color="$soft" data-slot="beta-tried-count">
                  {t('{tried} tried', { tried: completed.length })}
                </Text>
                <Text fontSize="$2" color="$aside">
                  {t('{suites} / {totalSuites} suites', { suites: suitesStarted, totalSuites: CATALOG_SUITES.length })}
                </Text>
              </XStack>
              {founders ? (
                <XStack px="$2.5" py="$0.5" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge">
                  <Text fontSize="$1" fontWeight="500" color="$ink">
                    {t('Founders Edition')}
                  </Text>
                </XStack>
              ) : null}
            </XStack>
            <Progress value={masteryPct} size="sm" variant="line" ends="round" track aria-label={t('Beta catalog mastery')} />
          </YStack>

          {/* Daily unlock slot banner */}
          <XStack
            p="$4"
            rounded="$5"
            bg={availableSlots > 0 ? '$raised' : '$panel'}
            borderWidth={1}
            borderColor={availableSlots > 0 ? 'var(--border-strong)' : '$edge'}
            items="center"
            justify="space-between"
            gap="$3"
            flexWrap="wrap"
            data-slot="beta-daily-banner"
          >
            {availableSlots > 0 ? (
              <XStack items="center" gap="$2.5" flex={1} minW={240}>
                <Unlock size={16} color="var(--foreground)" aria-hidden />
                <YStack gap="$0.5">
                  <Text fontSize="$3" fontWeight="600" color="$ink">
                    {availableSlots === 1
                      ? t('You have 1 new beta unlock ready today')
                      : t('You have {count} new beta unlocks ready today', { count: availableSlots })}
                  </Text>
                  <Text fontSize="$2" color="$soft">
                    {t('Click Unlock on any locked beta app below to add it to your workspace.')}
                  </Text>
                </YStack>
              </XStack>
            ) : (
              <XStack items="center" gap="$2.5" flex={1} minW={240}>
                <Clock size={16} color="var(--muted-foreground)" aria-hidden />
                <YStack gap="$0.5">
                  <Text fontSize="$3" fontWeight="600" color="$ink" data-slot="beta-countdown">
                    {countdown
                      ? t('Next beta unlock in {time}', { time: countdown })
                      : t('Next beta unlock opens tomorrow')}
                  </Text>
                  <Text fontSize="$2" color="$soft">
                    {t('All unlocked and live apps remain ready to launch anytime.')}
                  </Text>
                </YStack>
              </XStack>
            )}
          </XStack>
        </YStack>
      ) : null}

      {/* Filter & Search Toolbar */}
      <YStack gap="$3" data-slot="beta-controls">
        <XStack items="center" gap="$3" flexWrap="wrap">
          <XStack
            flex={1}
            minW={240}
            items="center"
            gap="$2"
            px="$3"
            rounded="$3"
            bg="$panel"
            borderWidth={1}
            borderColor="$edge"
          >
            <Search size={15} color="var(--muted-foreground)" aria-hidden />
            <Input
              flex={1}
              borderWidth={0}
              bg="transparent"
              value={query}
              onChangeText={setQuery}
              placeholder={t('Search all {n} apps by name, suite, or HIP…', { n: CATALOG.length })}
              aria-label={t('Search all apps')}
              data-slot="beta-search"
            />
          </XStack>
          <XStack items="center" gap="$1.5" flexWrap="wrap" data-slot="beta-status-filters">
            {(
              [
                ['all', t('All ({n})', { n: CATALOG.length })],
                ['live', t('Live ({n})', { n: liveCount })],
                ['beta', t('Beta ({n})', { n: betaCount })],
                ...(status === 'admitted' ? ([['unlocked', t('Unlocked ({n})', { n: totalUnlockedCount })]] as const) : []),
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={statusFilter === key ? 'secondary' : 'ghost'}
                rounded={999}
                borderColor={statusFilter === key ? 'var(--border-strong)' : 'transparent'}
                onPress={() => setStatusFilter(key)}
                data-slot={`beta-filter-${key}`}
              >
                {label}
              </Button>
            ))}
          </XStack>
        </XStack>

        {/* Suite filter pills */}
        <XStack items="center" gap="$1.5" flexWrap="wrap" data-slot="beta-suite-filters">
          <Button
            size="xs"
            variant={selectedSuite === 'all' ? 'secondary' : 'outline'}
            rounded={999}
            borderColor={selectedSuite === 'all' ? 'var(--foreground)' : '$edge'}
            onPress={() => setSelectedSuite('all')}
            data-slot="beta-suite-all"
          >
            {t('All ({n})', { n: CATALOG.length })}
          </Button>
          {CATALOG_SUITES.map((suite) => (
            <Button
              key={suite}
              size="xs"
              variant={selectedSuite === suite ? 'secondary' : 'outline'}
              rounded={999}
              borderColor={selectedSuite === suite ? 'var(--foreground)' : '$edge'}
              onPress={() => setSelectedSuite(suite)}
              data-slot={`beta-suite-${suite.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
            >
              {`${t(CATALOG_SUITE_HEADING[suite])} (${suiteCounts.get(suite) ?? 0})`}
            </Button>
          ))}
        </XStack>
      </YStack>

      {/* App Catalog Grid */}
      {filteredApps.length === 0 ? (
        <YStack p="$6" rounded="$5" bg="$panel" borderWidth={1} borderColor="$edge" items="center" gap="$2" data-slot="beta-empty">
          <Text fontSize="$3" fontWeight="500" color="$ink">
            {t('No apps match your filter')}
          </Text>
          <Button
            size="sm"
            variant="ghost"
            rounded="$3"
            onPress={() => {
              setQuery('')
              setSelectedSuite('all')
              setStatusFilter('all')
            }}
          >
            {t('Reset filters')}
          </Button>
        </YStack>
      ) : (
        <XStack
          display="grid"
          gridTemplateColumns="repeat(3, minmax(0, 1fr))"
          $max-lg={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
          $max-sm={{ gridTemplateColumns: 'minmax(0, 1fr)' }}
          gap="$3"
          minW={0}
          data-slot="beta-catalog-grid"
        >
          {filteredApps.map((entry) => {
            const unlockedNow = isAppUnlocked(entry)
            const isSelected = selectedIds.includes(entry.id)
            const isTried = completedSet.has(entry.id)
            const isPublic = entry.status !== 'live' && promoted(entry.id)
            const canSelect = isOnboarding && !unlockedNow
            const canDailyUnlock = isDailyProgression && !unlockedNow && availableSlots > 0
            const pickCapReached = canSelect && !isSelected && selectedIds.length >= pickLimit
            return (
              <CatalogCard
                key={entry.id}
                entry={entry}
                unlockedNow={unlockedNow}
                isSelected={isSelected}
                isTried={isTried}
                isPublic={isPublic}
                blocked={blocked}
                status={status}
                canSelect={canSelect}
                canDailyUnlock={canDailyUnlock}
                pickCapReached={pickCapReached}
                isUnlocking={unlockingId === entry.id}
                isCompleting={completingId === entry.id}
                t={t}
                onToggleSelect={toggleSelect}
                onLaunch={launchApp}
                onUnlockOne={handleUnlockOne}
                onToggleComplete={handleToggleComplete}
                onContribute={handleContribute}
                onPublish={handlePublish}
              />
            )
          })}
        </XStack>
      )}
      <CoScientistDialog
        open={coScientistApp !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setCoScientistApp(null)
        }}
        app={coScientistApp}
        onOpenEvolution={openEvolution}
      />
      <PublishWithHanzoDialog
        open={publishApp !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPublishApp(null)
        }}
        app={publishApp}
      />
    </YStack>
  )
}
