/**
 * Which host this export is read on, what that host keeps, and the app's
 * addresses — the one module that writes and reads them.
 *
 * hanzo.ai is the site for a stranger and the app for a member: the web app is
 * /chat and /dev once signed in, and `/` takes a member to the mode they were
 * last in. hanzo.team is the workspace, its own app (hanzo-apps/team) with Home
 * at its root. This export still carries the workspace's apps, so an app asked
 * for on the apex is sent to the same app on hanzo.team, and `output: 'export'`
 * has no server to do that, so it is decided in the browser off the hostname,
 * here.
 *
 * Two predicates, one per product: `apex()` for the app, `team()` for the
 * workspace. Every host that is neither (localhost, a preview) draws the whole
 * workspace and admits the way the apex does.
 */

import ROUTES from './routes.json' with { type: 'json' }
import { href, parse, path, route, SESSION, SLUG } from '@hanzo/dev/route'
import { site } from '../where'
import { BETAS } from './betas'
import { BETA_APP_IDS } from './catalog'
import { findMod, modAt } from '@hanzo/mod'

/** The workspace's own address. */
export const WORKSPACE = 'https://hanzo.team'

/**
 * The workspace, signed in. hanzo.team keeps its own session (its own origin's
 * storage), so a reader signed in here arrives there signed out and is shown the
 * landing. `?signin` asks it to start the sign-in on arrival instead; hanzo.ai
 * answers at once for a browser already signed in there, so the reader lands in
 * the workspace with nothing to press.
 */
export const ENTRY = `${WORKSPACE}/?signin`

/**
 * Where a business signs up for Hanzo Team: hanzo.team's /start. Email or a
 * provider at hanzo.ai, then the team's name, invitations and seats, then the
 * Team plan's checkout — on the workspace's own origin, which is where the new
 * team's session has to live.
 */
export const START = `${WORKSPACE}/start`

/** Hanzo Tabs on its own origin, which hanzo.team's shell opens; the app draws it in place at `TERMINALS`. */
export const TABS = 'https://tabs.hanzo.ai'

/**
 * THE APP'S ADDRESSES ARE PATHS, in two modes at two roots. Chat is /chat, a
 * new conversation, and /chat/<id> one of the reader's. Dev is /dev, Dev's New,
 * and every place of @hanzo/dev/builder's builder is a path under it, written and
 * read by `href`/`parse` (@hanzo/dev/route): /dev/run/<id>, /dev/projects,
 * /dev/projects/<org>/<repo> a repository, /dev/projects/<slug> a deployed
 * site, /dev/issues, /dev/artifacts, /dev/templates, /dev/automations[/<id>],
 * /dev/machines, /dev/environments, /dev/customize[/<tab>], /dev/plans. The
 * export holds one page per root, /chat and /dev, and the edge serves it for
 * every path under it (hanzo.ai's lib/edge.ts `APP`), so every address reloads.
 *
 * Settings is none of them: it is the host's own pages, one tree at /settings
 * (`settings`), and no builder section is written under /dev.
 */
export const HOME = '/'
export const HOME_ALIAS = '/home'
export const INBOX = '/inbox'
export const APPROVALS = '/approvals'
export const ACTIVITY = '/activity'
export const BRIEFING = '/briefing'
export const SCHEDULE = '/schedule'
export const CHAT = '/chat'
export const DEV = '/dev'

/** Chat's canonical address: `/chat` everywhere (Home owns `/` per hanzo-inc/app issue 650). */
export const chat = (): string => CHAT

export type InboxFocus = 'all' | 'decisions' | 'todos' | 'reads'

/** Inbox at `/inbox`, a scoped card-kind subroute (`/inbox/decisions`, `/inbox/todos`, `/inbox/reads`), or `/inbox/<at>`. */
export const inbox = (focus?: InboxFocus | string): string => {
  const clean = (focus ?? '').replace(/^\/+|\/+$/g, '')
  return !clean || clean === 'all' ? INBOX : `${INBOX}/${clean}`
}

/** Canonical HIP-1452 approvals address: routes into the unified Inbox Decision view. */
export const approvals = (id?: string | null): string =>
  id ? `${APPROVALS}/${encodeURIComponent(id)}` : APPROVALS

/** Activity feed (`What is happening?`). */
export const activity = (): string => ACTIVITY

/** Briefing digests (`What should I know?`). */
export const briefing = (): string => BRIEFING

/** Schedule routines (`What is coming?`). */
export const scheduleRoute = (): string => SCHEDULE
/**
 * Design: 2D visual design canvas & creation (@hanzo/studio `mode="design"`), at /design.
 * Studio: multi-modal media / film / audio / 3D production studio (@hanzo/studio `mode="studio"`), at /studio.
 * Flow: single canonical visual agentic workflow builder & scheduler, at /flow.
 */
export const STUDIO = '/studio'
export const DESIGN = '/design'
export const FLOW = '/flow'

/**
 * Tabs: the terminals on the reader's linked machines and sandboxes, tiled
 * (@hanzo/tabs `Workspace`), drawn in the app at hanzo.ai/tabs.
 */
export const TERMINALS = '/tabs'

/**
 * Betas: ecosystem betas, early access preview, and waitlist dashboard.
 */
export const BETA = '/beta'
export const RESEARCH = '/research'
export const SCIENCE = '/science'
export const MEMORY = '/memory'
export const CYBER = '/cyber'
export const LEARN = '/learn'
export const MAIL = '/mail'
export const DATAROOM = '/dataroom'
export const ESIGN = '/esign'
export const SIGN = '/sign'
export const CAPTABLE = '/captable'
export const WALLET = '/wallet'
export const DEFI = '/defi'

export const DEFI_SUBROUTES = ['portfolio', 'swap', 'pools', 'hmem'] as const
export type DefiSubroute = (typeof DEFI_SUBROUTES)[number]

/** Native Post-Quantum Wallet & DeFi at `/wallet` or `/defi/<tab>`. */
export const defi = (tab?: DefiSubroute | string): string => {
  const clean = (tab ?? '').replace(/^\/+|\/+$/g, '').toLowerCase()
  return !clean || clean === 'portfolio' ? WALLET : `${DEFI}/${clean}`
}

/** Hanzo Mail at `/mail` or `/mail/<at>`. */
export const mail = (at?: string): string => {
  const clean = (at ?? '').replace(/^\/+|\/+$/g, '')
  return clean ? `${MAIL}/${clean}` : MAIL
}

/** Hanzo Dataroom at `/dataroom` or `/dataroom/<at>`. */
export const dataroom = (at?: string): string => {
  const clean = (at ?? '').replace(/^\/+|\/+$/g, '')
  return clean ? `${DATAROOM}/${clean}` : DATAROOM
}

/** Hanzo eSign at `/esign` or `/esign/<at>`. */
export const esign = (at?: string): string => {
  const clean = (at ?? '').replace(/^\/+|\/+$/g, '')
  return clean ? `${ESIGN}/${clean}` : ESIGN
}

/** Hanzo CapTable at `/captable` or `/captable/<at>`. */
export const captable = (at?: string): string => {
  const clean = (at ?? '').replace(/^\/+|\/+$/g, '')
  return clean ? `${CAPTABLE}/${clean}` : CAPTABLE
}

/** Learn (Hanzo University) at `/learn` or `/learn/<slug>`. */
export const learn = (slug?: string): string => {
  const clean = (slug ?? '').replace(/^\/+|\/+$/g, '')
  return clean ? `${LEARN}/${clean}` : LEARN
}

export const CYBER_SUBROUTES = ['overview', 'graph', 'findings', 'approvals', 'traffic', 'attack', 'coa', 'hardening'] as const
export type CyberSubroute = (typeof CYBER_SUBROUTES)[number]

/** Cyber at `/cyber` (`overview`) or `/cyber/<tab>`. */
export const cyber = (at?: string): string => {
  const clean = (at ?? '').replace(/^\/+|\/+$/g, '')
  return !clean || clean === 'overview' ? CYBER : `${CYBER}/${clean}`
}

export const SCIENCE_SUBROUTES = ['overview', 'studies', 'models', 'serving', 'autonomy', 'machines', 'schedules', 'evolution'] as const
export type ScienceSubroute = (typeof SCIENCE_SUBROUTES)[number]

/** Science at `/science` (`overview`) or `/science/<tab>`. */
export const science = (at?: string): string => {
  const clean = (at ?? '').replace(/^\/+|\/+$/g, '')
  return !clean || clean === 'overview' ? SCIENCE : `${SCIENCE}/${clean}`
}

export const MEMORY_SUBROUTES = ['discover', 'mounted', 'create', 'test', 'research'] as const
export type MemorySubroute = (typeof MEMORY_SUBROUTES)[number]

/** Memory Studio at `/memory` (`discover`) or `/memory/<tab>`. */
export const memory = (at?: string): string => {
  const clean = (at ?? '').replace(/^\/+|\/+$/g, '')
  return !clean || clean === 'discover' ? MEMORY : `${MEMORY}/${clean}`
}

/**
 * Library: everything a person made across Chat, Studio and Dev, at hanzo.ai/library.
 */
export const LIBRARY = '/library'

/**
 * The apps in beta that stand inside the app (lib/hosted): /apps/<id>, one
 * pane for all of them, each the live host of the standalone app in a frame.
 */
export const HOSTED = '/apps'

/** The address of one hosted app, and the page inside it (`at`, a path on its own host) when it is on one. */
export const hosted = (id: string, at?: string): string => `${HOSTED}/${id}${at ? `?at=${encodeURIComponent(at)}` : ''}`

/** Whether `id` is an app in beta that draws inside the app. */
const inside = (id: string): boolean => BETAS.some((b) => b.id === id && b.embed !== undefined)

/** Design at an address of its own (@hanzo/studio `route`): '' is New, /design. */
export const design = (at: string): string => (at ? `${DESIGN}/${at.replace(/^\/+/, '')}` : DESIGN)
/** Studio at an address of its own (@hanzo/studio `route`): '' is New, /studio. */
export const studio = (at: string): string => (at ? `${STUDIO}/${at.replace(/^\/+/, '')}` : STUDIO)
/** Flow at an address of its own (`FlowPane`): '' is New, /flow. */
export const flow = (at: string): string => (at ? `${FLOW}/${at.replace(/^\/+/, '')}` : FLOW)

/** Chat on a conversation, or Chat itself for a new one (`chat`: `/` on the app's host). */
export const talk = (id?: string | null): string => (id ? `${CHAT}/${encodeURIComponent(id)}` : chat())

/**
 * Settings, and every page under it: the person's and the organization's, the
 * host's own pages beside the app (hanzo.ai's app/(app)/settings), served
 * wherever the app is.
 */
export const SETTINGS = '/settings'

/** The organization's settings. */
const ORGANIZATION = `${SETTINGS}/organization`

/** Settings' pages, by the name a surface asks for each: General at /settings, the organization's under it. */
const PAGES: Readonly<Record<string, string>> = {
  general: SETTINGS,
  organization: ORGANIZATION,
  members: `${ORGANIZATION}/members`,
  billing: `${ORGANIZATION}/billing`,
  usage: `${ORGANIZATION}/usage`,
  keys: `${ORGANIZATION}/keys`,
}

/** Whether a section of Settings (a builder section, or what `showSettings` asks for) has a page of its own. */
export const paged = (section: string): boolean => Object.hasOwn(PAGES, section)

/** The Settings page a section names; one with no page of its own opens General, /settings. */
export const settings = (section?: string | null): string => (section && paged(section) ? PAGES[section] : SETTINGS)

/** A chat thread path accidentally passed without /dev (e.g. `chat/t-…` or `/chat/t-…`). */
const CHAT_THREAD_SLUG = /^\/?chat\/(t-[^/]+)$/

/** Misrouted chat thread URL under /dev/projects/chat/t-…: never a Dev repo slug. */
const MISROUTED_CHAT = /^\/dev\/projects\/chat\/(t-[^/]+)$/

/**
 * The app's address for a builder address (`route` in @hanzo/build): Dev's
 * path, '' New at /dev, and what is not an address New too. A section of the
 * builder's Settings is the Settings page that answers for it (`settings`),
 * never a path under /dev. Machines and Environments, which the builder files
 * under Settings and writes as places of their own (/machines, /environments),
 * stay Dev's.
 *
 * A chat address (`/chat`, `/chat/<id>`, or `chat/t-<id>`) is never wrapped
 * under `/dev/projects/…` as a repository slug.
 */
export function app(at: string): string {
  const clean = at.replace(/\/+$/, '') || (at.startsWith('/') ? '/' : '')
  if (clean === CHAT || clean.startsWith(`${CHAT}/`)) return clean
  const thread = CHAT_THREAD_SLUG.exec(clean)
  if (thread) return `${CHAT}/${thread[1]}`
  const r = route(at)
  const to = href(r)
  if (to === '/artifacts' || to.startsWith('/artifacts/')) return `${LIBRARY}${to.slice('/artifacts'.length)}`
  return r.kind === 'settings' && (to === SETTINGS || to.startsWith(`${SETTINGS}/`)) ? settings(r.section) : DEV + to
}

/** A place in the app: Home (Pulse), Inbox (and `/approvals`), Activity, Briefing, Schedule, Chat, Dev, Design, Studio, Flow, etc. */
export type Place =
  | { mode: 'home' }
  | { mode: 'inbox'; focus?: InboxFocus; itemId?: string }
  | { mode: 'activity' }
  | { mode: 'briefing' }
  | { mode: 'schedule' }
  | { mode: 'chat'; thread: string | null }
  | { mode: 'dev'; at: string }
  | { mode: 'design'; at: string }
  | { mode: 'studio'; at: string }
  | { mode: 'flow'; at: string }
  | { mode: 'tabs' }
  | { mode: 'research'; tab?: ScienceSubroute }
  | { mode: 'memory'; tab?: MemorySubroute }
  | { mode: 'cyber'; tab?: CyberSubroute }
  | { mode: 'learn'; slug: string | null }
  | { mode: 'mail'; at: string }
  | { mode: 'dataroom'; at: string }
  | { mode: 'esign'; at: string }
  | { mode: 'captable'; at: string }
  | { mode: 'defi'; tab?: DefiSubroute }
  | { mode: 'beta'; app?: string }
  | { mode: 'hosted'; id: string }
  /** A registered App Mod (@hanzo/mod `registerMod`) at its own path; `at` is the address under it. */
  | { mode: 'mod'; id: string; at: string }

/** /chat/shared is a page of its own, where a chat shared by link is read (lib/share.ts). */
const SHARED = 'shared'

/** The place a path names, or null when it names none of the app's. */
export function place(pathname: string): Place | null {
  const p = pathname.replace(/\/+$/, '') || '/'
  if (p === HOME || p === HOME_ALIAS) return { mode: 'home' }
  if (p === INBOX || p.startsWith(`${INBOX}/`)) {
    const rest = p.startsWith(`${INBOX}/`) ? p.slice(INBOX.length + 1).toLowerCase() : ''
    if (!rest) return { mode: 'inbox' }
    if (rest === 'approvals') return { mode: 'inbox', focus: 'decisions' }
    if (rest === 'decisions' || rest === 'todos' || rest === 'reads') return { mode: 'inbox', focus: rest }
    return { mode: 'inbox' }
  }
  if (p === APPROVALS || p.startsWith(`${APPROVALS}/`)) {
    const rawId = p.startsWith(`${APPROVALS}/`) ? p.slice(APPROVALS.length + 1) : ''
    if (!rawId) return { mode: 'inbox', focus: 'decisions' }
    try {
      return { mode: 'inbox', focus: 'decisions', itemId: decodeURIComponent(rawId) }
    } catch {
      return { mode: 'inbox', focus: 'decisions', itemId: rawId }
    }
  }
  if (p === ACTIVITY || p.startsWith(`${ACTIVITY}/`)) return { mode: 'activity' }
  if (p === BRIEFING || p.startsWith(`${BRIEFING}/`)) return { mode: 'briefing' }
  if (p === SCHEDULE || p.startsWith(`${SCHEDULE}/`)) return { mode: 'schedule' }
  if (p === CHAT) return { mode: 'chat', thread: null }
  const misrouted = MISROUTED_CHAT.exec(p)
  if (misrouted) {
    try {
      return { mode: 'chat', thread: decodeURIComponent(misrouted[1]) }
    } catch {
      return { mode: 'chat', thread: null }
    }
  }
  if (p === DEV || p.startsWith(`${DEV}/`)) return { mode: 'dev', at: path(parse(p.slice(DEV.length))) }
  // Design and Studio old Library routes still open the app's one Library.
  if (p === `${DESIGN}/library` || p === `${STUDIO}/library`) return { mode: 'dev', at: '-/artifacts' }
  if (p === STUDIO || p.startsWith(`${STUDIO}/`)) return { mode: 'studio', at: p.slice(STUDIO.length + 1) }
  if (p === DESIGN || p.startsWith(`${DESIGN}/`)) return { mode: 'design', at: p.slice(DESIGN.length + 1) }
  if (p === FLOW || p.startsWith(`${FLOW}/`)) return { mode: 'flow', at: p.slice(FLOW.length + 1) }
  if (p === TERMINALS || p === '/terminal' || p === '/terminals') return { mode: 'tabs' }
  const lower = p.toLowerCase()
  if (lower === '/zoo' || lower.startsWith('/zoo/') || lower === '/models' || lower.startsWith('/models/')) {
    return { mode: 'research', tab: 'models' }
  }
  if (p === RESEARCH || p.startsWith(`${RESEARCH}/`) || p === SCIENCE || p.startsWith(`${SCIENCE}/`)) {
    const rest = p.startsWith(`${SCIENCE}/`)
      ? p.slice(SCIENCE.length + 1)
      : p.startsWith(`${RESEARCH}/`)
        ? p.slice(RESEARCH.length + 1)
        : ''
    const sub = rest.split('/')[0]?.toLowerCase() ?? ''
    if (sub === 'experiments') return { mode: 'research', tab: 'studies' }
    if ((SCIENCE_SUBROUTES as readonly string[]).includes(sub)) {
      return sub === 'overview' ? { mode: 'research' } : { mode: 'research', tab: sub as ScienceSubroute }
    }
    return { mode: 'research' }
  }
  if (p === MEMORY || p.startsWith(`${MEMORY}/`)) {
    const rest = p.startsWith(`${MEMORY}/`) ? p.slice(MEMORY.length + 1) : ''
    const sub = rest.split('/')[0]?.toLowerCase() ?? ''
    if ((MEMORY_SUBROUTES as readonly string[]).includes(sub)) {
      return sub === 'discover' ? { mode: 'memory' } : { mode: 'memory', tab: sub as MemorySubroute }
    }
    return { mode: 'memory' }
  }
  if (p === CYBER || p.startsWith(`${CYBER}/`)) {
    const rest = p.startsWith(`${CYBER}/`) ? p.slice(CYBER.length + 1) : ''
    const sub = rest.split('/')[0]?.toLowerCase() ?? ''
    if ((CYBER_SUBROUTES as readonly string[]).includes(sub)) {
      return sub === 'overview' ? { mode: 'cyber' } : { mode: 'cyber', tab: sub as CyberSubroute }
    }
    return { mode: 'cyber' }
  }
  if (p === LEARN || p.startsWith(`${LEARN}/`)) {
    const rest = p.startsWith(`${LEARN}/`) ? p.slice(LEARN.length + 1) : ''
    const rawSlug = rest.split('/')[0] ?? ''
    if (!rawSlug) return { mode: 'learn', slug: null }
    try {
      return { mode: 'learn', slug: decodeURIComponent(rawSlug).toLowerCase() }
    } catch {
      return { mode: 'learn', slug: rawSlug.toLowerCase() }
    }
  }
  if (p === MAIL || p.startsWith(`${MAIL}/`)) {
    return { mode: 'mail', at: p.startsWith(`${MAIL}/`) ? p.slice(MAIL.length + 1) : '' }
  }
  if (p === DATAROOM || p.startsWith(`${DATAROOM}/`)) {
    return { mode: 'dataroom', at: p.startsWith(`${DATAROOM}/`) ? p.slice(DATAROOM.length + 1) : '' }
  }
  if (p === ESIGN || p.startsWith(`${ESIGN}/`)) {
    return { mode: 'esign', at: p.startsWith(`${ESIGN}/`) ? p.slice(ESIGN.length + 1) : '' }
  }
  if (p === SIGN || p.startsWith(`${SIGN}/`)) {
    return { mode: 'esign', at: p.startsWith(`${SIGN}/`) ? p.slice(SIGN.length + 1) : '' }
  }
  if (p === CAPTABLE || p.startsWith(`${CAPTABLE}/`)) {
    return { mode: 'captable', at: p.startsWith(`${CAPTABLE}/`) ? p.slice(CAPTABLE.length + 1) : '' }
  }
  if (p === WALLET || p.startsWith(`${WALLET}/`) || p === DEFI || p.startsWith(`${DEFI}/`)) {
    const rest = p.startsWith(`${DEFI}/`)
      ? p.slice(DEFI.length + 1)
      : p.startsWith(`${WALLET}/`)
        ? p.slice(WALLET.length + 1)
        : ''
    const sub = rest.split('/')[0]?.toLowerCase() ?? ''
    if ((DEFI_SUBROUTES as readonly string[]).includes(sub)) {
      return sub === 'portfolio' ? { mode: 'defi' } : { mode: 'defi', tab: sub as DefiSubroute }
    }
    return { mode: 'defi' }
  }
  if (p === BETA) return { mode: 'beta' }
  if (p === LIBRARY || p.startsWith(`${LIBRARY}/`)) {
    const rest = p.slice(LIBRARY.length)
    const r = parse(`/artifacts${rest}`)
    if (r.kind === 'screen' && r.screen === 'artifacts') return { mode: 'dev', at: path(r) }
    if (!rest) return { mode: 'dev', at: '-/artifacts' }
    return null
  }
  if (p.startsWith(`${HOSTED}/`)) {
    const id = p.slice(HOSTED.length + 1)
    return inside(id) ? { mode: 'hosted', id } : null
  }
  if (!p.startsWith(`${CHAT}/`)) {
    // Canonical 99-app beta slugs (`/<id>`, e.g. `/docs`, `/sheets`, `/maps`) open
    // focused inside the /beta progressive unlock workspace without 404ing.
    const slug = p.slice(1).toLowerCase()
    if (slug && !slug.includes('/') && BETA_APP_IDS.has(slug)) {
      return { mode: 'beta', app: slug }
    }
    // A registered App Mod: after every place of the shell's own, the beta slugs included, so none can shadow one.
    const modded = modAt(p)
    return modded ? { mode: 'mod', id: modded.mod.id, at: modded.at } : null
  }
  const id = p.slice(CHAT.length + 1)
  if (id.includes('/') || id === SHARED) return null
  try {
    return { mode: 'chat', thread: decodeURIComponent(id) }
  } catch {
    return null
  }
}

/** An address as analytics counts it: a record folded to its kind, so every conversation is one page. */
export function page(pathname: string): string {
  const at = place(pathname)
  if (!at) return pathname
  if (at.mode === 'home') return HOME
  if (at.mode === 'inbox') {
    const clean = pathname.replace(/\/+$/, '') || '/'
    if (clean === APPROVALS || clean.startsWith(`${APPROVALS}/`)) return at.itemId ? `${APPROVALS}/:id` : APPROVALS
    return at.focus && at.focus !== 'all' ? `${INBOX}/${at.focus}` : INBOX
  }
  if (at.mode === 'activity') return ACTIVITY
  if (at.mode === 'briefing') return BRIEFING
  if (at.mode === 'schedule') return SCHEDULE
  if (at.mode === 'chat') return at.thread ? `${CHAT}/:id` : CHAT
  if (at.mode === 'tabs') return TERMINALS
  if (at.mode === 'research') return at.tab ? `${SCIENCE}/${at.tab}` : RESEARCH
  if (at.mode === 'memory') return at.tab ? `${MEMORY}/${at.tab}` : MEMORY
  if (at.mode === 'cyber') return at.tab ? `${CYBER}/${at.tab}` : CYBER
  if (at.mode === 'learn') return at.slug ? `${LEARN}/:slug` : LEARN
  if (at.mode === 'mail') return MAIL
  if (at.mode === 'dataroom') return DATAROOM
  if (at.mode === 'esign') return ESIGN
  if (at.mode === 'captable') return CAPTABLE
  if (at.mode === 'defi') return at.tab ? `${DEFI}/${at.tab}` : WALLET
  if (at.mode === 'design') return DESIGN
  if (at.mode === 'studio') return STUDIO
  if (at.mode === 'flow') return FLOW
  if (at.mode === 'beta') return at.app ? `/${at.app}` : BETA
  if (at.mode === 'hosted') return `${HOSTED}/:id`
  if (at.mode === 'mod') return findMod(at.id)?.path ?? pathname
  const r = route(at.at)
  if (r.kind === 'run') return `${DEV}/run/:id`
  if (r.kind === 'repo') return `${DEV}/projects/:org/:repo`
  if (r.kind === 'project') return `${DEV}/projects/:slug`
  if (r.kind === 'automation' && r.id !== 'new') return `${DEV}/automations/:id`
  const to = href(r)
  if (to === '/artifacts' || to.startsWith('/artifacts/')) return `${LIBRARY}${to.slice('/artifacts'.length)}`
  return DEV + to
}

/** A repository on the forge, `<org>/<name>`. */
const REPO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/**
 * Dev opened on one run, repository or site, from anywhere: every "Try Hanzo
 * Dev" link, the rail's Dev, the console's "open in the builder". It signs a
 * stranger in on the way (app/(app)/dev/_door.tsx), and is reached through
 * `site()`: here on hanzo.ai, across to hanzo.ai from hanzo.team. Only a value
 * that is exactly a session id, a repository or a site's slug is carried;
 * anything else opens /dev itself, so no caller can make this name another
 * address.
 */
export const dev = (ref?: string | null): string =>
  site(app(ref && !CHAT_THREAD_SLUG.test(ref) && (SESSION.test(ref) || REPO.test(ref) || SLUG.test(ref)) ? ref : ''))

/**
 * Move the app to an address of this page: a history entry, or in place of this
 * one. No document load and no route change — the Next router folds a native
 * history entry into `usePathname`, so the app follows the path it reads.
 */
export function go(address: string, replace = false): void {
  if (`${window.location.pathname}${window.location.search}` === address) return
  if (replace) window.history.replaceState(null, '', address)
  else window.history.pushState(null, '', address)
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    const ev = typeof PopStateEvent !== 'undefined' ? new PopStateEvent('popstate') : typeof Event !== 'undefined' ? new Event('popstate') : null
    if (ev) window.dispatchEvent(ev)
  }
}

/** The host's router, as far as moving to a page goes (`useHost().router`). */
interface Router {
  push(href: string): void
  replace(href: string): void
}

/**
 * Move to an address of this site: one of the app's (`place`) by `go`, which
 * the app follows; any other page — Settings — through the host's router, which
 * draws that page. A history entry, or in place of this one.
 */
export function visit(router: Router, address: string, replace = false): void {
  if (place(address.split(/[?#]/)[0])) go(address, replace)
  else if (replace) router.replace(address)
  else router.push(address)
}

/**
 * Where a plugin picked outside Dev moves the app (@hanzo/build `Composer.go`):
 * an address on another origin opens in a tab of its own, and anything else is a
 * path of the builder's (a run's id, a project, a Customize tab), so it is Dev's
 * address under `app`.
 */
export function follow(href: string): void {
  if (/^https?:/.test(href)) window.open(href, '_blank', 'noopener,noreferrer')
  else go(app(href))
}

/** Where this browser keeps the mode its reader was last in. */
const MODE = 'hanzo.app.mode'

/** Keep the mode the reader is in, for `resume`. */
export function remember(mode: Place['mode']): void {
  try {
    window.localStorage.setItem(MODE, mode)
  } catch {
    /* no store: `/` opens Chat */
  }
}

/** Where a member resumes: the mode they were last in, Home (`/`) when none is kept. */
export function resume(): string {
  try {
    const kept = window.localStorage.getItem(MODE)
    return kept === 'home'
      ? HOME
      : kept === 'inbox'
        ? INBOX
        : kept === 'mail'
          ? MAIL
          : kept === 'activity'
            ? ACTIVITY
            : kept === 'briefing'
              ? BRIEFING
              : kept === 'schedule'
                ? SCHEDULE
                : kept === 'chat'
                  ? chat()
                  : kept === 'dev'
                    ? DEV
                    : kept === 'studio'
                      ? STUDIO
                      : kept === 'design'
                        ? DESIGN
                        : kept === 'flow'
                          ? FLOW
                          : kept === 'learn'
                            ? LEARN
                            : kept === 'tabs'
                              ? TERMINALS
                              : kept === 'research' || kept === 'science'
                                ? SCIENCE
                                : kept === 'memory'
                                  ? MEMORY
                                  : kept === 'defi' || kept === 'wallet'
                                    ? WALLET
                                    : HOME
  } catch {
    return HOME
  }
}

/** The routes under app/(app) the apex keeps: Home + Inbox (Pulse), Chat, and Dev. */
const KEPT = new Set(['/', '/home', '/inbox', '/approvals', '/activity', '/briefing', '/schedule', '/chat', '/chat/shared', '/dev'])

/**
 * The workspace's apps: every route under app/(app) the apex does not keep.
 *
 * Derived from the routes hanzo.ai keeps under app/(app) (routes.json), so an
 * app added there lives on hanzo.team unless the apex names it above.
 */
export const APPS: readonly string[] = ROUTES.filter(
  (path) => !KEPT.has(path) && path !== SETTINGS && !path.startsWith(`${SETTINGS}/`),
)

/** The app's host, where it is served and signs people in, and the workspace's apps are not. hanzo.ai is the signed-out site. */
export const APEX: readonly string[] = ['hanzo.app']

/** Whether a host is the apex. */
export const apex = (hostname: string): boolean => APEX.includes(hostname)

/** Whether a host is the workspace's own, where every app asks for a paid plan. */
export const team = (hostname: string): boolean => hostname === 'hanzo.team' || hostname === 'www.hanzo.team'

/** Whether an address on this export, query and all, opens one of the workspace's apps, which leave the apex. */
export function leaves(address: string): boolean {
  const path = address.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  return APPS.includes(path)
}

export { APPS as ROOMS, leaves as room }

/**
 * Where an address belongs when it is asked for on `hostname`: on a `guest`
 * host, the same address on hanzo.app, the app's host, because every app signs
 * in and a guest host cannot; on the apex, the same app and query on the
 * workspace; otherwise null. Home is the workspace's root, so /home?channel=x
 * lands on /?channel=x.
 */
export const away = (hostname: string, address: string): string | null => {
  if (guest(hostname)) return HOST + address
  if (!apex(hostname) || !leaves(address)) return null
  const home = address.match(/^\/home\/?(?=[?#]|$)/)
  return home ? `${WORKSPACE}/${address.slice(home[0].length)}` : `${WORKSPACE}${address}`
}

/**
 * Where Hanzo signs in: hanzo.ai's own page. The app's host, hanzo.app, keeps
 * its session and visits it (`VISITS`): it leaves with its own authorize
 * request, hanzo.ai's page finishes it, and the code comes back to hanzo.app.
 */
export const SIGNIN = 'https://hanzo.ai'

/** Whether a host is the one Hanzo signs in on. */
export const signs = (hostname: string): boolean => hostname === 'hanzo.ai' || hostname === 'www.hanzo.ai'

/** The app's own host. Chat is its root. */
export const HOST = 'https://hanzo.app'

/** The Hanzo App, to get: the page with Download, Install CLI and Open in web, this export's /app. */
export const GET = `${HOST}/app`

/**
 * The app, opened from another host: Chat, at hanzo.app's root. A reader who is
 * signed out signs in on hanzo.ai's page and lands back in it.
 */
export const WEB = `${HOST}/`

/**
 * Whether a host serves this export and signs nobody in: every `<slug>.hanzo.app`
 * alias the Sites plane serves it at, and hanzo.chat, whose root is /forward.
 * `<slug>.hanzo.app` is a namespace customers publish into and hanzo.chat is
 * only an address for the chat, so no sign-in runs under either: every address
 * is the same address on hanzo.app.
 */
export const guest = (hostname: string): boolean => hostname.endsWith('.hanzo.app') || hostname === 'hanzo.chat'

/** The devnet's hosts are one label under hanzo.ai ending in `-dev`: app-dev, api-dev, id-dev. */
const DEVNET = '-dev.hanzo.ai'

/**
 * Whether a host is the devnet's: its production twin with `-dev` on the one
 * label under hanzo.ai (app-dev.hanzo.ai, api-dev.hanzo.ai, id-dev.hanzo.ai). A
 * deeper name (a.b-dev.hanzo.ai) is not one, and neither is a name that only
 * contains the suffix (app-dev.hanzo.ai.example.com). dev.hanzo.ai is not one
 * either: it is hanzo.ai/dev's old address and redirects there.
 */
export function devnet(hostname: string): boolean {
  // A fully qualified name (app-dev.hanzo.ai.) is the same host.
  const host = hostname.endsWith('.') ? hostname.slice(0, -1) : hostname
  if (!host.endsWith(DEVNET)) return false
  const label = host.slice(0, -'.hanzo.ai'.length)
  return label.length > '-dev'.length && !label.includes('.')
}

/**
 * The hosts that answer IAM's sign-in and sign-out calls on their own origin:
 * hanzo.ai, where Hanzo signs in (universe static-sites `hanzo-ai`'s /v1/iam
 * routes), hanzo.app (its /v1 is the cloud API, hanzo-domains `v1-hanzo-app`),
 * testnet's test.hanzo.ai, and the dev server's /v1 proxy.
 */
const ANSWERS = new Set(['hanzo.ai', 'www.hanzo.ai', ...APEX, 'test.hanzo.ai', 'localhost', '127.0.0.1'])

/**
 * The hosts this export is served on that keep a session of their own and sign
 * in on hanzo.ai: a person signed out there is sent to hanzo.ai/login carrying
 * the host's OWN authorize request (its callback, its PKCE challenge), which
 * hanzo.ai's page finishes, and the code comes back to the host's
 * /auth/callback. One sign-in page for Hanzo, and nobody types a credential on
 * these hosts. hanzo.app, the app's own host, is one.
 */
const VISITS = new Set([...APEX, 'cloud.hanzo.ai', 'hanzo.bot', 'bot.hanzo.ai'])

/** Whether a host signs in on hanzo.ai with its own request (`VISITS`). */
export const visits = (hostname: string): boolean => VISITS.has(hostname)

/**
 * Whether a host answers IAM's sign-in and sign-out calls on its own origin, so
 * a page there signs in without leaving it. Every devnet host does: app-dev's
 * /v1 is the devnet cloud, whose IAM is the devnet's own (universe hanzo-devnet
 * cloud.yaml).
 */
export const answers = (hostname: string): boolean => ANSWERS.has(hostname) || devnet(hostname)
