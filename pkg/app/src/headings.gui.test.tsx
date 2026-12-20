// @vitest-environment happy-dom
// Every app view has exactly one <h1> that names it, and every button in the Flow builder has an accessible name.
// Drawn with the real kit, as a browser does.
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount, type Mounted } from '../vitest.real'

vi.mock('./host', () => ({
  useHost: () => ({ path: '/flow', router: { push: () => {}, replace: () => {}, back: () => {}, forward: () => {} } }),
}))
vi.mock('./lib/api', () => ({ api: () => 'https://api.hanzo.ai' }))
vi.mock('./lib/session', () => ({ bearer: () => 'tok', org: () => 'hanzo' }))
vi.mock('./lib/ai', async (real) => ({ ...(await real<typeof import('./lib/ai')>()), useAi: () => ({ client: null, ready: false }) }))
vi.mock('@hanzo/iam/react', () => ({ useIam: () => ({ user: null, isAuthenticated: false, config: { serverUrl: 'https://hanzo.id' } }), useIamToken: () => ({ token: null }) }))

import { FlowPane } from './flow/FlowPane'
import { FlowInspector } from './flow/FlowInspector'
import { FLOW_TEMPLATES, instantiateTemplate } from './flow/templates'
import { writeLocalFlows } from './flow/api'
import { Science } from './science/Science'
import { Bots } from './bots/Bots'
import { Thread } from './bots/Thread'

let at: Mounted
// No view here may reach the network: every request answers 404.
beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } })))
})
afterEach(async () => {
  await at?.done()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const h1s = () => [...document.querySelectorAll('h1')].map((h) => (h.textContent ?? '').trim())
const unnamed = () =>
  [...document.querySelectorAll<HTMLElement>('button, [role="button"]')]
    .filter((b) => !(b.textContent ?? '').trim() && !b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby') && !b.getAttribute('title'))
    .map((b) => b.outerHTML.slice(0, 120))

describe('Flow', () => {
  test('has one h1 naming the flow, and the builder renders no unnamed button', async () => {
    const flow = instantiateTemplate(FLOW_TEMPLATES[0]!)
    expect(flow.nodes.length).toBeGreaterThan(1)
    writeLocalFlows([flow], 'hanzo')
    at = await mount()
    await at.draw(createElement(FlowPane, { path: `/flow/${flow.id}` } as never))
    expect(h1s()).toEqual([flow.name])
    expect(unnamed()).toEqual([])
    await at.draw(
      createElement(FlowInspector, {
        collapsed: false,
        onToggleCollapse: () => {},
        flow,
        selectedNode: flow.nodes[1],
        onUpdateFlow: () => {},
        onUpdateNode: () => {},
        onDeleteNode: () => {},
        onConnectNodes: () => {},
        onDeleteEdge: () => {},
      } as never),
    )
    expect(unnamed()).toEqual([])
    // The Schedule switch of the Flow inspector, and the Scheduled list's.
    const scheduled = instantiateTemplate(FLOW_TEMPLATES.find((x) => x.id === 'scheduled-intelligence-brief')!)
    writeLocalFlows([scheduled], 'hanzo')
    await at.draw(createElement(FlowPane, { path: `/flow/${scheduled.id}` } as never))
    expect(unnamed()).toEqual([])
    await at.draw(createElement(FlowPane, { path: '/flow/scheduled' } as never))
    expect(document.querySelector('[data-slot^="scheduled-flow-"]')).not.toBeNull()
    expect(h1s()).toEqual(['Flow'])
    expect(unnamed()).toEqual([])
  })
})

describe('Science', () => {
  test('has one h1', async () => {
    at = await mount()
    await at.draw(createElement(Science as never))
    expect(h1s()).toEqual(['Science'])
  })
})

describe('Bots', () => {
  test('has one h1', async () => {
    at = await mount()
    await at.draw(createElement(Bots as never))
    expect(h1s()).toEqual(['Bots'])
  })

  test('the first-bot prompt is not a second h1 beside the view\'s own', async () => {
    at = await mount()
    await at.draw(
      createElement(Thread as never, {
        bot: null,
        bots: [],
        runs: [],
        pending: null,
        notice: null,
        wrong: null,
        side: false,
        live: true,
        loaded: true,
        onSend: async () => true,
        onDismiss: () => {},
        onSide: () => {},
        onBack: () => {},
        onMake: () => {},
      }),
    )
    expect(document.body.textContent).toContain('Make your first bot')
    expect(h1s()).toEqual([])
  })
})
