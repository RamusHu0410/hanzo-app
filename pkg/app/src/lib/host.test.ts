import { describe, expect, test, vi } from 'vitest'
import { SECTIONS } from '@hanzo/dev/route'
import { app, BETA, CAPTABLE, captable, CHAT, DATAROOM, dataroom, DEV, design, dev, ESIGN, esign, flow, follow, INBOX, inbox, LEARN, learn, MAIL, mail, page, paged, place, resume, SETTINGS, settings, studio, talk, visit } from './host'
import { configure } from '../where'

const RUN = `sess_${'0123456789abcdef'.repeat(2)}`
const FLOW = `flow_${'0123456789abcdef'.repeat(2)}`
const THREAD = '1790205245190697166-000014'

describe('the app is two roots of paths', () => {
  test('Chat is /chat, and a conversation is a path under it', () => {
    expect(talk()).toBe(CHAT)
    expect(talk(null)).toBe('/chat')
    expect(talk(THREAD)).toBe(`/chat/${THREAD}`)
    expect(talk('a b/c')).toBe('/chat/a%20b%2Fc')
  })

  test('Dev is /dev, and every builder address is a path under it', () => {
    expect(app('')).toBe(DEV)
    expect(app(RUN)).toBe(`/dev/run/${RUN}`)
    expect(app('hanzo/circle')).toBe('/dev/projects/hanzo/circle')
    expect(app('my-site')).toBe('/dev/projects/my-site')
    expect(app('-/projects')).toBe('/dev/projects')
    expect(app('/-/projects/')).toBe('/dev/projects')
    expect(app('-/sync')).toBe('/dev/sync')
    expect(app('-/issues')).toBe('/dev/issues')
    expect(app('-/artifacts')).toBe('/library')
    expect(app('-/templates')).toBe('/dev/templates')
    expect(app('-/automations')).toBe('/dev/automations')
    expect(app(`-/automations/${FLOW}`)).toBe(`/dev/automations/${FLOW}`)
    expect(app('-/settings/machines')).toBe('/dev/machines')
    expect(app('-/settings/environments')).toBe('/dev/environments')
    expect(app('-/customize')).toBe('/dev/customize')
    expect(app('-/customize/connectors')).toBe('/dev/customize/connectors')
    expect(app('-/plans')).toBe('/dev/plans')
    expect(app('../../etc'), 'what is not an address is New').toBe(DEV)
  })

  test('a path reads back as the place that wrote it', () => {
    expect(place('/chat')).toEqual({ mode: 'chat', thread: null })
    expect(place('/chat/')).toEqual({ mode: 'chat', thread: null })
    expect(place(talk(THREAD))).toEqual({ mode: 'chat', thread: THREAD })
    expect(place(talk('a b/c'))).toEqual({ mode: 'chat', thread: 'a b/c' })
    for (const at of ['', RUN, 'hanzo/circle', 'my-site', '-/projects', '-/sync', '-/settings/machines', '-/settings/environments', '-/customize/plugins', `-/automations/${FLOW}`, '-/plans'])
      expect(place(app(at)), at || 'New').toEqual({ mode: 'dev', at })
    expect(place('/dev/elsewhere'), 'a path under /dev that names nothing is New').toEqual({ mode: 'dev', at: '' })
    expect(place('/dev/codebase'), 'the retired Codebase is New').toEqual({ mode: 'dev', at: '' })
  })

  test('chat thread paths are never misrouted as Dev project slugs (hanzo-inc/app issue 528)', () => {
    const chatId = 't-mwsfr4dak3eyk3x0'
    expect(place(`/dev/projects/chat/${chatId}`)).toEqual({ mode: 'chat', thread: chatId })
    expect(place(`/dev/projects/chat/${chatId}/`)).toEqual({ mode: 'chat', thread: chatId })
    expect(page(`/dev/projects/chat/${chatId}`)).toBe('/chat/:id')
    expect(app(`/chat/${chatId}`)).toBe(`/chat/${chatId}`)
    expect(app(`chat/${chatId}`)).toBe(`/chat/${chatId}`)
    expect(app('/chat')).toBe('/chat')
    expect(dev(`chat/${chatId}`)).toBe('/dev')
    // Real Dev projects under /dev/projects/ remain unaffected.
    expect(place('/dev/projects/hanzo/circle')).toEqual({ mode: 'dev', at: 'hanzo/circle' })
    expect(place('/dev/projects/my-site')).toEqual({ mode: 'dev', at: 'my-site' })
  })

  test('Settings is one tree at /settings, the host\'s own pages, and no builder section is written under /dev', () => {
    expect(settings()).toBe(SETTINGS)
    expect(settings('general')).toBe('/settings')
    expect(settings('organization')).toBe('/settings/organization')
    expect(settings('members')).toBe('/settings/organization/members')
    expect(settings('billing')).toBe('/settings/organization/billing')
    expect(settings('usage')).toBe('/settings/organization/usage')
    expect(settings('keys')).toBe('/settings/organization/keys')
    for (const none of ['account', 'privacy', 'memory', 'notifications', 'integrations', 'toString', '__proto__']) {
      expect(paged(none), none).toBe(false)
      expect(settings(none), `${none} has no page of its own: General`).toBe(SETTINGS)
    }
    expect(app('-/settings')).toBe('/settings')
    expect(app('-/settings/usage')).toBe('/settings/organization/usage')
    expect(app('-/settings/members')).toBe('/settings/organization/members')
    expect(app('-/settings/notifications')).toBe('/settings')
    for (const s of SECTIONS) expect(app(`-/settings/${s}`), s).not.toMatch(/^\/dev\/settings/)
    for (const p of [settings(), settings('usage'), settings('organization')]) expect(place(p), `${p} is no place in the app`).toBeNull()
  })

  test('a move reaches an address of the app by its history, and any other page through the router', () => {
    const pushState = vi.fn()
    const replaceState = vi.fn()
    vi.stubGlobal('window', { location: { pathname: '/chat', search: '' }, history: { pushState, replaceState } })
    const router = { push: vi.fn(), replace: vi.fn() }
    visit(router, app('-/projects'))
    expect(pushState).toHaveBeenCalledWith(null, '', '/dev/projects')
    visit(router, app('-/settings/billing'))
    expect(router.push).toHaveBeenCalledWith('/settings/organization/billing')
    visit(router, settings(), true)
    expect(router.replace).toHaveBeenCalledWith('/settings')
    expect(pushState).toHaveBeenCalledTimes(1)
    expect(replaceState).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  test("a plugin's move from Chat lands in Dev, wherever in Chat it was picked", () => {
    const pushState = vi.fn()
    const open = vi.fn()
    for (const pathname of ['/', '/chat', `/chat/${THREAD}`]) {
      vi.stubGlobal('window', { location: { pathname, search: '' }, history: { pushState, replaceState: vi.fn() }, open })
      follow(RUN)
      expect(pushState, pathname).toHaveBeenLastCalledWith(null, '', `/dev/run/${RUN}`)
      follow('my-site')
      expect(pushState, pathname).toHaveBeenLastCalledWith(null, '', '/dev/projects/my-site')
      follow('-/customize/plugins')
      expect(pushState, pathname).toHaveBeenLastCalledWith(null, '', '/dev/customize/plugins')
    }
    follow('https://github.com/hanzoai/cli/pull/1')
    expect(open).toHaveBeenCalledWith('https://github.com/hanzoai/cli/pull/1', '_blank', 'noopener,noreferrer')
    expect(pushState).toHaveBeenCalledTimes(9)
    vi.unstubAllGlobals()
  })

  test('what is not the app is no place', () => {
    for (const p of ['/chat/shared', '/chat/a/b', '/developers', '/chatter', '/pricing', '/devices'])
      expect(place(p), p).toBeNull()
  })

  test('analytics counts a record as its kind', () => {
    expect(page('/chat')).toBe('/chat')
    expect(page(talk(THREAD))).toBe('/chat/:id')
    expect(page(app(RUN))).toBe('/dev/run/:id')
    expect(page(app('hanzo/circle'))).toBe('/dev/projects/:org/:repo')
    expect(page(app('my-site'))).toBe('/dev/projects/:slug')
    expect(page(app(`-/automations/${FLOW}`))).toBe('/dev/automations/:id')
    expect(page(app('-/automations/new'))).toBe('/dev/automations/new')
    expect(page('/dev/projects')).toBe('/dev/projects')
    expect(page('/dev/settings/machines'), 'counted at the path that writes it').toBe('/dev/machines')
    expect(page('/pricing')).toBe('/pricing')
  })

  test('the door opens a run, a repository or a site and nothing else, on the host the app is on', () => {
    expect(dev()).toBe('/dev')
    expect(dev(RUN)).toBe(`/dev/run/${RUN}`)
    expect(dev('hanzo/circle')).toBe('/dev/projects/hanzo/circle')
    expect(dev('my-site')).toBe('/dev/projects/my-site')
    for (const odd of ['https://evil.example', '//evil.example', '../etc', 'a/b/c', '-/settings', 'Mega Shop']) expect(dev(odd), odd).toBe('/dev')
    configure({ site: 'https://hanzo.ai' })
    expect(dev(RUN)).toBe(`https://hanzo.ai/dev/run/${RUN}`)
    configure({ site: '' })
  })
})

describe('Design is the third root', () => {
  test('/tabs is Tabs, drawn in the app, and only /tabs', () => {
    expect(place('/tabs')).toEqual({ mode: 'tabs' })
    expect(place('/tabs/')).toEqual({ mode: 'tabs' })
    expect(place('/tabs/x'), 'Tabs has no addresses of its own').toBeNull()
    expect(page('/tabs')).toBe('/tabs')
    expect(place('/beta')).toEqual({ mode: 'beta' })
    expect(place('/beta/')).toEqual({ mode: 'beta' })
    expect(page('/beta')).toBe(BETA)
  })

  test('a path under /design is Design at its own address, and Design writes it back', () => {
    expect(place('/design')).toEqual({ mode: 'design', at: '' })
    expect(place('/design/c/abc')).toEqual({ mode: 'design', at: 'c/abc' })
    expect(design('')).toBe('/design')
    expect(design('/explore')).toBe('/design/explore')
  })

  test('Studio (/studio) is a first-class root distinct from Design (/design), and writes back under /studio', () => {
    expect(place('/studio')).toEqual({ mode: 'studio', at: '' })
    expect(place('/studio/')).toEqual({ mode: 'studio', at: '' })
    expect(place('/studio/c/abc')).toEqual({ mode: 'studio', at: 'c/abc' })
    expect(page('/studio')).toBe('/studio')
    expect(page('/studio/c/abc')).toBe('/studio')
    expect(studio('')).toBe('/studio')
    expect(studio('/explore')).toBe('/studio/explore')
    expect(place('/studios'), 'a neighbour of /studio is not Studio').toBeNull()
  })

  test("Design's own Library is gone: its old address opens the app's one Library", () => {
    expect(place('/design/library')).toEqual(place('/library'))
    expect(place('/studio/library')).toEqual(place('/library'))
  })

  test('Flow (/flow) and its subroutes resolve cleanly and write back', () => {
    expect(place('/flow')).toEqual({ mode: 'flow', at: '' })
    expect(place('/flow/')).toEqual({ mode: 'flow', at: '' })
    expect(place('/flow/scheduled')).toEqual({ mode: 'flow', at: 'scheduled' })
    expect(place('/flow/runs')).toEqual({ mode: 'flow', at: 'runs' })
    expect(place('/flow/templates')).toEqual({ mode: 'flow', at: 'templates' })
    expect(page('/flow')).toBe('/flow')
    expect(page('/flow/scheduled')).toBe('/flow')
    expect(flow('')).toBe('/flow')
    expect(flow('scheduled')).toBe('/flow/scheduled')
    expect(flow('/runs')).toBe('/flow/runs')
  })

  test('Learn (/learn and /learn/:slug) routes resolve cleanly and write back', () => {
    expect(LEARN).toBe('/learn')
    expect(place('/learn')).toEqual({ mode: 'learn', slug: null })
    expect(place('/learn/')).toEqual({ mode: 'learn', slug: null })
    expect(place('/learn/kai-training-decision-models')).toEqual({ mode: 'learn', slug: 'kai-training-decision-models' })
    expect(place('/learn/build-your-ai-company/')).toEqual({ mode: 'learn', slug: 'build-your-ai-company' })
    expect(page('/learn')).toBe('/learn')
    expect(page('/learn/kai-training-decision-models')).toBe('/learn/:slug')
    expect(learn()).toBe('/learn')
    expect(learn('continuous-improvement')).toBe('/learn/continuous-improvement')
    expect(learn('/kai-training-decision-models/')).toBe('/learn/kai-training-decision-models')
  })

  test('Unified Inbox (/inbox) and Hanzo Mail (/mail) resolve as first-class routes', () => {
    expect(INBOX).toBe('/inbox')
    expect(MAIL).toBe('/mail')
    expect(place('/inbox')).toEqual({ mode: 'inbox' })
    expect(place('/inbox/')).toEqual({ mode: 'inbox' })
    expect(place('/inbox/approvals')).toEqual({ mode: 'inbox', focus: 'decisions' })
    expect(place('/mail')).toEqual({ mode: 'mail', at: '' })
    expect(place('/mail/')).toEqual({ mode: 'mail', at: '' })
    expect(place('/mail/drafts')).toEqual({ mode: 'mail', at: 'drafts' })
    expect(page('/inbox')).toBe('/inbox')
    expect(page('/mail')).toBe('/mail')
    expect(inbox()).toBe('/inbox')
    expect(inbox('approvals')).toBe('/inbox/approvals')
    expect(mail()).toBe('/mail')
    expect(mail('drafts')).toBe('/mail/drafts')
  })

  test('Dataroom (/dataroom), eSign (/esign, /sign), and CapTable (/captable) resolve as first-class routes', () => {
    expect(DATAROOM).toBe('/dataroom')
    expect(ESIGN).toBe('/esign')
    expect(CAPTABLE).toBe('/captable')
    expect(place('/dataroom')).toEqual({ mode: 'dataroom', at: '' })
    expect(place('/dataroom/dr_1')).toEqual({ mode: 'dataroom', at: 'dr_1' })
    expect(place('/esign')).toEqual({ mode: 'esign', at: '' })
    expect(place('/sign')).toEqual({ mode: 'esign', at: '' })
    expect(place('/esign/env_1')).toEqual({ mode: 'esign', at: 'env_1' })
    expect(place('/captable')).toEqual({ mode: 'captable', at: '' })
    expect(place('/captable/rounds')).toEqual({ mode: 'captable', at: 'rounds' })
    expect(page('/dataroom/dr_1')).toBe('/dataroom')
    expect(page('/esign/env_1')).toBe('/esign')
    expect(page('/sign')).toBe('/esign')
    expect(page('/captable/rounds')).toBe('/captable')
    expect(dataroom('dr_1')).toBe('/dataroom/dr_1')
    expect(esign('env_1')).toBe('/esign/env_1')
    expect(captable('rounds')).toBe('/captable/rounds')
  })
})

// Locked Home + Inbox (Pulse layer) IA (hanzo-inc/app issue 650):
// `/` is Home everywhere (including hanzo.app), `/inbox` & `/approvals` route to unified Inbox,
// `/activity`, `/briefing`, and `/schedule` are first-class routes, and Chat stays at `/chat`.
describe('Home + Inbox (Pulse layer) routes are canonical across all hosts', () => {
  const at = (hostname: string) => vi.stubGlobal('window', { location: { hostname }, localStorage: { getItem: () => null } })

  test('on hanzo.app and every other host, `/` is Home and Chat is `/chat`', () => {
    for (const host of ['hanzo.app', 'hanzo.team', 'cloud.hanzo.ai', 'localhost']) {
      at(host)
      try {
        expect(talk(), host).toBe(CHAT)
        expect(place('/'), host).toEqual({ mode: 'home' })
        expect(place('/home'), host).toEqual({ mode: 'home' })
        expect(place('/inbox'), host).toEqual({ mode: 'inbox' })
        expect(place('/approvals'), host).toEqual({ mode: 'inbox', focus: 'decisions' })
        expect(place('/approvals/apr_1'), host).toEqual({ mode: 'inbox', focus: 'decisions', itemId: 'apr_1' })
        expect(place('/activity'), host).toEqual({ mode: 'activity' })
        expect(place('/briefing'), host).toEqual({ mode: 'briefing' })
        expect(place('/schedule'), host).toEqual({ mode: 'schedule' })
        expect(place(CHAT), host).toEqual({ mode: 'chat', thread: null })
        expect(talk(THREAD), host).toBe(`${CHAT}/${THREAD}`)
        expect(place(`${CHAT}/${THREAD}`), host).toEqual({ mode: 'chat', thread: THREAD })
        expect(resume(), host).toBe('/')
      } finally {
        vi.unstubAllGlobals()
      }
    }
  })
})
