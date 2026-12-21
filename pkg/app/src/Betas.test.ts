// @vitest-environment happy-dom
// @vitest-environment-options {"url":"https://hanzo.ai/"}
// A DOM at a production origin: on a developer's own machine every app opens, which is not what is under test.
import { createElement, type ReactNode } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  BETA_APP_IDS,
  CATALOG,
  CATALOG_SUITES,
  LIVE_APP_IDS,
  catalogAlias,
  catalogApp,
  catalogAppForRoute,
  catalogLaunchUrl,
} from './lib/catalog'
import { page, place } from './lib/host'

const state = vi.hoisted(() => ({ token: 't1', events: [] as Array<{ name: string; params: Record<string, unknown> }> }))

// The drawing libraries are not under test and do not load outside a bundler: each
// element draws its children and keeps its data-* marks, which is what is read.
const draw = ({ children, onPress, ...props }: { children?: ReactNode; onPress?: () => void } & Record<string, unknown>) =>
  createElement('div', { ...Object.fromEntries(Object.entries(props).filter(([k]) => k.startsWith('data-'))), ...(onPress ? { onClick: onPress } : {}) }, children)
const press = ({ children, onPress, disabled, ...props }: { children?: ReactNode; onPress?: (e?: unknown) => void; disabled?: boolean } & Record<string, unknown>) =>
  createElement('button', { ...Object.fromEntries(Object.entries(props).filter(([k]) => k.startsWith('data-'))), disabled: Boolean(disabled), onClick: onPress }, children)
const input = ({ value, onChangeText, placeholder, ...props }: { value?: string; onChangeText?: (v: string) => void; placeholder?: string } & Record<string, unknown>) =>
  createElement('input', {
    ...Object.fromEntries(Object.entries(props).filter(([k]) => k.startsWith('data-'))),
    value: value ?? '',
    placeholder,
    onChange: (e: { target: { value: string } }) => onChangeText?.(e.target.value),
  })
const progress = ({ value, ...props }: { value?: number | null } & Record<string, unknown>) =>
  createElement('div', { ...Object.fromEntries(Object.entries(props).filter(([k]) => k.startsWith('data-'))), 'data-progress': String(value ?? 0) })

vi.mock('@hanzo/ui', () => ({
  Button: press,
  Dialog: draw,
  DialogContent: draw,
  DialogTitle: draw,
  Input: input,
  Progress: progress,
  Text: draw,
  XStack: draw,
  YStack: draw,
}))
vi.mock('lucide-react', () => ({
  AppWindow: () => null,
  ArrowUpRight: () => null,
  Bot: () => null,
  Check: () => null,
  Clock: () => null,
  Cloud: () => null,
  Compass: () => null,
  Copy: () => null,
  Cpu: () => null,
  FlaskConical: () => null,
  GitBranch: () => null,
  Globe: () => null,
  Laptop: () => null,
  Lightbulb: () => null,
  Lock: () => null,
  Network: () => null,
  Search: () => null,
  ShieldCheck: () => null,
  Sparkles: () => null,
  Unlock: () => null,
  Users: () => null,
}))
vi.mock('@hanzo/iam/react', () => ({ useIam: () => ({ accessToken: state.token }) }))
vi.mock('./lib/api', () => ({ api: () => 'https://api.test' }))
vi.mock('./lib/tags', () => ({
  track: (name: string, params: Record<string, unknown> = {}) => {
    state.events.push({ name, params })
  },
}))
// A reader who is not Hanzo's own: no home org, no orgs, no name. `hanzoAdmin()` reads all
// three, and a Hanzo admin has every beta open, which is not what these tests ask about.
vi.mock('./lib/session', () => ({
  bearer: () => state.token,
  scope: () => ({ Authorization: `Bearer ${state.token}` }),
  superAdmin: () => false,
  home: () => null,
  org: () => null,
  orgs: () => [],
  named: () => null,
}))

/** The cloud, as these routes answer: switches, legacy or progressive beta state, and opt-ins. */
const cloud = (
  flags: Record<string, boolean>,
  opted: { on: boolean; blocked: boolean; public: string[] },
  betaPayload: Record<string, unknown> = { betas: ['crm'] },
  mutations?: {
    apply?: (body: unknown) => Record<string, unknown>
    unlock?: (body: { appIds: string[] }) => Record<string, unknown>
    complete?: (body: { appId: string; completed?: boolean }) => Record<string, unknown>
  },
) => {
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const fn = vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    const path = new URL(url).pathname
    const body = init?.body ? JSON.parse(init.body) : undefined
    calls.push({ method, path, body })
    if (path === '/v1/flag/platform') return { ok: true, status: 200, json: async () => ({ flags }) }
    if (path === '/v1/flag/optin') return { ok: true, status: 200, json: async () => opted }
    if (path === '/v1/marketing/beta' && method === 'GET') return { ok: true, status: 200, json: async () => betaPayload }
    if (path === '/v1/marketing/beta/apply' && method === 'POST') {
      const json = mutations?.apply ? mutations.apply(body) : { status: 'pending', queuePosition: 42 }
      return { ok: true, status: 200, json: async () => json }
    }
    if (path === '/v1/marketing/beta/unlock' && method === 'POST') {
      const json = mutations?.unlock ? mutations.unlock(body) : { status: 'admitted', unlocked: body.appIds, availableSlots: 0 }
      return { ok: true, status: 200, json: async () => json }
    }
    if (path === '/v1/marketing/beta/complete' && method === 'POST') {
      const json = mutations?.complete ? mutations.complete(body) : { completed: body.completed ? [body.appId] : [] }
      return { ok: true, status: 200, json: async () => json }
    }
    return { ok: true, status: 200, json: async () => ({}) }
  })
  return { fn, calls }
}

const row = (id: string) => document.querySelector(`[data-beta="${id}"]`)?.textContent ?? ''

async function draws(go?: (href: string) => void) {
  const { BetasList } = await import('./Betas')
  const at = document.createElement('div')
  document.body.append(at)
  const root = createRoot(at)
  await act(async () => root.render(createElement(BetasList, { go })))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
  return async () => {
    await act(async () => root.unmount())
    at.remove()
  }
}

async function drawsPane(props: { go?: (href: string) => void; app?: string } = {}) {
  const { BetasPane, resetBetasCache } = await import('./Betas')
  resetBetasCache()
  const at = document.createElement('div')
  document.body.append(at)
  const root = createRoot(at)
  await act(async () => root.render(createElement(BetasPane, props)))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
  return async () => {
    await act(async () => root.unmount())
    at.remove()
  }
}

afterEach(() => {
  state.events.length = 0
  vi.unstubAllGlobals()
})

describe('the Betas list', () => {
  test('a public beta reads as one, is in for an opted-in reader the cloud opened it to, and a private one keeps Request access', async () => {
    state.token = 't1'
    vi.stubGlobal('fetch', cloud({ 'beta.koma': true }, { on: true, blocked: false, public: ['koma', 'iro'] }).fn)
    const done = await draws()
    expect(row('koma')).toContain('Public beta')
    expect(row('koma')).toContain('You’re in')
    // Public, but the cloud has not opened it for this reader: how to turn it on, never a request.
    expect(row('iro')).toContain('Public beta')
    expect(row('iro')).toContain('Turn on experimental features in Settings')
    expect(row('iro')).not.toContain('Request access')
    expect(row('crm')).toContain('Requested')
    expect(row('erp')).toContain('Request access')
    expect(row('erp')).not.toContain('Public beta')
    await done()
  })

  test('an organization that turned experimental features off is said so on a public beta', async () => {
    state.token = 't2'
    vi.stubGlobal('fetch', cloud({}, { on: false, blocked: true, public: ['mori'] }).fn)
    const done = await draws()
    expect(row('mori')).toContain('Public beta')
    expect(row('mori')).toContain('Turned off by your organization')
    await done()
  })
})

describe('opening an app from the list', () => {
  test('one that draws inside the app opens there, at /apps/<id>; any other at its own host', async () => {
    state.token = 't3'
    vi.stubGlobal('fetch', cloud({ 'beta.crm': true, 'beta.finance': true }, { on: false, blocked: false, public: [] }).fn)
    const went: string[] = []
    const done = await draws((href) => went.push(href))
    for (const id of ['crm', 'finance']) await act(async () => void (document.querySelector(`[data-beta="${id}"] [data-slot="beta-open"]`) as HTMLElement).click())
    expect(went).toEqual(['/apps/crm', 'https://finance.hanzo.ai'])
    await done()
  })
})

describe('canonical app catalog (HIP-1418)', () => {
  const CANONICAL_IDS = [
    'chat', 'bot', 'agents', 'models', 'memory', 'search', 'knowledge', 'voice', 'translate',
    'docs', 'sheets', 'slides', 'pdf', 'notes', 'whiteboard', 'forms', 'publish', 'reader',
    'mail', 'calendar', 'contacts', 'tasks', 'drive', 'browser', 'passwords', 'journal', 'budget',
    'studio', 'design', 'image', 'photo', 'vector', 'draw', 'brand', 'fonts', 'assets',
    'film', 'effects', 'clips', 'sound', 'dj', 'animate', 'podcast', 'stream', 'transcribe',
    'dev', 'editor', 'terminal', 'git', 'api', 'database', 'notebook', 'deploy', 'cloud',
    'flow', 'auto', 'jobs', 'integrations', 'mods', 'builder', 'monitor', 'approvals', 'scheduler',
    'crm', 'commerce', 'pos', 'marketing', 'campaigns', 'social', 'support', 'booking', 'sales',
    'team', 'projects', 'hr', 'recruit', 'legal', 'sign', 'company', 'captable', 'fundraise',
    'accounting', 'finance', 'billing', 'payments', 'treasury', 'insights', 'erp', 'supply', 'data',
    'research', 'science', 'train', 'eval', '3d', 'cad', 'games', 'simulate', 'maps',
  ]

  test('carries canonical apps with unique IDs, valid suites, HIPs, URLs and issues', () => {
    expect(CATALOG.length).toBeGreaterThan(0)
    expect(CATALOG.map((a) => a.id)).toEqual(CANONICAL_IDS)
    expect(new Set(CATALOG.map((a) => a.id)).size).toBe(CATALOG.length)
    expect(CATALOG_SUITES.length).toBeGreaterThan(0)
    for (const suite of CATALOG_SUITES) {
      expect(CATALOG.filter((a) => a.suite === suite).length).toBeGreaterThan(0)
    }
    for (let i = 0; i < CATALOG.length; i++) {
      const a = CATALOG[i]!
      expect(a.number).toBe(i + 1)
      expect(a.route).toBe(`/${a.id}`)
      expect(a.appUrl).toBe(`https://hanzo.app/${a.id}`)
      expect(a.siteUrl).toBe(`https://hanzo.ai/${a.id}`)
      expect(a.issueUrl).toBe(`https://github.com/hanzo-inc/app/issues/${588 + a.number}`)
      expect(a.hip).toMatch(/^HIP-\d{4}$/)
      expect(['live', 'beta']).toContain(a.status)
      expect(['free', 'founders']).toContain(a.tier)
    }
    expect(catalogApp('chat')?.issueUrl).toBe('https://github.com/hanzo-inc/app/issues/589')
    expect(LIVE_APP_IDS.size + BETA_APP_IDS.size).toBe(CATALOG.length)
  })

  test('honestly distinguishes live workspaces from beta apps and resolves routes including /zoo and /models without 404', () => {
    expect(LIVE_APP_IDS.size).toBeGreaterThan(0)
    expect(BETA_APP_IDS.size).toBeGreaterThan(0)
    expect(LIVE_APP_IDS.size + BETA_APP_IDS.size).toBe(CATALOG.length)
    expect(catalogAlias('/bot')).toBe('/bots')
    expect(catalogAlias('/terminal')).toBe('/tabs')
    expect(catalogAlias('/research')).toBe('/science')
    expect(catalogAlias('/zoo')).toBe('/science/models')
    expect(catalogAlias('/zoo/zen7')).toBe('/science/models')
    expect(catalogAlias('/models')).toBe('/science/models')
    expect(catalogAlias('/models/radar')).toBe('/science/models')

    expect(place('/terminal')).toEqual({ mode: 'tabs' })
    expect(place('/terminals')).toEqual({ mode: 'tabs' })
    expect(place('/zoo')).toEqual({ mode: 'research', tab: 'models' })
    expect(place('/models')).toEqual({ mode: 'research', tab: 'models' })
    expect(place('/docs')).toEqual({ mode: 'beta', app: 'docs' })
    expect(place('/maps')).toEqual({ mode: 'beta', app: 'maps' })
    expect(place('/3d')).toEqual({ mode: 'beta', app: '3d' })
    expect(page('/docs')).toBe('/docs')
    expect(page('/beta')).toBe('/beta')

    expect(catalogLaunchUrl(catalogApp('bot')!)).toBe('/bots')
    expect(catalogLaunchUrl(catalogApp('team')!)).toBe('https://hanzo.team')
    expect(catalogLaunchUrl(catalogApp('docs')!)).toBe('/beta?app=docs')
    expect(catalogLaunchUrl(catalogApp('commerce')!, { embed: true })).toBe('/apps/commerce')
    expect(catalogLaunchUrl(catalogApp('finance')!, { href: 'https://finance.hanzo.ai' })).toBe('https://finance.hanzo.ai')

    expect(catalogAppForRoute('/chat')?.id).toBe('chat')
    expect(catalogAppForRoute('/bots')?.id).toBe('bot')
    expect(catalogAppForRoute('/tabs')?.id).toBe('terminal')
    expect(catalogAppForRoute('/science/evolution/docs')?.id).toBe('docs')
    expect(catalogAppForRoute('/beta', '?app=cad')?.id).toBe('cad')
  })

  test('Co-Scientist proposal builder includes HIP, honest status, objectives, and disclosure with zero fake enrollment', async () => {
    const { buildContributionProposal } = await import('./CoScientist')
    const docs = catalogApp('docs')!
    const md = buildContributionProposal(docs, 'agents', 'Add OOXML table round-trip suite')
    expect(md).toContain('Hanzo Docs (#10)')
    expect(md).toContain('HIP-1421')
    expect(md).toContain('Status**: Beta')
    expect(md).toContain('Contribution Mode**: My AI agents')
    expect(md).toContain('Add OOXML table round-trip suite')
    expect(md).toContain('Prepares a scoped contribution proposal; does not enroll your agents or machine.')
  })
})

describe('formatCountdown', () => {
  test('formats hours/minutes cleanly and returns null when absent or elapsed', async () => {
    const { formatCountdown } = await import('./Betas')
    const base = Date.parse('2026-11-29T00:00:00Z')
    expect(formatCountdown('2026-11-29T13:42:00Z', base)).toBe('13h 42m')
    expect(formatCountdown('2026-11-29T00:45:00Z', base)).toBe('45m')
    expect(formatCountdown('2026-11-29T00:00:30Z', base)).toBe('< 1m')
    expect(formatCountdown('2026-11-29T02:00:00Z', base)).toBe('2h')
    expect(formatCountdown('2026-11-28T23:59:00Z', base)).toBeNull()
    expect(formatCountdown(null, base)).toBeNull()
  })
})

describe('BetasPane progressive unlock game', () => {
  test('renders all catalog apps with honest Live and Beta badges and supports waitlist Apply -> Pending', async () => {
    state.token = 't-waitlist'
    const c = cloud({}, { on: false, blocked: false, public: [] }, { status: 'none', unlocked: [], completed: [], initialPicks: 3, dailyRate: 1, availableSlots: 0, totalApps: CATALOG.length })
    vi.stubGlobal('fetch', c.fn)
    const done = await drawsPane()

    expect(document.querySelectorAll('[data-catalog-app]').length).toBe(CATALOG.length)
    expect(document.querySelector('[data-catalog-app="chat"] [data-slot="beta-badge-live"]')).not.toBeNull()
    expect(document.querySelector('[data-catalog-app="docs"] [data-slot="beta-badge-beta"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="beta-apply"]')).not.toBeNull()

    // Header catalog badges and Founders $99 one-time honesty note match hanzo.ai/beta
    const badges = document.querySelector('[data-slot="beta-catalog-badges"]')?.textContent ?? ''
    expect(badges).toContain(`HIP-1418 · App Catalog (${CATALOG.length})`)
    expect(badges).toContain(`${LIVE_APP_IDS.size} Live`)
    expect(badges).toContain(`${BETA_APP_IDS.size} Beta`)
    const foundersNote = document.querySelector('[data-slot="beta-founders-note"]')?.textContent ?? ''
    expect(foundersNote).toContain('$99 one-time')
    expect(foundersNote).toContain('Metered inference, hosted compute, hosted storage, third-party services, and additional seats are billed separately.')

    // Suite filter pills render as a single text child with zero stray spaces around counts
    const suiteButtons = [...document.querySelectorAll('[data-slot="beta-suite-filters"] button')]
    expect(suiteButtons.length).toBe(CATALOG_SUITES.length + 1)
    expect(suiteButtons[0]?.textContent).toBe(`All (${CATALOG.length})`)
    const intelCount = CATALOG.filter((a) => a.suite === 'Intelligence').length
    expect(document.querySelector('[data-slot="beta-suite-intelligence"]')?.textContent).toBe(`Intelligence (${intelCount})`)
    for (const btn of suiteButtons) {
      expect(btn.childNodes.length).toBe(1)
      expect(btn.textContent).toMatch(/^.+ \(\d+\)$/)
      expect(btn.textContent).not.toMatch(/\(\s|\s\)/)
    }

    await act(async () => void (document.querySelector('[data-slot="beta-apply"]') as HTMLElement).click())
    await act(async () => new Promise((r) => setTimeout(r, 0)))

    expect(c.calls.some((x) => x.method === 'POST' && x.path === '/v1/marketing/beta/apply')).toBe(true)
    expect(document.querySelector('[data-slot="beta-pending"]')?.textContent).toContain('You’re on the Beta list')
    expect(document.querySelector('[data-slot="beta-queue-position"]')?.textContent).toContain('#42')
    expect(state.events.some((e) => e.name === 'catalog.view')).toBe(true)
    await done()
  })

  test('admitted initial 3-pick flow caps selection at 3 and posts { appIds } to /v1/marketing/beta/unlock', async () => {
    state.token = 't-onboard'
    const c = cloud(
      {},
      { on: false, blocked: false, public: [] },
      { status: 'admitted', unlocked: [], completed: [], initialPicks: 3, dailyRate: 1, availableSlots: 3, totalApps: CATALOG.length },
      {
        unlock: ({ appIds }) => ({
          status: 'admitted',
          unlocked: appIds,
          completed: [],
          initialPicks: 3,
          dailyRate: 1,
          availableSlots: 0,
          nextUnlockAt: new Date(Date.now() + 13 * 3600_000 + 42 * 60_000).toISOString(),
          totalApps: CATALOG.length,
        }),
      },
    )
    vi.stubGlobal('fetch', c.fn)
    const done = await drawsPane()

    expect(document.querySelector('[data-slot="beta-onboarding"]')).not.toBeNull()
    // Try selecting 4 locked beta apps — cap must hold at 3.
    for (const id of ['docs', 'sheets', 'slides', 'pdf']) {
      await act(async () => void (document.querySelector(`[data-catalog-app="${id}"]`) as HTMLElement).click())
    }
    expect(document.querySelector('[data-slot="beta-selection-counter"]')?.textContent).toContain('3 / 3 ready')
    expect(document.querySelector('[data-catalog-app="pdf"]')?.getAttribute('data-app-selected')).toBe('false')

    await act(async () => void (document.querySelector('[data-slot="beta-unlock-selected"]') as HTMLElement).click())
    await act(async () => new Promise((r) => setTimeout(r, 0)))

    const unlockCall = c.calls.find((x) => x.method === 'POST' && x.path === '/v1/marketing/beta/unlock')
    expect(unlockCall?.body).toEqual({ appIds: ['docs', 'sheets', 'slides'] })
    expect(document.querySelector('[data-slot="beta-progression"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="beta-countdown"]')?.textContent).toContain('Next beta unlock in')
    expect(state.events.some((e) => e.name === 'workflow.completed')).toBe(true)
    await done()
  })

  test('post-3 daily progression: 1 slot unlocks in one click and Mark tried posts to /v1/marketing/beta/complete', async () => {
    state.token = 't-daily'
    const c = cloud(
      {},
      { on: false, blocked: false, public: [] },
      {
        status: 'admitted',
        unlocked: ['docs', 'sheets', 'slides'],
        completed: ['docs'],
        initialPicks: 3,
        dailyRate: 1,
        availableSlots: 1,
        nextUnlockAt: null,
        totalApps: CATALOG.length,
      },
      {
        unlock: ({ appIds }) => ({
          status: 'admitted',
          unlocked: ['docs', 'sheets', 'slides', ...appIds],
          completed: ['docs'],
          initialPicks: 3,
          dailyRate: 1,
          availableSlots: 0,
          nextUnlockAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
          totalApps: CATALOG.length,
        }),
        complete: ({ appId, completed }) => ({
          completed: completed ? ['docs', appId] : ['docs'],
        }),
      },
    )
    vi.stubGlobal('fetch', c.fn)
    const done = await drawsPane()

    expect(document.querySelector('[data-slot="beta-daily-banner"]')?.textContent).toContain('You have 1 new beta unlock ready today')
    await act(async () => void (document.querySelector('[data-catalog-app="maps"] [data-slot="beta-card-unlock"]') as HTMLElement).click())
    await act(async () => new Promise((r) => setTimeout(r, 0)))

    expect(c.calls.some((x) => x.method === 'POST' && x.path === '/v1/marketing/beta/unlock')).toBe(true)
    expect(document.querySelector('[data-catalog-app="maps"] [data-slot="beta-card-open"]')).not.toBeNull()

    await act(async () => void (document.querySelector('[data-catalog-app="maps"] [data-slot="beta-card-complete"]') as HTMLElement).click())
    await act(async () => new Promise((r) => setTimeout(r, 0)))

    const completeCall = c.calls.find((x) => x.method === 'POST' && x.path === '/v1/marketing/beta/complete')
    expect(completeCall?.body).toEqual({ appId: 'maps', completed: true })
    expect(document.querySelector('[data-catalog-app="maps"] [data-slot="beta-card-complete"]')?.textContent).toContain('Tried')
    await done()
  })

  test('degrades cleanly when older cloud omits progressive unlock fields', async () => {
    state.token = 't-legacy'
    const c = cloud({ 'beta.docs': true }, { on: false, blocked: false, public: ['maps'] }, { betas: ['crm'] })
    vi.stubGlobal('fetch', c.fn)
    const done = await drawsPane({ app: 'docs' })

    expect(document.querySelectorAll('[data-catalog-app]').length).toBe(CATALOG.length)
    expect(document.querySelector('[data-slot="beta-pending"]')).not.toBeNull()
    expect(document.querySelector('[data-catalog-app="docs"]')?.getAttribute('data-app-unlocked')).toBe('true')
    expect(document.querySelector('[data-slot="beta-spotlight"]')?.getAttribute('data-spotlight-app')).toBe('docs')
    expect(document.querySelector('[data-slot="beta-spotlight"] svg[data-hanzo-app-icon="docs"]')).not.toBeNull()
    await done()
  })

  test('renders unique first-party @hanzo/products AppIcon SVGs across all catalog apps and falls back safely for unknown slugs', async () => {
    const { hasAppIcon } = await import('@hanzo/products/app-icons')
    const { CatalogAppIcon } = await import('./CatalogAppIcon')
    for (const app of CATALOG) {
      expect(hasAppIcon(app.id)).toBe(true)
    }

    state.token = 't-icons-catalog'
    const c = cloud({}, { on: false, blocked: false, public: [] }, { status: 'none', unlocked: [], completed: [], initialPicks: 3, dailyRate: 1, availableSlots: 0, totalApps: CATALOG.length })
    vi.stubGlobal('fetch', c.fn)
    const done = await drawsPane()

    const cards = [...document.querySelectorAll('[data-catalog-app]')]
    expect(cards).toHaveLength(CATALOG.length)
    const ids = new Set<string>()
    const signatures = new Set<string>()
    for (const card of cards) {
      const appId = card.getAttribute('data-catalog-app')!
      const svg = card.querySelector<SVGSVGElement>(`svg[data-hanzo-app-icon="${appId}"]`)
      expect(svg).not.toBeNull()
      expect(svg?.getAttribute('data-framed')).toBe('true')
      ids.add(appId)
      const glyphGroup = svg?.querySelector('g')
      expect(glyphGroup).not.toBeNull()
      signatures.add(glyphGroup!.innerHTML)
    }
    expect(ids.size).toBe(CATALOG.length)
    expect(signatures.size).toBe(CATALOG.length)
    await done()

    // Unknown dynamic slug degrades cleanly without throwing
    const box = document.createElement('div')
    document.body.appendChild(box)
    const root = createRoot(box)
    await act(async () => root.render(createElement(CatalogAppIcon, { id: 'unknown-dynamic-slug', size: 32, framed: true })))
    expect(box.querySelector('[data-hanzo-app-icon-fallback="unknown-dynamic-slug"]')).not.toBeNull()
    await act(async () => root.unmount())
    box.remove()
  })
})
