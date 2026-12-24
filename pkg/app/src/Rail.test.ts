// Folded 52px icons-only rail & shared Hanzo product list:
// - Real Hanzo names and order (`Chat`, `Dev`, `Design`,
//   `Library`, `Scheduled tasks`, `Customize`, `Tabs`, `Betas`; Developer mode hides none of them).
// - Strictly monochrome active chrome (`bg="$raised"`, zero `--data-*` colors or dots).
// - Never auto-injects `HOSTED_APPS` (`app-*`) into Pinned; keeps them in More unless pinned.
import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({ opened: new Set<string>(), went: [] as string[], devMode: false, selects: new Map<string, () => void>(), pin: vi.fn() }))

type Part = {
  children?: ReactNode
  'data-slot'?: string
  'data-expanded'?: string
  'aria-label'?: string
  'aria-current'?: string
  'data-item'?: string
  'data-nav-id'?: string
  bg?: string
  onClick?: () => void
  onPress?: () => void
  label?: string
  active?: boolean
}
const draw = ({ children, 'data-slot': slot, 'data-expanded': exp, 'aria-label': named, 'aria-current': current, 'data-item': item, 'data-nav-id': nav, bg }: Part) =>
  createElement('div', { 'data-slot': slot, 'data-expanded': exp, 'aria-label': named, 'aria-current': current, 'data-item': item, 'data-nav-id': nav, 'data-bg': bg }, children)
const through = ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children)
const { MARKS } = vi.hoisted(() => {
  const mark = () => () => null
  const one = { icon: mark(), make: mark() }
  return { MARKS: { chat: one, dev: one, design: one, studio: one, flow: one, tabs: one, library: one, scheduled: one, customize: one } }
})
vi.mock('@hanzo/gui', () => ({ Text: draw, XStack: draw, YStack: draw }))
vi.mock('@hanzo/dev/builder', () => ({ MARKS, route: () => ({ kind: 'home' }) }))
vi.mock('@hanzo/ui', () => ({
  DropdownMenu: ({ trigger, items, children }: { trigger?: ReactNode; items?: { key?: string; label?: string }[]; children?: ReactNode }) =>
    createElement('div', { 'data-slot': 'menu', 'data-items': (items ?? []).map((i) => i.key ?? '-').join(',') }, trigger, children),
  DropdownMenuContent: through,
  DropdownMenuEmpty: ({ children }: { children?: ReactNode }) => createElement('div', { 'data-empty': '' }, children),
  DropdownMenuPage: through,
  DropdownMenuSearch: ({ placeholder, 'aria-label': label }: { placeholder?: string; 'aria-label'?: string }) => createElement('div', { 'data-slot': 'more-search', 'data-placeholder': placeholder, 'aria-label': label }),
  DropdownMenuBack: ({ children }: { children?: ReactNode }) => createElement('span', { 'data-back': '' }, children),
  DropdownMenuItem: ({ children, actions, onSelect, page, 'aria-current': current, 'data-item': key }: { children?: ReactNode; actions?: ReactNode; onSelect?: () => void; page?: string; 'aria-current'?: string; 'data-item'?: string }) => {
    if (key && onSelect) state.selects.set(key, onSelect)
    return createElement('span', { 'data-item': key, 'data-page': page, 'aria-current': current }, children, actions)
  },
  DropdownMenuSection: ({ label, children }: { label?: string; children?: ReactNode }) => createElement('section', { 'aria-label': label }, createElement('b', { 'data-heading': '' }, label), children),
  DropdownMenuSeparator: () => createElement('hr'),
  Tooltip: through,
  TooltipContent: draw,
  TooltipProvider: through,
  TooltipTrigger: through,
  toast: { success: () => {}, error: () => {} },
}))
vi.mock('@hanzo/ui/chat', () => ({
  SidebarItem: ({ children, 'data-slot': slot, active }: Part) => createElement('div', { 'data-slot': slot, 'aria-current': active ? 'page' : undefined }, children),
}))
vi.mock('@hanzo/i18n/react', () => ({
  useI18n: () => ({ t: (s: string, vars?: Record<string, string>) => (vars ? s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '') : s), dir: 'ltr' }),
}))
vi.mock('./Betas', () => ({ BetasDialog: () => null, useBetas: () => ({ open: (id: string) => state.opened.has(id) }) }))
vi.mock('./help', () => ({ out: (href: string) => state.went.push(href) }))
vi.mock('./Account', () => ({ Account: () => null }))
vi.mock('./lib/dev-mode', () => ({ useDevMode: () => [state.devMode, () => {}] }))

const { carriedPinnedNav, DEFAULT_NAV, DEFAULT_PINNED_NAV, Rail, reorderedPinnedNav, shiftedPinnedNav, toggledPinnedNav, unifiedNavOrder } = await import('./Rail')

const host = {} as never
const draw5 = (props: { mode?: 'chat' | 'hosted'; inside?: string | null; compact?: boolean; pinned?: string[]; open?: boolean } = {}) =>
  renderToStaticMarkup(
    createElement(Rail, {
      pins: [props.pinned ?? [], state.pin, () => {}, () => {}],
      host,
      mode: props.mode ?? 'chat',
      at: null,
      inside: props.inside ?? null,
      open: props.open ?? false,
      compact: props.compact,
      onOpen: () => {},
      onChat: () => {},
      onDev: () => {},
      onDesign: () => {},
      onTabs: () => {},
      go: () => {},
      onOrg: () => {},
    }),
  )
const marks = (html: string) => [...html.matchAll(/data-slot="(?:rail|place)-app-([a-z]+)"/g)].map((m) => m[1])

beforeEach(() => {
  state.opened = new Set()
  state.went = []
  state.devMode = false
})

describe('persistent 52px icons-only rail with monochrome chrome', () => {
  test('defaults primary apps to Home, Inbox, Chat, Dev, Tabs, Design, Studio, Flow, Learn, Library without captions or duplicate + button', () => {
    expect(DEFAULT_PINNED_NAV).toEqual(['home', 'inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library'])
    const html = draw5()
    expect(html).toContain('data-expanded="false"')
    expect(html).toContain('data-slot="rail-head"')
    expect(html).toContain('data-slot="sidebar-toggle"')
    expect(html).not.toContain('data-slot="rail-new"')
    expect(html).not.toContain('data-slot="rail-caption"')
    expect(html).not.toContain('data-slot="rail-fold-toggle"')
    expect(html).toContain('aria-label="Home"')
    expect(html).toContain('aria-label="Inbox"')
    expect(html).toContain('aria-label="Chat"')
    expect(html).toContain('aria-label="Dev"')
    expect(html).toContain('aria-label="Design"')
    expect(html).toContain('aria-label="Studio"')
    expect(html).toContain('data-slot="rail-studio"')
    expect(html).toContain('aria-label="Flow"')
    expect(html).toContain('aria-label="Learn"')
    expect(html).toContain('aria-label="Library"')
    expect(html).not.toContain('aria-label="Build"')
    expect(html).toContain('data-bg="$raised"')
    expect(html).not.toContain('data-blue-')
    expect(html).not.toContain('data-amber-')
    expect(html).not.toContain('data-jade-')
    expect(html).toContain('data-slot="rail-more"')
    const openHtml = draw5({ open: true })
    expect(openHtml).toContain('data-expanded="true"')
    expect(openHtml).toContain('aria-label="Close sidebar"')
  })

  test('keeps hosted apps and granted betas reachable in More without Developer mode (Developer mode hides nothing that was visible before)', async () => {
    state.opened = new Set(['crm', 'commerce', 'finance'])
    const menuOf = () => [...draw5().matchAll(/data-item="((?!pin-)[^"]*)"/g)].map((m) => m[1]).join(',')
    const offMenu = menuOf()
    expect(offMenu).toContain('scheduled,customize,betas')
    expect(offMenu).toContain('app-crm,app-commerce')
    expect(offMenu).toContain('beta-finance')
    // Every place appears exactly once, under headings, and pinning is a button on the row, not a second row.
    const ids = offMenu.split(',')
    expect(new Set(ids).size).toBe(ids.length)
    const html = draw5()
    expect([...html.matchAll(/data-heading="">([^<]*)</g)].map((m) => m[1])).toEqual(['Workspace', 'Business', 'Agents'])
    expect(html).toContain('data-item="pin-scheduled"')
    expect(html).not.toMatch(/Pin [^"<]*to top/)
    // The keyboard's way: one last row opens a page that lists the places as plain rows, each pinning on select.
    expect(html).toMatch(/data-page="pin"[^>]*>(<[^>]*>)*Pin to sidebar…/)
    expect(html).toContain('data-item="pin-to-scheduled"')
    state.selects.get('pin-to-scheduled')!()
    expect(state.pin).toHaveBeenCalledWith('scheduled')

    state.devMode = true
    expect(menuOf()).toBe(offMenu)
  })

  test('pin and reorder helpers keep one unified order: pinned extras append to the normal list and any rail item can be reordered freely', () => {
    expect(DEFAULT_PINNED_NAV).toBe(DEFAULT_NAV)
    const withCrm = toggledPinnedNav([], 'app-crm')
    expect(withCrm).toEqual(['app-crm'])
    // Pinning one extra app appends it to the normal list instead of hoisting it above Home.
    expect(unifiedNavOrder(withCrm)).toEqual(['home', 'inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library', 'app-crm'])
    expect(toggledPinnedNav(withCrm, 'app-crm')).toEqual([])
    // Dragging ANY app onto ANY other app reorders the entire unified rail freely, including moving the top item down.
    expect(reorderedPinnedNav(withCrm, 'app-crm', 'home')).toEqual(['app-crm', 'home', 'inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library'])
    expect(reorderedPinnedNav([], 'home', 'inbox')).toEqual(['inbox', 'home', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library'])
    expect(reorderedPinnedNav([], 'home', 'library', 'after')).toEqual(['inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library', 'home'])
    expect(reorderedPinnedNav([], 'tabs', 'home', 'before')).toEqual(['tabs', 'home', 'inbox', 'chat', 'dev', 'design', 'studio', 'flow', 'learn', 'library'])
    expect(reorderedPinnedNav([], 'flow', 'home')).toEqual(['flow', 'home', 'inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'learn', 'library'])
    expect(reorderedPinnedNav(['home', 'inbox', 'flow', 'chat', 'dev', 'design', 'studio', 'learn', 'library', 'tabs'], 'tabs', 'dev')).toEqual(['home', 'inbox', 'flow', 'chat', 'tabs', 'dev', 'design', 'studio', 'learn', 'library'])
    expect(shiftedPinnedNav([], 'dev', -1)).toEqual(['home', 'inbox', 'dev', 'chat', 'tabs', 'design', 'studio', 'flow', 'learn', 'library'])
    expect(shiftedPinnedNav([], 'home', -1)).toEqual(['home', 'inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library'])
    // A hidden item is stepped over when shifting among visible items.
    const kept = ['home', 'inbox', 'chat', 'dev', 'ghost', 'design', 'studio', 'flow', 'learn', 'library', 'tabs']
    const seen = kept.filter((id) => id !== 'ghost')
    expect(shiftedPinnedNav(kept, 'design', -1, seen)).toEqual(['home', 'inbox', 'chat', 'design', 'ghost', 'dev', 'studio', 'flow', 'learn', 'library', 'tabs'])
    // Legacy carry-over keeps extra pins from More.
    expect(carriedPinnedNav(['home', 'inbox', 'chat', 'dev', 'design', 'studio', 'flow', 'learn', 'library', 'tabs', 'app-crm', 'scheduled'])).toEqual(['app-crm', 'scheduled'])
    expect(carriedPinnedNav(['home', 'inbox', 'dev', 'chat', 'design', 'studio', 'flow', 'learn', 'library', 'tabs'])).toEqual([])
    expect(carriedPinnedNav(null)).toEqual([])
    expect(carriedPinnedNav('chat')).toEqual([])
  })

  test('the rail stays strictly icon-only (no visible text captions under marks; full names live in aria-label and tooltip)', () => {
    const html = draw5()
    expect(html).not.toContain('data-slot="rail-caption"')
    for (const label of ['Home', 'Inbox', 'Chat', 'Dev', 'Tabs', 'Design', 'Studio', 'Flow', 'Learn', 'Library', 'More']) {
      expect(html).toContain(`aria-label="${label}"`)
    }
  })

  test('pinning an app adds it to the normal rail list without splitting pinned apps above everything, and custom drag order is preserved', () => {
    const order = (html: string) => [...html.matchAll(/data-nav-id="([^"]+)"/g)].map((m) => m[1])
    expect(order(draw5())).toEqual(['home', 'inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library'])
    expect(draw5()).not.toContain('data-slot="rail-pins-end"')
    const withOne = draw5({ pinned: ['scheduled'] })
    expect(order(withOne)).toEqual(['home', 'inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library', 'scheduled'])
    expect(withOne).not.toContain('data-slot="rail-pins-end"')
    // A custom full drag order (from dragging any icon onto any other) is honored verbatim.
    const reordered = draw5({ pinned: ['scheduled', 'home', 'inbox', 'design', 'studio', 'chat', 'dev', 'flow', 'learn', 'library', 'tabs'] })
    expect(order(reordered)).toEqual(['scheduled', 'home', 'inbox', 'design', 'studio', 'chat', 'dev', 'flow', 'learn', 'library', 'tabs'])
    expect(reordered).not.toContain('data-slot="rail-pins-end"')
    // Unpinned, Scheduled tasks returns to More.
    expect(order(draw5({ pinned: [] }))).toEqual(['home', 'inbox', 'chat', 'dev', 'tabs', 'design', 'studio', 'flow', 'learn', 'library'])
  })
})

describe('hosted apps never auto-inject into Pinned', () => {
  test('a reader with no app open has none of their marks or menu items', () => {
    const html = draw5()
    expect(marks(html)).toEqual([])
  })

  test('unlocked hosted apps in devMode stay inside More overflow unless explicitly pinned or currently active, with a filterable scrollable list and eSign naming', () => {
    state.devMode = true
    state.opened = new Set(['crm', 'commerce', 'cms', 'analytics', 'insights', 'erp', 'finance', 'sign'])
    const html = draw5()
    expect(marks(html)).toEqual([])
    expect(html).toContain('data-slot="more-search"')
    expect(html).toContain('data-slot="more-scroll"')
    expect(html).toContain('eSign')
    const menuItems = [...html.matchAll(/data-item="((?!pin-)[^"]*)"/g)].map((m) => m[1]).join(',')
    for (const id of ['app-crm', 'app-commerce', 'app-cms', 'app-analytics', 'app-insights']) expect(menuItems).toContain(id)
    expect(menuItems).toContain('beta-finance')
    expect(menuItems).toContain('beta-sign')
    // ERP is an ordinary granted beta like Finance (Hanzo's main lists it too), not a gated stub.
    expect(menuItems).toContain('beta-erp')
  })

  test('when a hosted app is active, its mark appears lit in monochrome on the folded rail', () => {
    state.opened = new Set(['crm', 'cms'])
    const html = draw5({ mode: 'hosted', inside: 'cms' })
    expect(marks(html)).toEqual(['cms'])
    expect(html).toMatch(/data-slot="rail-app-cms"[^>]*aria-current="page"|aria-current="page"[^>]*data-slot="rail-app-cms"/)
    expect(html).not.toContain('data-slot="rail-app-crm"')
  })
})

describe('Cyber alpha flag in the rail', () => {
  test('surfaces Cyber directly in the rail only when beta.cyber is open', () => {
    state.opened = new Set()
    expect(draw5()).not.toContain('data-slot="rail-cyber"')

    state.opened = new Set(['cyber'])
    const html = draw5()
    expect(html).toContain('data-slot="rail-cyber"')
  })
})
describe('App Mods on the rail', () => {
  test('a registered mod stands on the rail, lit while the address is in it, and goes away when unregistered', async () => {
    const { registerMod, unregisterMod } = await import('@hanzo/mod')
    const { Host } = await import('./host')
    const went: string[] = []
    const rail = (path: string | null, mode: 'chat' | 'mod') =>
      renderToStaticMarkup(
        createElement(Host, { router: {} as never, path, route: path ?? '/', Link: (() => null) as never },
          createElement(Rail, {
            pins: [[], state.pin, () => {}, () => {}], host, mode, at: null, open: false,
            onOpen: () => {}, onChat: () => {}, onDev: () => {}, onTabs: () => {}, go: (to: string) => went.push(to), onOrg: () => {},
          }),
        ),
      )
    registerMod({ id: 'status', title: 'Cluster Status', icon: () => null, path: '/status', Pane: () => null })
    try {
      const away = rail('/chat', 'chat')
      expect(away).toContain('data-slot="rail-mod-status"')
      expect(away).toContain('aria-label="Cluster Status"')
      expect(away).not.toMatch(/data-slot="rail-mod-status"[^>]*aria-current="page"|aria-current="page"[^>]*data-slot="rail-mod-status"/)
      const inside = rail('/status/nodes', 'mod')
      expect(inside).toMatch(/data-slot="rail-mod-status"[^>]*aria-current="page"|aria-current="page"[^>]*data-slot="rail-mod-status"/)
    } finally {
      unregisterMod('status')
    }
    expect(rail('/chat', 'chat')).not.toContain('rail-mod-status')
  })
})
