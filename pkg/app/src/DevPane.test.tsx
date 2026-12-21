// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'

const captured = vi.hoisted(() => ({
  mode: null as string | null,
  conversation: undefined as string | null | undefined,
  onConversation: null as ((id: string | null) => void) | null,
  onOpenChat: null as ((id: string | null) => void) | null,
  onOpenDev: null as ((id: string | null) => void) | null,
  navigated: [] as { address: string; replace?: boolean }[],
}))

vi.mock('@hanzo/tabs', () => ({ frameUrl: async () => '' }))
vi.mock('@hanzo/i18n/react', () => ({ useI18n: () => ({ t: (s: string) => s }) }))
vi.mock('@hanzo/ui', () => ({ Button: 'button', Text: 'span', XStack: 'div', YStack: 'div' }))
vi.mock('@hanzo/dev/builder', () => ({
  DEV_HANDOFF: 'hanzo.handoff.dev',
  Builder: ({ host }: { host?: { path?: string } }) =>
    createElement('div', { 'data-slot': 'mock-builder', 'data-path': host?.path ?? '' }),
  route: (p: string) => {
    const clean = (p || '').replace(/^\/+|\/+$/g, '')
    if (!clean) return { kind: 'new' }
    if (clean === '-/artifacts') return { kind: 'artifacts' }
    return { kind: 'project', slug: clean }
  },
}))
vi.mock('./core', () => ({
  DevHome: (props: { mode?: string; conversation?: string | null; onConversation?: (id: string | null) => void; onHandoff?: (e: unknown, prompt: string) => void }) => {
    captured.mode = props.mode ?? null
    captured.conversation = props.conversation
    captured.onConversation = props.onConversation ?? null
    return createElement('div', { 'data-slot': 'mock-dev-home', 'data-mode': props.mode ?? '' })
  },
  DevChatList: (props: { onOpen?: (id: string | null) => void }) => {
    captured.onOpenChat = props.onOpen ?? null
    return createElement('div', { 'data-slot': 'mock-chat-list' })
  },
  DevThreadList: (props: { onOpen?: (id: string | null) => void }) => {
    captured.onOpenDev = props.onOpen ?? null
    return createElement('div', { 'data-slot': 'mock-dev-list' })
  },
  DevWorkspace: (props: { thread?: string | null }) =>
    createElement('div', { 'data-slot': 'mock-workspace', 'data-thread': props.thread ?? '' }),
  DevProvider: ({ children }: { children?: unknown }) => children,
}))
vi.mock('./lib/api', () => ({ api: () => 'https://api.test' }))
let session = true
vi.mock('./lib/session', () => ({ bearer: () => 't', org: () => 'hanzo', hasSession: () => session }))
vi.mock('./lib/host', () => ({
  app: (p: string) => (p ? `/dev/${p}` : '/dev'),
  talk: (id?: string) => (id ? `/chat/${encodeURIComponent(id)}` : '/chat'),
  go: (address: string, replace = false) => {
    captured.navigated.push({ address, replace })
  },
}))

import { ChatList, DevInterior, DevList, DevScope, environmentsOf, guestChat, isBuilderSubRoute, Scope, useScope } from './DevPane'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  captured.mode = null
  captured.conversation = undefined
  captured.onConversation = null
  captured.onOpenChat = null
  captured.onOpenDev = null
  captured.navigated.length = 0
  session = true
  window.sessionStorage.clear()
  vi.unstubAllGlobals()
})

const host = { go: () => {}, path: '/dev' } as never
const mac = (id: string) => ({ kind: 'machine', id, label: id, zap: `https://${id}.test`, token: async () => 't' }) as never
const dev = (runtime: unknown) => ({ runtime, environments: [], environment: 'cloud', choose: () => {}, handoff: () => {}, fail: () => {} }) as never
const draw = (value: unknown, el = createElement(DevInterior, { host, path: '/dev' })) =>
  renderToStaticMarkup(createElement(Scope.Provider, { value: value as never }, el))

async function mountScope(value: unknown, el: ReturnType<typeof createElement>) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(createElement(Scope.Provider, { value: value as never }, el))
    await Promise.resolve()
    await Promise.resolve()
  })
  return {
    container,
    unmount: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
}

describe('Dev and Chat interior', () => {
  test('nothing is drawn before the scope is there', () => {
    expect(draw(undefined)).toBe('')
  })
  test('the thread list nests under Dev only once a Mac is in use; before that the shell lists its own', () => {
    expect(draw(dev(null), createElement(DevList, { host, path: '/dev' }))).toBe('')
  })
  test('/dev root without an active runtime renders DevHome (mode="dev") and stays in /dev without chat navigation', async () => {
    const { container, unmount } = await mountScope(
      dev(null),
      createElement(DevInterior, { host: { go: () => {}, path: '' } as never, path: '/dev', mode: 'dev' }),
    )
    const homeEl = container.querySelector('[data-slot="mock-dev-home"]')
    expect(homeEl).not.toBeNull()
    expect(homeEl?.getAttribute('data-mode')).toBe('dev')
    expect(captured.mode).toBe('dev')
    expect(captured.conversation).toBeNull()
    expect(captured.onConversation).toBeNull()
    unmount()
  })
  test('/dev with an active runtime renders DevWorkspace on both /dev root and /dev/thread/<ref>', async () => {
    const atRoot = await mountScope(
      dev(mac('m1')),
      createElement(DevInterior, { host: { go: () => {}, path: '' } as never, path: '/dev', mode: 'dev' }),
    )
    expect(atRoot.container.querySelector('[data-slot="mock-workspace"]')).not.toBeNull()
    atRoot.unmount()

    const atThread = await mountScope(
      dev(mac('m1')),
      createElement(DevInterior, { host: { go: () => {}, path: 'thread/th-42' } as never, path: '/dev/thread/th-42', mode: 'dev' }),
    )
    const ws = atThread.container.querySelector('[data-slot="mock-workspace"]')
    expect(ws).not.toBeNull()
    expect(ws?.getAttribute('data-thread')).toBe('th-42')
    atThread.unmount()
  })
  test('explicit Builder sub-routes (/dev/artifacts, /dev/projects/...) still render @hanzo/dev/builder Builder', () => {
    expect(draw(dev(null), createElement(DevInterior, { host: { go: () => {}, path: '-/artifacts' } as never, path: '/dev/artifacts', mode: 'dev' }))).toContain('data-slot="mock-builder"')
    expect(draw(dev(mac('m1')), createElement(DevInterior, { host: { go: () => {}, path: '-/artifacts' } as never, path: '/dev/artifacts', mode: 'dev' }))).toContain('data-slot="mock-builder"')
    expect(draw(dev(null), createElement(DevInterior, { host: { go: () => {}, path: 'projects/hanzo/app' } as never, path: '/dev/projects/hanzo/app', mode: 'dev' }))).toContain('data-slot="mock-builder"')
    expect(isBuilderSubRoute('-/artifacts')).toBe(true)
    expect(isBuilderSubRoute('projects/hanzo/app')).toBe(true)
    expect(isBuilderSubRoute('')).toBe(false)
    expect(isBuilderSubRoute('chat/t-123')).toBe(false)
  })
})

describe('guestChat', () => {
  test('a guest at Chat gets the Chat surface, not the Dev core: the core sends a turn on the account, and a guest has none', () => {
    session = false
    expect(guestChat('chat')).toBe(true)
  })
  test('a signed-in reader keeps the Dev core at Chat', () => {
    session = true
    expect(guestChat('chat')).toBe(false)
  })
  test('Dev keeps the core for everyone, guest or not', () => {
    session = false
    expect(guestChat('dev')).toBe(false)
    session = true
    expect(guestChat('dev')).toBe(false)
  })
})

describe('environments', () => {
  const t = (s: string) => s
  test('Cloud is available when host.token yields a bearer, and unavailable without one; each linked Mac follows, available', () => {
    const unauthed = environmentsOf(t, [mac('mac1'), mac('mac2')], new Set())
    expect(unauthed.map((e) => e.id)).toEqual(['cloud', 'mac1', 'mac2'])
    expect(unauthed[0]).toMatchObject({ kind: 'cloud', available: false, note: 'Not available yet' })
    expect(unauthed[1]).toMatchObject({ kind: 'machine', available: true })

    const authed = environmentsOf(t, [mac('mac1')], new Set(), { token: () => 'jwt' })
    expect(authed[0]).toMatchObject({ kind: 'cloud', available: true })
  })
  test('a Mac that would not pair is not offered again', () => {
    expect(environmentsOf(t, [mac('mac1'), mac('mac2')], new Set(['mac1'])).map((e) => e.id)).toEqual(['cloud', 'mac2'])
  })
  test('no linked Mac leaves Cloud alone, so the composer is still there', () => {
    expect(environmentsOf(t, [], new Set()).map((e) => e.id)).toEqual(['cloud'])
  })
  test('Cloud handoff leases a cell on demand via POST /v1/dev/sessions and navigates to /dev', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const p = new URL(url).pathname
        if (p === '/v1/devices') return Response.json({ devices: [] })
        if (p === '/v1/dev/sessions') return Response.json({ id: 'cell-1', zap: 'https://cell.test/zap', sandbox: 'sb-1' })
        return new Response('', { status: 404 })
      }),
    )
    let seen: ReturnType<typeof useScope>
    const Probe = () => {
      seen = useScope()
      return null
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const authedHost = { api: 'https://api.test', org: 'hanzo', token: () => 'jwt', path: '', go: () => {} } as never
    await act(async () => {
      root.render(createElement(DevScope, { active: true, path: '/chat', host: authedHost }, createElement(Probe)))
    })
    expect(seen?.runtime).toBeNull()
    expect(seen?.environments[0]).toMatchObject({ id: 'cloud', available: true })
    await act(async () => {
      await seen?.handoff(seen.environments[0]!, 'Fix failing tests')
    })
    expect(seen?.runtime).toMatchObject({ kind: 'cell', id: 'cell-1', sandbox: 'sb-1' })
    expect(captured.navigated).toEqual([{ address: '/dev', replace: false }])
    expect(window.sessionStorage.getItem('hanzo.handoff.dev')).toBe(JSON.stringify({ prompt: 'Fix failing tests' }))
    act(() => root.unmount())
    container.remove()
  })

  test('Cloud handoff throws actionable 402 error without navigating or storing handoff prompt', async () => {
    window.sessionStorage.removeItem('hanzo.handoff.dev')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const p = new URL(url).pathname
        if (p === '/v1/devices') return Response.json({ devices: [] })
        if (p === '/v1/dev/sessions') {
          return Response.json(
            { detail: 'a dev lease costs 34 cents for its first hour and this wallet holds 0' },
            { status: 402 },
          )
        }
        return new Response('', { status: 404 })
      }),
    )
    let seen: ReturnType<typeof useScope>
    const Probe = () => {
      seen = useScope()
      return null
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const authedHost = { api: 'https://api.test', org: 'worringantje', token: () => 'jwt', path: '', go: () => {} } as never
    await act(async () => {
      root.render(createElement(DevScope, { active: true, path: '/dev', host: authedHost }, createElement(Probe)))
    })
    await expect(seen?.handoff(seen.environments[0]!, 'Fix prod')).rejects.toThrow(
      'a dev lease costs 34 cents for its first hour and this wallet holds 0',
    )
    expect(seen?.runtime).toBeNull()
    expect(captured.navigated).toEqual([])
    expect(window.sessionStorage.getItem('hanzo.handoff.dev')).toBeNull()
    act(() => root.unmount())
    container.remove()
  })

  test('DevScope fetches /v1/devices once without aborting when host object identity churns with the same api/org/token', async () => {
    const signals: AbortSignal[] = []
    let machineCalls = 0
    let deleteCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const p = new URL(url).pathname
        if (p === '/v1/devices') {
          machineCalls++
          if (init?.signal) signals.push(init.signal)
          return Response.json({ devices: [{ id: 'src_ra', name: 'ra', state: 'online', zap: 'https://zap.hanzo.ai/v1/dev/zap/src_ra' }] })
        }
        if (p === '/v1/dev/sessions' && init?.method === 'POST') {
          return Response.json({ id: 'cell-1', zap: 'https://cell.test/zap', sandbox: 'sb-1' })
        }
        if (p.startsWith('/v1/dev/sessions/') && init?.method === 'DELETE') {
          deleteCalls++
          return new Response('', { status: 204 })
        }
        return new Response('', { status: 404 })
      }),
    )
    let seen: ReturnType<typeof useScope>
    const Probe = () => {
      seen = useScope()
      return null
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const makeHost = (path: string) => ({ api: 'https://api.test', org: 'hanzo', token: () => 'jwt', path, go: () => {} }) as never
    await act(async () => {
      root.render(createElement(DevScope, { active: true, path: '/chat', host: makeHost('/chat') }, createElement(Probe)))
    })
    for (const nextPath of ['/chat', '/dev', '/dev/projects', '/chat/t-1', '/dev']) {
      await act(async () => {
        root.render(createElement(DevScope, { active: true, path: nextPath, host: makeHost(nextPath) }, createElement(Probe)))
      })
    }
    expect(machineCalls).toBe(1)
    expect(signals.every((s) => !s.aborted)).toBe(true)
    expect(seen?.environments.map((e) => e.id)).toEqual(['cloud', 'src_ra'])

    // Leasing a cloud cell must not release it when host identity churns; only on unmount.
    await act(async () => {
      await seen?.handoff(seen.environments[0]!, 'Run tests')
    })
    await act(async () => {
      root.render(createElement(DevScope, { active: true, path: '/dev', host: makeHost('/dev') }, createElement(Probe)))
    })
    expect(deleteCalls).toBe(0)
    act(() => root.unmount())
    expect(deleteCalls).toBe(1)
    container.remove()
  })
})

describe('chat thread navigation (hanzo-inc/app issue 528)', () => {
  const THREAD = 't-mwsfr4dak3eyk3x0'

  async function mount(el: ReturnType<typeof createElement>) {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(createElement(Scope.Provider, { value: dev(null) }, el))
      await Promise.resolve()
      await Promise.resolve()
    })
    return () => {
      act(() => root.unmount())
      container.remove()
    }
  }

  test('posting or opening a chat thread from /, /chat, or /dev/projects/... navigates to /chat/<id>, never via host.go into /dev/projects/chat/<id>', async () => {
    for (const fromPath of ['/', '/chat', '/dev/projects/hanzo/circle']) {
      captured.navigated.length = 0
      const hostGo = vi.fn()
      const testHost = { go: hostGo, path: fromPath } as never
      const unmountHome = await mount(createElement(DevInterior, { host: testHost, path: fromPath, mode: 'chat' }))
      expect(captured.onConversation, fromPath).toBeTypeOf('function')
      act(() => captured.onConversation!(THREAD))
      expect(captured.navigated, fromPath).toEqual([{ address: `/chat/${THREAD}`, replace: false }])
      expect(hostGo, `host.go must never wrap chat thread ${fromPath}`).not.toHaveBeenCalled()
      unmountHome()

      captured.navigated.length = 0
      const unmountList = await mount(createElement(ChatList, { host: testHost, path: fromPath }))
      expect(captured.onOpenChat, fromPath).toBeTypeOf('function')
      act(() => captured.onOpenChat!(THREAD))
      expect(captured.navigated, `ChatList from ${fromPath}`).toEqual([{ address: `/chat/${THREAD}`, replace: false }])
      expect(hostGo, `ChatList host.go must never wrap chat thread ${fromPath}`).not.toHaveBeenCalled()
      unmountList()
    }
  })

  test('landing on a misrouted /dev/projects/chat/t-... URL replaces it with /chat/t-...', async () => {
    const hostGo = vi.fn()
    const testHost = { go: hostGo, path: `chat/${THREAD}` } as never
    const unmount = await mount(createElement(DevInterior, { host: testHost, path: `/dev/projects/chat/${THREAD}`, mode: 'dev' }))
    expect(captured.navigated).toEqual([{ address: `/chat/${THREAD}`, replace: true }])
    expect(hostGo).not.toHaveBeenCalled()
    unmount()
  })
})
