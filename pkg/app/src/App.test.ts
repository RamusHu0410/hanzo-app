const { MARKS } = vi.hoisted(() => {
  const mark = () => () => null
  const one = { icon: mark(), make: mark() }
  return { MARKS: { chat: one, dev: one, design: one, studio: one, flow: one, inbox: one, mail: one, tabs: one, library: one, scheduled: one, customize: one } }
})
vi.mock('./Usage', () => ({ UsageProvider: ({ children }: { children: unknown }) => children }))
import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

// The window's frame, drawn with every part it holds stood in by a div that
// names itself: what is under test is which parts Betas, Tabs and Chat draw,
// not how each is drawn. A part that takes places says how many groups it got.
const { part, stub, state, through } = vi.hoisted(() => {
  type Part = { children?: ReactNode; 'data-slot'?: string; 'data-shell-top-right-inset'?: string; pt?: unknown; pb?: unknown; paddingInlineEnd?: unknown; display?: unknown }
  const through = ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children)
  // The frame's padding is what these tests read, so it is written on the stand-in.
  const part = ({ children, 'data-slot': slot, 'data-shell-top-right-inset': topRightInset, pt, pb, paddingInlineEnd, display }: Part) =>
    createElement('div', { 'data-slot': slot, 'data-shell-top-right-inset': topRightInset, 'data-pt': pt as string | undefined, 'data-pb': pb as string | undefined, 'data-pe': paddingInlineEnd as string | undefined, 'data-display': display as string | undefined }, children)
  const stub = (slot: string) => (props: { places?: unknown[]; children?: ReactNode }) =>
    createElement('div', { 'data-slot': slot, 'data-places': props.places === undefined ? 'none' : String(props.places.length) }, props.children)
  const state = { path: '/beta', drawer: 'shut' as 'shut' | 'open', leaveAt: '', pushed: [] as string[], md: true }
  return { part, stub, state, through }
})

vi.mock('@hanzo/i18n/react', () => ({ useI18n: () => ({ t: (s: string) => s }) }))
vi.mock('lucide-react', () => ({ ChevronLeft: () => null, ChevronRight: () => null, Globe: () => null, RefreshCw: () => null, Sparkles: () => null, Workflow: () => null }))
vi.mock('./icons', () => ({ CHEVRON: 2.25, MARKS }))
vi.mock('@hanzo/ai/react', () => ({ AiProvider: through }))
vi.mock('@hanzo/gui', () => ({ Text: part, XStack: part, YStack: part, useMedia: () => ({ md: state.md }) }))
vi.mock('@hanzo/ui', () => ({ Button: part, Text: part, YStack: part }))
vi.mock('@hanzo/dev/builder', () => ({ MARKS,
  Builder: stub('builder'),
  HostProvider: through,
  PrefsProvider: through,
  route: () => ({ kind: 'home' }),
  tabs: () => [],
}))
vi.mock('@hanzo/studio', () => ({
  nav: (_h: unknown, _go: unknown, mode?: string) => [{ id: mode === 'studio' ? 'studio-make' : 'design-make', links: [] }],
  directorNav: () => [{ id: 'make', links: [] }],
  flowNav: () => [{ id: 'flow', links: [] }],
  Studio: ({ mode }: { mode?: string }) => createElement('div', { 'data-slot': 'studio', 'data-mode': mode ?? 'default' }),
}))
vi.mock('./lib/ai', () => ({ useAi: () => ({ client: null }) }))
vi.mock('./Chat', () => ({ Chat: stub('chat') }))
vi.mock('./Sidebar', () => ({ Sidebar: stub('app-column') }))
vi.mock('./Learning', () => ({ Learning: () => null }))
// The builder's spend question is Confirm's (Confirm.gui.test.tsx); here only that App draws it.
vi.mock('./Confirm', () => ({ useBuildSpend: () => ({ confirm: async () => false, dialog: null }), useMaking: () => ({ spend: async () => false, dialog: null }) }))
vi.mock('./dev', () => ({ isPlans: () => false, leave: () => {}, useDevHost: () => ({ go: () => {}, path: '', token: () => '' }) }))
vi.mock('./Gate', () => ({ Gate: through }))
vi.mock('./Report', () => ({ Report: through, reportProblem: () => {} }))
vi.mock('./host', () => ({ useHost: () => ({ router: { back: () => {}, forward: () => {}, push: () => {} }, path: state.path }) }))
vi.mock('./kept', () => ({ useKept: (_k: string, initial: unknown) => [initial, () => {}] }))
vi.mock('./Rail', () => ({
  Mark: ({ 'data-slot': slot }: { 'data-slot'?: string }) => (slot ? createElement('div', { 'data-slot': slot }) : null),
  raised: () => null,
  Rail: stub('rail'),
  RAIL_FOLDED: 52,
  usePinnedNav: () => [[], () => {}, () => {}],
  Toggle: ({ 'data-slot': slot = 'sidebar-toggle' }: { 'data-slot'?: string }) => createElement('div', { 'data-slot': slot }),
}))
vi.mock('./Drawer', () => ({
  Foot: () => null,
  Layer: stub('drawer'),
  Lift: () => null,
  RAISED: {},
  useDrawer: () => ({
    state: state.drawer,
    slide: null,
    open: () => {},
    close: () => {},
    depart: (f: (replace: boolean) => void) => f(false),
    exit: (f: (replace: boolean) => void) => f(false),
    drop: () => {},
    window: () => {},
    pane: () => {},
  }),
}))
vi.mock('./open', () => ({ empty: () => {}, openThread: () => {}, showSettings: () => {}, useOpen: () => ({ thread: null, settings: null }) }))
vi.mock('./Shell', () => ({ Split: through }))
vi.mock('./Search', () => ({ Search: () => null }))
vi.mock('./seek', () => ({ summons: () => false, togglesSidebar: () => false }))
vi.mock('./ground', () => ({ floor: {}, pane: () => ({}), SIDE: 256, BAR: 44, RAIL: 56 }))
vi.mock('./lib/session', () => ({ org: () => null, pick: () => {}, bearer: () => null, hasSession: () => true }))
vi.mock('./lib/pay', () => ({ payUrl: (p: string) => p }))
vi.mock('./Upgrade', () => ({ Upgrade: () => null, useFree: () => false }))
vi.mock('./Settings', () => ({
  FIRST: 'general',
  isSettingsPath: (p: string) => p === '/settings' || p.startsWith('/settings/') || p === '/account/billing',
  settingsRowOf: (p: string) => (p.includes('billing') ? 'billing' : 'account'),
  settingsPathFor: (id: string) => (id === 'billing' ? '/settings/organization/billing' : `/settings/${id}`),
  SettingsList: ({ active }: { active: string }) => createElement('div', { 'data-slot': 'settings-list', 'data-active': active }),
}))
vi.mock('./SettingsPane', () => ({ SettingsPane: ({ id }: { id: string }) => createElement('div', { 'data-slot': 'settings-pane', 'data-id': id }) }))
vi.mock('./ContextMenu', () => ({ AppContextMenu: () => null }))
vi.mock('./lib/host', () => ({
  HOME: '/',
  INBOX: '/inbox',
  APPROVALS: '/approvals',
  ACTIVITY: '/activity',
  BRIEFING: '/briefing',
  SCHEDULE: '/schedule',
  TERMINALS: '/tabs',
  app: (at: string) => `/dev/${at}`,
  go: () => {},
  hosted: (id: string) => `/apps/${id}`,
  settings: () => '/settings',
  design: (at: string) => (at ? `/design/${at}` : '/design'),
  studio: (at: string) => (at ? `/studio/${at}` : '/studio'),
  flow: (at: string) => `/flow/${at}`,
  LEARN: '/learn',
  learn: (slug?: string) => (slug ? `/learn/${slug}` : '/learn'),
  MAIL: '/mail',
  MEMORY: '/memory',
  DATAROOM: '/dataroom',
  ESIGN: '/esign',
  CAPTABLE: '/captable',
  talk: () => '/chat',
  visit: () => {},
  place: (p: string) =>
    p === '/' || p === '/home'
      ? { mode: 'home' }
      : p === '/inbox'
        ? { mode: 'inbox' }
        : p === '/approvals' || p.startsWith('/approvals/')
          ? { mode: 'inbox', focus: 'decisions', itemId: p.startsWith('/approvals/') ? p.slice('/approvals/'.length) : undefined }
          : p === '/activity'
            ? { mode: 'activity' }
            : p === '/briefing'
              ? { mode: 'briefing' }
              : p === '/schedule'
                ? { mode: 'schedule' }
                : p === '/beta'
      ? { mode: 'beta' }
      : p === '/tabs'
        ? { mode: 'tabs' }
        : p === '/chat'
          ? { mode: 'chat', thread: null }
          : p === '/design' || p.startsWith('/design/')
            ? { mode: 'design', at: p.startsWith('/design/') ? p.slice('/design/'.length) : '' }
            : p === '/studio' || p.startsWith('/studio/')
              ? { mode: 'studio', at: p.startsWith('/studio/') ? p.slice('/studio/'.length) : '' }
              : p === '/flow' || p.startsWith('/flow/')
                ? { mode: 'flow', at: p.slice('/flow/'.length) }
                : p === '/learn' || p.startsWith('/learn/')
                  ? { mode: 'learn', slug: p.startsWith('/learn/') ? p.slice('/learn/'.length) : null }
                  : p === '/mail' || p.startsWith('/mail/')
                    ? { mode: 'mail', at: p.startsWith('/mail/') ? p.slice('/mail/'.length) : '' }
                    : p === '/dataroom' || p.startsWith('/dataroom/')
                      ? { mode: 'dataroom', at: p.startsWith('/dataroom/') ? p.slice('/dataroom/'.length) : '' }
                      : p === '/esign' || p.startsWith('/esign/') || p === '/sign' || p.startsWith('/sign/')
                        ? { mode: 'esign', at: '' }
                        : p === '/captable' || p.startsWith('/captable/')
                          ? { mode: 'captable', at: p.startsWith('/captable/') ? p.slice('/captable/'.length) : '' }
                          : p === '/memory' || p.startsWith('/memory/')
                            ? { mode: 'memory' }
                            : p === '/apps/crm'
                      ? { mode: 'hosted', id: 'crm' }
                      : null,
}))
vi.mock('./Bar', () => ({ Bar: stub('app-bar') }))
vi.mock('./view', () => ({ FOOT: 0, HEIGHT: '100dvh', TOP: 0, useView: () => () => {}, Followed: { Provider: ({ value, children }: { value: boolean; children?: ReactNode }) => createElement('div', { 'data-followed': String(value) }, children) } }))
vi.mock('./WindowControls', () => ({ dragWindow: () => {}, toggleWindowMaximize: () => {}, WindowControls: () => null }))
vi.mock('./Betas', () => ({ Ask: () => null, BetasPane: stub('betas-pane'), useBetas: () => ({ open: () => true }) }))
vi.mock('./Hosted', () => ({ HostedPane: ({ id }: { id: string }) => createElement('div', { 'data-slot': 'hosted-pane', 'data-id': id }) }))
// Dev's workspace, stood in like every lazy pane here: DevPane loads it (`./core`, @hanzo/dev's whole
// builder) the first time a draw reaches it, and that import took ~16 s here, holding up whichever
// later test was waiting its one tick past the 5 s timeout (Learn, Flow or Settings, about 2 runs in 5).
vi.mock('./core', () => ({ DevWorkspace: stub('dev-workspace'), DevProvider: stub('dev-provider'), DevHome: stub('dev-home'), DevChatList: stub('dev-chats'), DevThreadList: stub('dev-threads') }))
vi.mock('./DesignPane', () => ({ default: stub('design-pane'), DesignPane: stub('design-pane') }))
vi.mock('./design/nav', () => ({ designNav: () => [{ id: 'design', label: '', links: [] }], parseDesignView: (p: string) => (p.startsWith('/design/components') ? 'components' : 'canvas') }))
vi.mock('./flow/FlowPane', () => ({ default: stub('flow-pane'), FlowPane: stub('flow-pane') }))
vi.mock('./flow/nav', () => ({ flowNav: () => [{ id: 'flow', label: '', links: [] }] }))
vi.mock('./learn/LearnPane', () => ({ default: stub('learn-pane'), LearnPane: stub('learn-pane') }))
vi.mock('./learn/nav', () => ({ learnNav: () => [{ id: 'learn', label: '', links: [] }, { id: 'learn-featured', label: 'Featured labs', links: [] }] }))
vi.mock('./Home', () => ({ Home: stub('home-pane') }))
vi.mock('./Inbox', () => ({ default: ({ focus }: { focus?: string }) => createElement('div', { 'data-slot': 'inbox-pane', 'data-focus': focus ?? 'all' }), Inbox: ({ focus }: { focus?: string }) => createElement('div', { 'data-slot': 'inbox-pane', 'data-focus': focus ?? 'all' }) }))
vi.mock('./Mail', () => ({ default: stub('mail-pane'), Mail: stub('mail-pane') }))
vi.mock('./Dataroom', () => ({ default: stub('dataroom-pane'), Dataroom: stub('dataroom-pane') }))
vi.mock('./Esign', () => ({ default: stub('esign-pane'), Esign: stub('esign-pane') }))
vi.mock('./CapTable', () => ({ default: stub('captable-pane'), CapTable: stub('captable-pane') }))
vi.mock('./memory/MemoryStudio', () => ({ default: stub('memory-studio'), MemoryStudio: stub('memory-studio') }))
vi.mock('./pulse/ActivityPane', () => ({ default: stub('activity-pane'), ActivityPane: stub('activity-pane') }))
vi.mock('./pulse/BriefingPane', () => ({ default: stub('briefing-pane'), BriefingPane: stub('briefing-pane') }))
vi.mock('./pulse/SchedulePane', () => ({ default: stub('schedule-pane'), SchedulePane: stub('schedule-pane') }))
vi.mock('./pulse/nav', () => ({ pulseNav: () => [{ id: 'pulse-primary', label: '', links: [] }, { id: 'pulse-work', label: 'Where work happens', links: [] }] }))

import { App, formatTopRightInset, SHELL_TOP_RIGHT_INSET_CSS, SHELL_TOP_RIGHT_INSET_VAR } from './App'

const draw = (path: string, betas?: ReactNode, bar?: { inset?: number }, topRightInset?: number | string) => {
  state.path = path
  return renderToStaticMarkup(createElement(App, { betas, bar, topRightInset }))
}

beforeEach(() => {
  state.drawer = 'shut'
  state.md = true
})

describe('Betas and hosted apps keep the sidebar column', () => {
  test('Betas draws the rail, the sidebar column (with no Dev places), and the pane', () => {
    const html = draw('/beta', createElement('div', { 'data-slot': 'portal' }))
    expect(html).toContain('data-slot="rail"')
    expect(html).toContain('data-slot="app-column" data-places="0"')
  })

  test('a host’s betas is the whole pane, in place of the app’s own list', async () => {
    const html = draw('/beta', createElement('div', { 'data-slot': 'portal' }))
    expect(html).toContain('data-slot="portal"')
    // Rendered twice, so the list's lazy module has had its turn to load.
    await Promise.resolve()
    expect(draw('/beta', createElement('div', { 'data-slot': 'portal' }))).not.toContain('betas-pane')
  })

  test('with no betas from the host, the pane is the app’s own list', async () => {
    draw('/beta')
    await new Promise((r) => setTimeout(r, 0))
    const html = draw('/beta')
    expect(html).toContain('data-slot="betas-pane"')
    expect(html).toContain('data-slot="app-column" data-places="0"')
  })

  test('a phone’s bar and menu in Betas carry no Dev places', () => {
    state.drawer = 'open'
    const html = draw('/beta')
    expect(html).toMatch(/data-slot="app-bar" data-places="0"/)
    // The menu is the column on the floor, with no places of Dev's in it.
    expect(html).toMatch(/data-slot="drawer"[^>]*>.*data-slot="app-column" data-places="0"/)
  })

  test('a phone’s menu is one sidebar column: no side-by-side rail, and no foot of its own', () => {
    state.drawer = 'open'
    const html = draw('/chat')
    // First Build: a single unified drawer sidebar replaced the rail-beside-column menu.
    expect(html).not.toContain('data-slot="drawer-rail"')
    expect(html).toMatch(/data-slot="drawer"[^>]*>.*data-slot="app-column"/)
    expect(html).not.toContain('data-slot="drawer-foot"')
    expect(html).not.toContain('data-slot="drawer-chat"')
  })

  test('Tabs draws the sidebar beside its panes', () => {
    const html = draw('/tabs')
    expect(html).toContain('data-slot="app-column"')
    expect(html).toMatch(/data-slot="app-bar" data-places="none"/)
  })

  test('a hosted app draws its pane, the rail, and the sidebar column with none of Dev’s places', async () => {
    draw('/apps/crm')
    await new Promise((r) => setTimeout(r, 0))
    const html = draw('/apps/crm')
    expect(html).toContain('data-slot="rail"')
    expect(html).toContain('data-slot="hosted-pane" data-id="crm"')
    expect(html).toContain('data-slot="app-column" data-places="0"')
    expect(html).not.toContain('betas-pane')
  })

  test('a phone’s menu over a hosted app carries no places of Dev’s', () => {
    state.drawer = 'open'
    const html = draw('/apps/crm')
    expect(html).toMatch(/data-slot="app-bar" data-places="0"/)
    expect(html).toMatch(/data-slot="drawer"[^>]*>.*data-slot="app-column" data-places="0"/)
  })

  test('Chat keeps the stationary Rail visible beside the open contextual sidebar', () => {
    const html = draw('/chat')
    expect(html).toContain('data-display="flex"><div data-slot="rail"')
    expect(html).toContain('data-slot="sidebar-shell"')
    expect(html).toContain('data-slot="app-column"')
  })

  test('in-app /settings/organization/billing draws SettingsList and SettingsPane on billing', async () => {
    draw('/settings/organization/billing')
    await new Promise((r) => setTimeout(r, 0))
    const html = draw('/settings/organization/billing')
    expect(html).toContain('data-slot="settings-list" data-active="billing"')
    expect(html).toContain('data-slot="settings-pane" data-id="billing"')
  })

  test('Flow (/flow) renders FlowPane directly without beta gating and passes flowNav places to the sidebar', async () => {
    draw('/flow')
    await new Promise((r) => setTimeout(r, 0))
    const html = draw('/flow')
    expect(html).toContain('data-slot="rail"')
    expect(html).toContain('data-slot="flow-pane"')
    expect(html).toContain('data-slot="app-column" data-places="1"')
    expect(html).not.toContain('data-slot="hosted-request"')
  })

  test('Design (/design) mounts native DesignPane with designNav, Studio (/studio) mounts Studio(mode="studio"), and Flow (/flow) mounts FlowPane', async () => {
    draw('/design')
    draw('/studio')
    await new Promise((r) => setTimeout(r, 0))
    const designHtml = draw('/design')
    expect(designHtml).toContain('data-slot="design-pane"')
    expect(designHtml).toContain('data-slot="app-column" data-places="1"')
    expect(designHtml).not.toContain('data-slot="studio"')
    expect(designHtml).not.toContain('data-slot="flow-pane"')
    const studioHtml = draw('/studio')
    expect(studioHtml).toContain('data-slot="studio" data-mode="studio"')
    expect(studioHtml).toContain('data-slot="app-column" data-places="1"')
    expect(studioHtml).not.toContain('data-slot="design-pane"')
    expect(studioHtml).not.toContain('data-slot="flow-pane"')
  })

  test('Learn (/learn and /learn/:slug) renders LearnPane directly and passes learnNav places to the sidebar', async () => {
    draw('/learn')
    await new Promise((r) => setTimeout(r, 0))
    const html = draw('/learn')
    expect(html).toContain('data-slot="rail"')
    expect(html).toContain('data-slot="learn-pane"')
    expect(html).toContain('data-slot="app-column" data-places="2"')
    const courseHtml = draw('/learn/kai-training-decision-models')
    expect(courseHtml).toContain('data-slot="learn-pane"')
  })

  test('Home (/), Inbox (/inbox), Approvals (/approvals), Mail (/mail), Activity (/activity), Briefing (/briefing), and Schedule (/schedule) mount cleanly inside the app shell', async () => {
    draw('/')
    draw('/inbox')
    draw('/approvals')
    draw('/mail')
    draw('/activity')
    draw('/briefing')
    draw('/schedule')
    await new Promise((r) => setTimeout(r, 0))

    expect(draw('/')).toContain('data-slot="home-pane"')
    expect(draw('/')).toContain('data-slot="app-column" data-places="2"')
    expect(draw('/inbox')).toContain('data-slot="inbox-pane" data-focus="all"')
    expect(draw('/approvals')).toContain('data-slot="inbox-pane" data-focus="decisions"')
    expect(draw('/mail')).toContain('data-slot="rail"')
    expect(draw('/mail')).toContain('data-slot="mail-pane"')
    expect(draw('/mail')).toContain('data-slot="sidebar-shell"')
    expect(draw('/activity')).toContain('data-slot="activity-pane"')
    expect(draw('/briefing')).toContain('data-slot="briefing-pane"')
    expect(draw('/schedule')).toContain('data-slot="schedule-pane"')
  })

  test('Dataroom (/dataroom), eSign (/esign, /sign), and CapTable (/captable) mount cleanly inside the app shell', async () => {
    draw('/dataroom')
    draw('/esign')
    draw('/sign')
    draw('/captable')
    await new Promise((r) => setTimeout(r, 0))

    expect(draw('/dataroom')).toContain('data-slot="dataroom-pane"')
    expect(draw('/esign')).toContain('data-slot="esign-pane"')
    expect(draw('/sign')).toContain('data-slot="esign-pane"')
    expect(draw('/captable')).toContain('data-slot="captable-pane"')
  })
})

describe('the pane keeps one gap all round', () => {
  const frame = (html: string) => html.match(/<div[^>]*data-slot="frame"[^>]*>/)![0]

  test('the panels leave the same gap above, below and at the end, in every app and under a window’s bar', () => {
    for (const path of ['/chat', '/dev', '/beta', '/tabs']) {
      for (const tag of [frame(draw(path)), frame(draw(path, undefined, {}))]) {
        expect(tag).toContain('data-pt="var(--pane-gap)"')
        expect(tag).toContain('data-pb="var(--pane-gap)"')
        expect(tag).toContain('data-pe="var(--pane-gap)"')
      }
    }
  })

  test('only a desktop window draws a bar, with Back and Forward; the web draws none above the panels', () => {
    const web = draw('/chat')
    expect(web).not.toContain('data-slot="title-bar"')
    expect(web).not.toContain('data-slot="back"')
    expect(web).not.toContain('data-slot="forward"')
    const window = draw('/chat', undefined, {})
    expect(window).toContain('data-slot="title-bar"')
    expect(window).toContain('data-slot="back"')
    expect(window).toContain('data-slot="forward"')
  })
})

describe('top-right floating shell chrome inset (--hanzo-shell-top-right-inset)', () => {
  test('normalizes numeric and string insets and exposes the canonical CSS custom property', () => {
    expect(SHELL_TOP_RIGHT_INSET_VAR).toBe('--hanzo-shell-top-right-inset')
    expect(formatTopRightInset(124)).toBe('124px')
    expect(formatTopRightInset(0)).toBe('0px')
    expect(formatTopRightInset(-10)).toBe('0px')
    expect(formatTopRightInset('112px')).toBe('112px')
    expect(formatTopRightInset('  ')).toBeUndefined()
    expect(formatTopRightInset(undefined)).toBeUndefined()
  })

  test('reserves inline-end padding on embedded workspace headers so shell pane toggles never overlap Share/Publish', () => {
    expect(SHELL_TOP_RIGHT_INSET_CSS).toContain('[data-slot="window"] [data-slot="workspace-bar"]')
    expect(SHELL_TOP_RIGHT_INSET_CSS).toContain('var(--hanzo-shell-top-right-inset, 0px)')
    expect(SHELL_TOP_RIGHT_INSET_CSS).toContain('padding-inline-end:')

    const withInset = draw('/chat', undefined, undefined, 124)
    expect(withInset).toContain('data-shell-top-right-inset="124px"')
    const withoutInset = draw('/chat')
    expect(withoutInset).not.toContain('data-shell-top-right-inset=')
  })
})

describe('the window tells Chat whether it stands in the visual viewport (view.ts Followed)', () => {
  // On a phone with no bar the window is fixed at the visual viewport (`$max-md`), so it is the
  // one lift over the keyboard and Chat turns the composer's own lift off. Anywhere else the
  // window keeps 100dvh and the composer lifts itself.
  test('a phone with no bar: yes', () => {
    state.md = false
    expect(draw('/chat')).toContain('data-followed="true"')
  })
  test('a tablet or wider: no', () => {
    state.md = true
    expect(draw('/chat')).toContain('data-followed="false"')
  })
  test('a desktop window with a bar, even narrow: no', () => {
    state.md = false
    expect(draw('/chat', undefined, {})).toContain('data-followed="false"')
  })
})
