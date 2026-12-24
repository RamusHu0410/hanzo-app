'use client'

// Persistent left navigation rail (52px icons-only, anchored in place while the
// contextual sidebar beside it opens and closes):
// - Shared `useNavEntries()` model keeps Hanzo's exact product names & order
//   (`Chat`, `Dev`, `Design`, `Flow`, `Library`, `Scheduled tasks`,
//   `Customize`, `Tabs`, `Betas`, and every hosted app or beta the reader may open;
//   Developer mode hides none of them) across both the desktop Rail and mobile drawer.
// - Strictly monochrome active chrome (`bg="$raised"`, `color="$ink"`).
// - Every `render="button"` element uses `onClick` (never `onPress`).

import { useI18n } from '@hanzo/i18n/react'
import {
  Activity,
  Atom,
  BarChart3,
  BookOpen,
  Bot,
  Box,
  Boxes,
  Brain,
  Briefcase,
  Building2,
  CalendarClock,
  CircleHelp,
  Clapperboard,
  Compass,
  Contact,
  Container,
  Cpu,
  Database,
  Ellipsis,
  Eye,
  FilePenLine,
  FileText,
  Film,
  FlaskConical,
  FolderLock,
  GitBranch,
  Globe,
  GraduationCap,
  Home,
  Inbox,
  KeyRound,
  Landmark,
  LifeBuoy,
  ListChecks,
  Lock,
  Megaphone,
  Mic,
  Monitor,
  Music,
  Network,
  NotebookPen,
  Palette,
  Phone,
  PieChart,
  Radar,
  ScanFace,
  Search,
  Server,
  Share2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Target,
  Telescope,
  Users,
  Vault,
  Volume2,
  Wallet,
  Workflow,
  Zap,
} from 'lucide-react'
import { useState, type ComponentType, type DragEvent, type ReactNode } from 'react'
import { AppIcon, hasAppIcon } from '@hanzo/products/app-icons'
import { XStack, YStack, Text } from '@hanzo/gui'
import { Toggle } from './Toggle'
export { Toggle, TOGGLE } from './Toggle'
import { route, type Host } from '@hanzo/dev/builder'
import { MARKS } from './icons'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@hanzo/ui'
import { MoreMenu } from './MoreMenu'
import { BetasDialog, useBetas } from './Betas'
import { BETAS } from './lib/betas'
import { HOSTED_APPS } from './lib/hosted'
import { Account } from './Account'
import { RailUsageButton } from './Usage'
import { useDevMode } from './lib/dev-mode'
import { orgNavKey, resolveNavSeed, saveOrgNavDefaults, useOrgNavDefaults } from './lib/org-nav'
import { usePref } from './pref'
export { orgNavKey, readOrgNavDefaults, resolveNavSeed, saveOrgNavDefaults, useOrgNavDefaults } from './lib/org-nav'
import { HEAD, MARK, TOP_INSET, TOUCH_HEAD } from './ground'
import { railKeys } from './keys'
import { out } from './help'
import { ACTIVITY, apex, app, BRIEFING, CYBER, design, flow, HOME, hosted, INBOX, LEARN, learn, MEMORY, SCHEDULE, SCIENCE, studio, talk, TERMINALS, WALLET, WORKSPACE, type Place } from './lib/host'
import { site } from './where'
import { useHost } from './host'
import { modAt } from '@hanzo/mod'
import { useMods } from './lib/mods'

export { MARK }

export const RAIL_FOLDED = 52

const BETA_ICONS: Record<string, ComponentType<{ size?: number; 'aria-hidden'?: boolean }>> = {
  crm: Contact,
  erp: Boxes,
  commerce: ShoppingCart,
  books: BookOpen,
  finance: Landmark,
  treasury: Vault,
  dataroom: FolderLock,
  sign: FilePenLine,
  captable: PieChart,
  company: Building2,
  cms: FileText,
  helpdesk: LifeBuoy,
  marketing: Megaphone,
  ads: Target,
  social: Share2,
  tel: Phone,
  risk: ShieldAlert,
  idv: ScanFace,
  base: Database,
  analytics: BarChart3,
  insights: Telescope,
  search: Search,
  world: Globe,
  crawl: Radar,
  notebook: NotebookPen,
  workspace: Briefcase,
  science: Atom,
  memory: Brain,
  flow: Workflow,
  operative: Monitor,
  tasks: ListChecks,
  functions: Zap,
  visor: Server,
  edge: Network,
  registry: Container,
  ci: GitBranch,
  kms: KeyRound,
  guard: ShieldCheck,
  sentinel: Eye,
  authz: Lock,
  hsm: Cpu,
  cyber: Shield,
  studio: Clapperboard,
  koma: Film,
  iro: Palette,
  mori: Box,
  oto: Volume2,
  koe: Mic,
  uta: Music,
  zen7: Sparkles,
}

function betaIcon(id: string): ReactNode {
  if (hasAppIcon(id)) return <AppIcon id={id} size={17} decorative />
  const Icon = BETA_ICONS[id] ?? Sparkles
  return <Icon size={17} aria-hidden />
}

/** A mark on a touch screen, px: a thumb's 44. */
const TOUCH = 44

/** Where an earlier version kept the menu (the five apps, then the reader's pins), on the account. Read once, to carry those pins over. */
export const NAV_PINNED_KEY = 'hanzo.nav.pinned'
/** Where the reader's pins are kept, on the account (`usePref`), so they follow them to every device: only what they pinned, in their order. */
export const NAV_PINS_KEY = 'hanzo.nav.pins'

/** The menu as it stands when nothing is pinned, in its order: Home and Inbox lead per hanzo-inc/app issue 650. */
export const DEFAULT_NAV: readonly string[] = ['home', 'inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library']
/** The old name of `DEFAULT_NAV`, for importers that still read it. */
export const DEFAULT_PINNED_NAV = DEFAULT_NAV

const CORE_NAV_SET = new Set<string>(DEFAULT_NAV)

/** The reader's pins, each once, in their order. */
export function cleanPinnedNav(list: readonly unknown[]): string[] {
  return [
    ...new Set(
      list
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
        .map((id) => (id === 'research' ? 'science' : id)),
    ),
  ]
}

/**
 * The pins an earlier version kept (`NAV_PINNED_KEY`: the five apps, then what the reader pinned from More): the ones
 * pinned from More stay pinned, and the five go back to their default places.
 */
export function carriedPinnedNav(list: unknown): string[] {
  return Array.isArray(list) ? cleanPinnedNav(list).filter((id) => !CORE_NAV_SET.has(id)) : []
}

/**
 * One unified ordered rail list: default apps stay in their normal order, and any extra apps
 * pinned from More append to the normal list (never split above everything). Once the reader
 * drags to reorder the rail, their exact full order is preserved across every device.
 */
export function unifiedNavOrder(list: readonly string[]): string[] {
  const cleaned = cleanPinnedNav(list)
  const coreCount = cleaned.filter((id) => CORE_NAV_SET.has(id)).length
  if (coreCount >= 2) {
    const missing = DEFAULT_NAV.filter((id) => !cleaned.includes(id))
    return [...cleaned, ...missing]
  }
  const extras = cleaned.filter((id) => !CORE_NAV_SET.has(id))
  return [...DEFAULT_NAV, ...extras]
}

/** `list` with `id` added to the end of the normal rail list (or removed back to More when unpinned). */
export function toggledPinnedNav(list: readonly string[], id: string): string[] {
  const pins = cleanPinnedNav(list)
  if (!id) return pins
  if (CORE_NAV_SET.has(id)) {
    const full = unifiedNavOrder(pins)
    return full.includes(id) ? full : [...full, id]
  }
  return pins.includes(id) ? pins.filter((item) => item !== id) : [...pins, id]
}

/** `list` with `sourceId` dragged to `targetId`'s exact slot inside the unified rail list. */
export function reorderedPinnedNav(
  list: readonly string[],
  sourceId: string,
  targetId: string,
  position?: 'before' | 'after',
): string[] {
  const full = unifiedNavOrder(list)
  if (!sourceId || sourceId === targetId) return full
  const from = full.indexOf(sourceId)
  const to = full.indexOf(targetId)
  if (to < 0) return [...full.filter((id) => id !== sourceId), sourceId]
  const without = full.filter((id) => id !== sourceId)
  const targetIndex = without.indexOf(targetId)
  const insertAfter = position ? position === 'after' : from >= 0 && from < to
  without.splice(insertAfter ? targetIndex + 1 : targetIndex, 0, sourceId)
  return without
}

/** What `usePinnedNav` answers, held once by the surface and handed to the Rail, the Sidebar and the context menu, so a pin made in one is in the others. */
export type Pins = ReturnType<typeof usePinnedNav>

/** `list` with `id` swapped with its neighbour one place up (-1) or down (1) among `visible`: the keyboard's way to the order a drag makes. */
export function shiftedPinnedNav(list: readonly string[], id: string, delta: -1 | 1, visible?: readonly string[]): string[] {
  const next = unifiedNavOrder(list)
  const seen = visible ?? next
  const other = seen[seen.indexOf(id) + delta]
  const from = next.indexOf(id)
  const to = other === undefined ? -1 : next.indexOf(other)
  if (from < 0 || to < 0) return next
  ;[next[from], next[to]] = [next[to]!, next[from]!]
  return next
}

/**
 * The reader's per-org sidebar customization, a toggle for one, a drag reorder and a keyboard move,
 * kept on the account per organization (`hanzo.nav.pins:<org>`). New members of an org with no
 * personal override start with the org's configured default apps (`GET /v1/settings/app-nav`).
 */
export function usePinnedNav(): [
  string[],
  (id: string) => void,
  (sourceId: string, targetId: string, position?: 'before' | 'after') => void,
  (id: string, delta: -1 | 1, visible?: readonly string[]) => void,
] {
  const { orgId, defaults: orgDefaults } = useOrgNavDefaults()
  const [earlier] = usePref<string[] | null>(NAV_PINNED_KEY, null)
  const [legacy] = usePref<string[] | null>(NAV_PINS_KEY, null)
  const scopedKey = orgNavKey(NAV_PINS_KEY, orgId)
  const [kept, keep] = usePref<string[] | null>(scopedKey, null)
  const pinned = resolveNavSeed(
    kept,
    orgDefaults,
    Array.isArray(legacy) ? legacy : carriedPinnedNav(earlier),
  )
  return [
    pinned,
    (id) => keep(toggledPinnedNav(pinned, id)),
    (src, target, position) => keep(reorderedPinnedNav(pinned, src, target, position)),
    (id, delta, visible) => keep(shiftedPinnedNav(pinned, id, delta, visible)),
  ]
}

/** The places the rail holds beside the products, by the builder address each opens. */
export const RAISED = { library: '-/artifacts', scheduled: '-/automations', customize: '-/customize' } as const
export type Raised = keyof typeof RAISED

/** Which of them a builder address stands on, if any, and so takes the sidebar. */
export function raised(at: string | null): Raised | null {
  if (at === null) return null
  const r = route(at)
  if (r.kind === 'screen' && r.screen === 'artifacts') return 'library'
  if ((r.kind === 'screen' && r.screen === 'automations') || r.kind === 'automation') return 'scheduled'
  if (r.kind === 'customize' || r.kind === 'agent' || (r.kind === 'screen' && r.screen === 'mcp')) return 'customize'
  return null
}

export const fullNavUrl = (href: string): string => {
  if (/^https?:\/\//.test(href)) return href
  if (typeof window === 'undefined') return href
  return new URL(site(href), window.location.href).href
}

export interface NavEntry {
  id: string
  slot: string
  label: string
  href: string
  external?: boolean
  pinnable?: boolean
  on: boolean
  icon: ReactNode
  onPress: () => void
}

export function useNavEntries({
  host,
  mode,
  at,
  inside = null,
  onHome,
  onInbox,
  onChat,
  onDev,
  onDesign,
  onStudio,
  onFlow,
  onLearn,
  onTabs,
  go,
  pins,
}: {
  host: Host
  mode: Place['mode']
  at: string | null
  inside?: string | null
  pins: Pins
  onHome?: () => void
  onInbox?: () => void
  onChat: () => void
  onDev: () => void
  onDesign?: () => void
  onStudio?: () => void
  onFlow?: () => void
  onLearn?: () => void
  onTabs: () => void
  go: (address: string) => void
}) {
  const { t } = useI18n()
  const [devMode] = useDevMode()
  const [pinnedIds, togglePin] = pins
  const { open: opened } = useBetas()
  // The App Mods the host registered (@hanzo/mod), and the one the address stands in.
  const mods = useMods()
  const { path } = useHost()
  const inMod = mode === 'mod' && path ? (modAt(path)?.mod.id ?? null) : null

  const anon = host.person === null
  const here = mode === 'dev' ? raised(at) : null
  const to = (p: string) => () => go(app(p))
  const team = mode !== 'design' && mode !== 'studio'
  const rawGranted = BETAS.filter((b) => b.href && b.embed === undefined && b.id !== 'flow' && b.id !== 'studio' && b.id !== 'science' && b.id !== 'memory' && b.id !== 'cyber' && b.id !== 'approvals' && opened(b.id))
  const cyberEnabled = !anon && opened('cyber')
  const rawApps = HOSTED_APPS.filter((a) => opened(a.id))
  const reach = (address: string) => (address.startsWith('/') ? go(address) : out(address))
  const pinnedSet = new Set(pinnedIds)
  // Everything Hanzo showed before stays reachable without Developer mode (unpinned ones sit in More).
  const apps = rawApps
  const granted = rawGranted
  const localTeamHref = typeof window !== 'undefined' && !apex(window.location.hostname) ? '/home' : WORKSPACE
  const localBotsHref = typeof window !== 'undefined' && !apex(window.location.hostname) ? '/bots' : 'https://hanzo.bot'

  const allEntries: NavEntry[] = [
    {
      id: 'home',
      slot: 'rail-home',
      label: t('Home'),
      href: HOME,
      on: mode === 'home',
      icon: <Home size={17} aria-hidden />,
      onPress: () => (onHome ? onHome() : go(HOME)),
    },
    ...(anon
      ? []
      : [
          {
            id: 'inbox',
            slot: 'rail-inbox',
            label: t('Inbox'),
            href: INBOX,
            on: mode === 'inbox',
            icon: <Inbox size={17} aria-hidden />,
            onPress: () => (onInbox ? onInbox() : go(INBOX)),
          } satisfies NavEntry,
          {
            id: 'activity',
            slot: 'rail-activity',
            label: t('Activity'),
            href: ACTIVITY,
            on: mode === 'activity',
            icon: <Activity size={17} aria-hidden />,
            onPress: () => go(ACTIVITY),
          } satisfies NavEntry,
          {
            id: 'briefing',
            slot: 'rail-briefing',
            label: t('Briefing'),
            href: BRIEFING,
            on: mode === 'briefing',
            icon: <BookOpen size={17} aria-hidden />,
            onPress: () => go(BRIEFING),
          } satisfies NavEntry,
          {
            id: 'schedule',
            slot: 'rail-schedule',
            label: t('Schedule'),
            href: SCHEDULE,
            on: mode === 'schedule',
            icon: <CalendarClock size={17} aria-hidden />,
            onPress: () => go(SCHEDULE),
          } satisfies NavEntry,
        ]),
    {
      id: 'chat',
      slot: 'rail-chat',
      label: t('Chat'),
      href: talk(),
      on: mode === 'chat',
      icon: <MARKS.chat.icon aria-hidden />,
      onPress: onChat,
    },
    {
      id: 'dev',
      slot: 'rail-dev',
      label: 'Dev',
      href: app(''),
      on: mode === 'dev' && !here,
      icon: <MARKS.dev.icon aria-hidden />,
      onPress: onDev,
    },
    ...(anon
      ? []
      : [
          {
            id: 'design',
            slot: 'rail-design',
            label: 'Design',
            href: design(''),
            on: mode === 'design',
            icon: <MARKS.design.icon aria-hidden />,
            onPress: () => (onDesign ? onDesign() : go(design(''))),
          } satisfies NavEntry,
          {
            id: 'studio',
            slot: 'rail-studio',
            label: 'Studio',
            href: studio(''),
            on: mode === 'studio',
            icon: <MARKS.studio.icon aria-hidden />,
            onPress: () => (onStudio ? onStudio() : go(studio(''))),
          } satisfies NavEntry,
          {
            id: 'flow',
            slot: 'rail-flow',
            label: 'Flow',
            href: flow(''),
            on: mode === 'flow',
            icon: <MARKS.flow.icon aria-hidden />,
            onPress: () => (onFlow ? onFlow() : go(flow(''))),
          } satisfies NavEntry,
        ]),
    {
      id: 'learn',
      slot: 'rail-learn',
      label: t('Learn'),
      href: LEARN,
      on: mode === 'learn',
      icon: <GraduationCap size={17} aria-hidden />,
      onPress: () => (onLearn ? onLearn() : go(learn())),
    },
    {
      id: 'library',
      slot: 'rail-library',
      label: t('Library'),
      href: app(RAISED.library),
      on: here === 'library',
      icon: <MARKS.library.icon aria-hidden />,
      onPress: to(RAISED.library),
    },
    ...(anon
      ? []
      : [
          {
            id: 'scheduled',
            slot: 'rail-scheduled',
            label: t('Scheduled tasks'),
            href: app(RAISED.scheduled),
            on: here === 'scheduled',
            icon: <MARKS.scheduled.icon aria-hidden />,
            onPress: to(RAISED.scheduled),
          } satisfies NavEntry,
          {
            id: 'customize',
            slot: 'rail-customize',
            label: t('Customize'),
            href: app(RAISED.customize),
            on: here === 'customize',
            icon: <MARKS.customize.icon aria-hidden />,
            onPress: to(RAISED.customize),
          } satisfies NavEntry,
          {
            id: 'tabs',
            slot: 'rail-tabs',
            label: 'Tabs',
            href: TERMINALS,
            on: mode === 'tabs',
            icon: <MARKS.tabs.icon aria-hidden />,
            onPress: onTabs,
          } satisfies NavEntry,
          {
            id: 'betas',
            slot: 'rail-betas',
            label: t('Betas'),
            href: '/beta',
            on: mode === 'beta',
            icon: <FlaskConical size={17} aria-hidden />,
            onPress: () => go('/beta'),
          } satisfies NavEntry,
          {
            id: 'science',
            slot: 'rail-science',
            label: t('Science'),
            href: SCIENCE,
            on: mode === 'research',
            icon: betaIcon('science'),
            onPress: () => go(SCIENCE),
          } satisfies NavEntry,
          {
            id: 'memory',
            slot: 'rail-memory',
            label: t('Memory'),
            href: MEMORY,
            on: mode === 'memory',
            icon: <Brain size={17} aria-hidden />,
            onPress: () => go(MEMORY),
          } satisfies NavEntry,
          {
            id: 'defi',
            slot: 'rail-defi',
            label: t('Wallet & DeFi'),
            href: WALLET,
            on: mode === 'defi',
            icon: <Wallet size={17} aria-hidden />,
            onPress: () => go(WALLET),
          } satisfies NavEntry,
          ...(cyberEnabled
            ? [
                {
                  id: 'cyber',
                  slot: 'rail-cyber',
                  label: t('Cyber'),
                  href: CYBER,
                  on: mode === 'cyber',
                  icon: <Shield size={17} aria-hidden />,
                  onPress: () => go(CYBER),
                } satisfies NavEntry,
              ]
            : []),
          ...apps.map(
            (a): NavEntry => ({
              id: `app-${a.id}`,
              slot: `rail-app-${a.id}`,
              label: a.name,
              href: hosted(a.id),
              on: inside === a.id,
              icon: <a.icon size={17} aria-hidden />,
              onPress: () => go(hosted(a.id)),
            }),
          ),
        ]),
    // Every registered App Mod, signed in or not: a mod says for itself what a stranger may see.
    ...mods.map(
      (m): NavEntry => ({
        id: `mod-${m.id}`,
        slot: `rail-mod-${m.id}`,
        label: m.title,
        href: m.path,
        on: inMod === m.id,
        icon: <m.icon size={17} aria-hidden />,
        onPress: () => go(m.path),
      }),
    ),
  ]

  const externalEntries: NavEntry[] =
    !anon && team
      ? [
          {
            id: 'ext-team',
            slot: 'rail-ext-team',
            label: 'Team',
            href: localTeamHref,
            external: localTeamHref.startsWith('http'),
            on: false,
            icon: <Users size={17} aria-hidden />,
            onPress: () => reach(localTeamHref),
          },
          {
            id: 'ext-bots',
            slot: 'rail-ext-bots',
            label: 'Bot',
            href: localBotsHref,
            external: localBotsHref.startsWith('http'),
            on: false,
            icon: <Bot size={17} aria-hidden />,
            onPress: () => reach(localBotsHref),
          },
          {
            id: 'ext-market',
            slot: 'rail-ext-market',
            label: t('Marketplace'),
            href: 'https://hanzo.market',
            external: true,
            on: false,
            icon: <Compass size={17} aria-hidden />,
            onPress: () => out('https://hanzo.market'),
          },
          ...granted.map(
            (b): NavEntry => ({
              id: `beta-${b.id}`,
              slot: `rail-beta-${b.id}`,
              label: b.name,
              href: b.href as string,
              external: !(b.href as string).startsWith('/'),
              on:
                (b.id === 'dataroom' && mode === 'dataroom') ||
                (b.id === 'sign' && mode === 'esign') ||
                (b.id === 'captable' && mode === 'captable'),
              icon: betaIcon(b.id),
              onPress: () => reach(b.href as string),
            }),
          ),
        ]
      : []

  const combinedById = new Map([...allEntries, ...externalEntries].map((item) => [item.id, item]))

  // Anonymous visitors see the public trio (Chat, Dev, Library), and pin nothing.
  // Signed-in readers see ONE unified, freely reorderable rail list (no split "Pinned" section above everything).
  const orderedIds = anon
    ? []
    : (() => {
        const base = unifiedNavOrder(pinnedIds)
        const withCyber = cyberEnabled && !base.includes('cyber') ? [...base, 'cyber'] : base
        // A registered mod stands on the rail, not in More: the host mounted it to be seen.
        const unplaced = mods.map((m) => `mod-${m.id}`).filter((id) => !withCyber.includes(id))
        return unplaced.length > 0 ? [...withCyber, ...unplaced] : withCyber
      })()
  const primaryEntries: NavEntry[] = anon
    ? allEntries
    : orderedIds.map((id) => combinedById.get(id)).filter((item): item is NavEntry => Boolean(item))
  const pinnedEntries: NavEntry[] = anon
    ? []
    : pinnedIds
        .filter((id) => !CORE_NAV_SET.has(id))
        .map((id) => combinedById.get(id))
        .filter((item): item is NavEntry => Boolean(item))
  const defaultEntries: NavEntry[] = primaryEntries

  const shownInPrimary = new Set(primaryEntries.map((item) => item.id))
  const moreEntries: NavEntry[] = anon
    ? []
    : [
        ...allEntries.filter((item) => !shownInPrimary.has(item.id)),
        ...externalEntries.filter((item) => !shownInPrimary.has(item.id)),
      ]

  return {
    anon,
    devMode,
    team,
    here,
    apps,
    granted,
    pinnedIds,
    pinnedSet,
    togglePin,
    allEntries,
    externalEntries,
    primaryEntries,
    pinnedEntries,
    defaultEntries,
    moreEntries,
    shownInPrimary,
    reach,
  }
}

/** One mark: an icon button named for where it goes (`label`), with optional instant Tooltip when folded. */
export function Mark({
  label,
  on = false,
  tooltip = false,
  onPress,
  onClick,
  children,
  ...rest
}: {
  label: string
  /** The reader is there. */
  on?: boolean
  /** Render a styled Hanzo Tooltip when used in the folded icon rail. */
  tooltip?: boolean
  onPress?: () => void
  onClick?: () => void
  children: ReactNode
  [attribute: `data-${string}` | `aria-${string}`]: unknown
}) {
  const [tipOpen, setTipOpen] = useState(false)
  const handleClick = () => {
    setTipOpen(false)
    ;(onClick ?? onPress)?.()
  }
  const button = (
    <XStack
      render="button"
      aria-label={label}
      {...(tooltip ? {} : ({ title: label } as object))}
      aria-current={on ? 'page' : undefined}
      onClick={handleClick}
      onPointerDown={() => setTipOpen(false)}
      width={MARK}
      height={MARK}
      rounded={10}
      items="center"
      justify="center"
      shrink={0}
      cursor="pointer"
      opacity={on ? 1 : 0.76}
      bg={on ? '$raised' : 'transparent'}
      hoverStyle={{ bg: on ? '$raised' : '$hover', opacity: 1 }}
      pressStyle={{ bg: '$raised' }}
      focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: '$outlineColor' }}
      $touchable={{ width: TOUCH, height: TOUCH }}
      {...rest}
    >
      {children}
    </XStack>
  )

  if (!tooltip) return button

  return (
    <Tooltip open={tipOpen} onOpenChange={setTipOpen} placement="right" offset={8}>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent
        maxW={240}
        px="$2.5"
        py="$1.5"
        rounded="$3"
        bg="var(--popover)"
        borderWidth={1}
        borderColor="$edge"
        z="var(--z-tooltip)"
      >
        <Text fontFamily="$body" fontSize="$1" fontWeight="500" color="$ink">
          {label}
        </Text>
      </TooltipContent>
    </Tooltip>
  )
}

export function Rail({
  host,
  mode,
  at,
  open,
  toggle,
  onOpen,
  compact = false,
  inside = null,
  onHome,
  onInbox,
  onChat,
  onDev,
  onDesign,
  onStudio,
  onFlow,
  onLearn,
  onTabs,
  go,
  onOrg,
  pins,
  footer,
}: {
  host: Host
  /** The pinned apps, held by the surface. */
  pins: Pins
  mode: Place['mode']
  /** Dev's builder address, or null outside Dev. */
  at: string | null
  /** The sidebar beside the rail is open. */
  open: boolean
  /** Lead with the sidebar's toggle; absent where the host's bar holds it. */
  toggle?: () => void
  /** Toggle the contextual sidebar beside the rail. */
  onOpen?: () => void
  /** Force compact icons-only layout without toggle header. */
  compact?: boolean
  /** The hosted app (lib/hosted) the reader is in, if any. */
  inside?: string | null
  /** To Home, Inbox, Chat, Dev, Design, Studio and Flow, each where the reader left it. */
  onHome?: () => void
  onInbox?: () => void
  onChat: () => void
  onDev: () => void
  onDesign?: () => void
  onStudio?: () => void
  onFlow?: () => void
  onLearn?: () => void
  onTabs: () => void
  /** Moves the app to an address of this page. */
  go: (address: string) => void
  /** Work in another organization. */
  onOrg: (org: string) => void
  /** Optional status slot stacked directly above Usage `(!)` and Account (e.g. desktop Download/Update button). */
  footer?: ReactNode
}) {
  const { t, dir } = useI18n()
  const [betas, setBetas] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropId, setDropId] = useState<string | null>(null)
  const [dropEdge, setDropEdge] = useState<'before' | 'after'>('before')
  const nav = useNavEntries({
    host,
    mode,
    at,
    inside,
    onHome,
    onInbox,
    onChat,
    onDev,
    onDesign,
    onStudio,
    onFlow,
    onLearn,
    onTabs,
    go,
    pins,
  })
  const { anon, primaryEntries, allEntries, externalEntries, shownInPrimary, reach } = nav

  const betasDialog = <BetasDialog open={betas} onOpenChange={setBetas} go={reach} />

  const unpinnedActive = allEntries.filter((item) => !shownInPrimary.has(item.id) && item.on)
  // One unified, drag-and-drop reorderable rail list (pinned extras sit in the normal list, never split above everything).
  const visibleMarks = [...primaryEntries, ...unpinnedActive]
  const extraPinnedSet = new Set(nav.pinnedIds.filter((id) => !CORE_NAV_SET.has(id)))
  const overflowBuiltIn = allEntries.filter((item) => !shownInPrimary.has(item.id) && !item.on)
  const overflowExternal = externalEntries.filter((item) => !shownInPrimary.has(item.id))

  const foldedEntries = [...overflowBuiltIn, ...overflowExternal]

  const toggleHandler = onOpen ?? toggle

  return (
    <TooltipProvider delay={90}>
      <YStack
        data-slot="rail"
        data-expanded={open ? 'true' : 'false'}
        render="nav"
        aria-label={t('Products')}
        {...({ onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => railKeys(e, e.currentTarget) } as object)}
        width={RAIL_FOLDED}
        flex={1}
        minH={0}
        pt={TOP_INSET}
        pb={0}
        gap={4}
        shrink={0}
        items="center"
        $touchable={{ pt: TOP_INSET, pb: 0 }}
      >
        {/* Top sidebar toggle, anchored in place on the exact same centerline as Sidebar app-head */}
        {!compact && toggleHandler ? (
          <XStack data-slot="rail-head" height={HEAD} items="center" justify="center" shrink={0} $touchable={{ height: TOUCH_HEAD }}>
            <Toggle open={open} tooltip onPress={toggleHandler} />
          </XStack>
        ) : null}

        {/* Scrollable icons-only product list (drag with grab cursor to reorder) */}
        <YStack
          flex={1}
          minH={0}
          overflowY="auto"
          overflowX="hidden"
          items="center"
          gap={4}
          width="100%"
          $platform-web={{ scrollbarWidth: 'none' }}
        >
          {visibleMarks.map((item) => {
            const isDragging = dragId === item.id
            // Every rail item (including the top item) is treated identically: draggable and droppable above or below.
            const droppable = !anon
            const isDropTarget = droppable && dropId === item.id && dragId !== null && dragId !== item.id
            const isDropBefore = isDropTarget && dropEdge === 'before'
            const isDropAfter = isDropTarget && dropEdge === 'after'
            return (
              <YStack
                key={item.id}
                position="relative"
                width="100%"
                items="center"
                opacity={isDragging ? 0.4 : 1}
                $platform-web={{ cursor: !anon ? (isDragging ? 'grabbing' : 'grab') : 'pointer' }}
                {...({
                  draggable: !anon,
                  onDragStart: (e: DragEvent) => {
                    setDragId(item.id)
                    e.dataTransfer?.setData('text/plain', item.id)
                    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
                  },
                  onDragOver: (e: DragEvent) => {
                    if (!droppable || !dragId || dragId === item.id) return
                    e.preventDefault()
                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
                    const rect = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect()
                    const edge: 'before' | 'after' = rect && e.clientY >= rect.top + rect.height / 2 ? 'after' : 'before'
                    if (dropId !== item.id) setDropId(item.id)
                    if (dropEdge !== edge) setDropEdge(edge)
                  },
                  onDragLeave: () => {
                    if (dropId === item.id) setDropId(null)
                  },
                  onDrop: (e: DragEvent) => {
                    if (!droppable) return
                    e.preventDefault()
                    const src = dragId || e.dataTransfer?.getData('text/plain')
                    if (src && src !== item.id) pins[2](src, item.id, dropEdge)
                    setDragId(null)
                    setDropId(null)
                  },
                  onDragEnd: () => {
                    setDragId(null)
                    setDropId(null)
                  },
                } as object)}
              >
                {isDropBefore ? (
                  <XStack
                    data-slot="rail-drop-indicator"
                    position="absolute"
                    t={-3}
                    l={10}
                    r={10}
                    height={2}
                    rounded={9999}
                    bg="var(--border-selected)"
                    pointerEvents="none"
                  />
                ) : null}
                <Mark
                  label={item.label}
                  on={item.on}
                  tooltip
                  onClick={item.onPress}
                  data-slot={item.slot}
                  data-nav-id={item.id}
                  data-pinned={extraPinnedSet.has(item.id) ? '' : undefined}
                >
                  {item.icon}
                </Mark>
                {isDropAfter ? (
                  <XStack
                    data-slot="rail-drop-indicator"
                    position="absolute"
                    b={-3}
                    l={10}
                    r={10}
                    height={2}
                    rounded={9999}
                    bg="var(--border-selected)"
                    pointerEvents="none"
                  />
                ) : null}
              </YStack>
            )
          })}
          {!anon && foldedEntries.length > 0 ? (
            <MoreMenu
              placement={dir === 'rtl' ? 'left-start' : 'right-start'}
              minWidth={240}
              maxHeight={320}
              entries={foldedEntries}
              onPin={nav.togglePin}
              orgName={host.org}
              onSaveOrgDefault={
                host.admin && host.org
                  ? () => saveOrgNavDefaults(primaryEntries.map((item) => item.id))
                  : undefined
              }
              t={t}
              trigger={
                <XStack
                  render="button"
                  aria-label={t('More')}
                  {...({ title: t('More') } as object)}
                  data-slot="rail-more"
                  width={MARK}
                  height={MARK}
                  rounded={10}
                  items="center"
                  justify="center"
                  shrink={0}
                  cursor="pointer"
                  opacity={0.76}
                  bg="transparent"
                  hoverStyle={{ bg: '$hover', opacity: 1 }}
                  pressStyle={{ bg: '$raised' }}
                  focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: '$outlineColor' }}
                  $touchable={{ width: TOUCH, height: TOUCH }}
                >
                  <Ellipsis size={18} aria-hidden />
                </XStack>
              }
            />
          ) : null}
          {betasDialog}
        </YStack>

        {anon ? (
          <YStack data-slot="rail-footer" gap={8} items="center" pt="$1" pb={10}>
            {footer}
            <Mark
              label={t('See plans and pricing')}
              data-slot="anon-pricing"
              tooltip
              onClick={() => {
                if (typeof window !== 'undefined') window.location.assign('/pricing')
              }}
            >
              <Sparkles size={18} aria-hidden />
            </Mark>
            <Mark
              label={t('Help')}
              data-slot="anon-help"
              tooltip
              onClick={() => {
                if (typeof window !== 'undefined') window.open('https://docs.hanzo.ai', '_blank', 'noopener,noreferrer')
              }}
            >
              <CircleHelp size={18} aria-hidden />
            </Mark>
          </YStack>
        ) : (
          <YStack data-slot="rail-footer" width="100%" items="center" gap={8} pt="$1" pb={10} shrink={0}>
            {footer}
            <RailUsageButton />
            <Account host={host} narrow onOrg={onOrg} />
          </YStack>
        )}
      </YStack>
    </TooltipProvider>
  )
}
