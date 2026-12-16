// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { FleetOverviewHook, FleetOverviewSnapshot } from '../lib/fleetOverview'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const { draw } = vi.hoisted(() => {
  const draw = ({
    children,
    onClick,
    onPress,
    disabled,
    'data-slot': slot,
    'data-slice-status': sliceStatus,
    'data-run-status': runStatus,
    'aria-label': label,
    'aria-pressed': pressed,
    'aria-expanded': expanded,
    render,
  }: {
    children?: ReactNode
    onClick?: () => void
    onPress?: () => void
    disabled?: boolean
    'data-slot'?: string
    'data-slice-status'?: string
    'data-run-status'?: string
    'aria-label'?: string
    'aria-pressed'?: boolean
    'aria-expanded'?: boolean
    render?: unknown
  }) => {
    const isButton = Boolean(onClick || onPress || (render && typeof render === 'object'))
    return createElement(
      isButton ? 'button' : 'div',
      {
        onClick: onClick ?? onPress,
        disabled,
        'data-slot': slot,
        'data-slice-status': sliceStatus,
        'data-run-status': runStatus,
        'aria-label': label,
        'aria-pressed': pressed,
        'aria-expanded': expanded,
      },
      children,
    )
  }
  return { draw }
})

vi.mock('@hanzo/i18n/react', () => ({
  useI18n: () => ({
    t: (s: string, a?: Record<string, unknown>) =>
      s.replace(/\{(\w+)\}/g, (all, k) => (a && k in a ? String(a[k]) : all)),
    locale: 'en-US',
  }),
}))
vi.mock('@hanzo/iam/react', () => ({
  useIam: () => ({ isAuthenticated: false, isLoading: false }),
  useOrganizations: () => ({ currentOrgId: 'hanzo' }),
}))
vi.mock('@hanzo/ui', () => ({ Box: draw, Text: draw, View: draw, XStack: draw, YStack: draw }))
vi.mock('../card', () => ({ CHOSEN: '$raised', INK: '$ink', Quiet: draw, SOFT: '$soft' }))
vi.mock('../lib/ai', () => ({ useAi: () => ({ client: null }) }))
vi.mock('../lib/session', () => ({ hasSession: () => false, org: () => 'hanzo' }))

const { FleetInfraPanel } = await import('./FleetInfraPanel')

function makeOverview(snapshot: FleetOverviewSnapshot, overrides?: Partial<FleetOverviewHook>): FleetOverviewHook {
  return {
    signedIn: true,
    activeOrg: 'hanzo',
    scope: 'all',
    setScope: vi.fn(),
    snapshot,
    refreshing: false,
    refresh: vi.fn(),
    ...overrides,
  }
}

describe('FleetInfraPanel', () => {
  let host: HTMLDivElement

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
  })

  afterEach(() => {
    host.remove()
  })

  test('partial API failure keeps healthy slices visible and marks ONLY the failed slice with an honest error state', () => {
    const overview = makeOverview({
      updatedAt: 1_760_000_000_000,
      agenticTeam: {
        status: 'ready',
        error: null,
        data: {
          activeAgentsCount: 2,
          totalAgentsCount: 3,
          agents: [],
          runs: [],
          activeRuns: [
            {
              id: 'run-42',
              source: 'agent_run',
              agentName: 'Builder Agent',
              org: 'hanzo',
              summary: 'Verify integration tests',
              status: 'working',
              startedAt: Date.now() - 45_000,
              updatedAt: Date.now(),
              href: '/work?session=sess-42',
            },
          ],
        },
      },
      infrastructure: {
        status: 'error',
        data: null,
        error: 'platform health 503',
      },
      surfaces: {
        status: 'ready',
        error: null,
        data: {
          sitesCount: 2,
          sites: [
            { id: 's1', name: 'hanzo.app', deployStatus: 'live', updatedAt: 1000, href: 'https://hanzo.app' },
          ],
          openAlertsCount: 0,
          sentinelProjects: [],
        },
      },
    })

    const html = renderToStaticMarkup(createElement(FleetInfraPanel, { overview }))
    expect(html).toContain('data-slot="fleet-slice-agents" data-slice-status="ready"')
    expect(html).toContain('Builder Agent')
    expect(html).toContain('Verify integration tests')

    expect(html).toContain('data-slot="fleet-slice-infra" data-slice-status="error"')
    expect(html).toContain('platform health 503')
    expect(html).not.toContain('data-slot="fleet-infra-ratio"')

    expect(html).toContain('data-slot="fleet-slice-surfaces" data-slice-status="ready"')
    expect(html).toContain('hanzo.app')
  })

  test('renders zero fake agents, nodes, or sites when loading, empty, or unauthenticated', () => {
    const loadingHtml = renderToStaticMarkup(
      createElement(FleetInfraPanel, {
        overview: makeOverview({
          updatedAt: null,
          agenticTeam: { status: 'loading', data: null, error: null },
          infrastructure: { status: 'loading', data: null, error: null },
          surfaces: { status: 'loading', data: null, error: null },
        }),
      }),
    )
    expect(loadingHtml).toContain('data-slice-status="loading"')
    expect(loadingHtml).not.toContain('data-slot="fleet-agent-run"')
    expect(loadingHtml).not.toContain('data-slot="fleet-degraded-node"')
    expect(loadingHtml).not.toContain('data-slot="fleet-site-item"')
    expect(loadingHtml).not.toContain('evo')
    expect(loadingHtml).not.toContain('dgx')

    const emptyHtml = renderToStaticMarkup(
      createElement(FleetInfraPanel, {
        overview: makeOverview({
          updatedAt: 1_760_000_000_000,
          agenticTeam: {
            status: 'ready',
            error: null,
            data: { activeAgentsCount: 0, totalAgentsCount: 0, agents: [], runs: [], activeRuns: [] },
          },
          infrastructure: {
            status: 'ready',
            error: null,
            data: {
              nodes: [],
              services: [],
              builds: [],
              healthyNodes: 0,
              totalNodes: 0,
              healthyServices: 0,
              totalServices: 0,
              healthyTotal: 0,
              totalUnits: 0,
              degradedNodes: [],
              degradedServices: [],
              queuedBuilds: [],
              failedBuilds: [],
              runningBuilds: [],
              allHealthy: true,
              buildsAvailable: true,
            },
          },
          surfaces: {
            status: 'ready',
            error: null,
            data: { sitesCount: 0, sites: [], openAlertsCount: 0, sentinelProjects: [] },
          },
        }),
      }),
    )
    expect(emptyHtml).toContain('All quiet — no active agent sessions right now.')
    expect(emptyHtml).toContain('No cluster nodes or builds reported.')
    expect(emptyHtml).toContain('None deployed')
    expect(emptyHtml).not.toContain('data-slot="fleet-agent-run"')
    expect(emptyHtml).not.toContain('data-slot="fleet-degraded-node"')
  })

  test('stays calm when all healthy and surfaces degraded nodes, services, and failed builds prominently', () => {
    const healthyHtml = renderToStaticMarkup(
      createElement(FleetInfraPanel, {
        overview: makeOverview({
          updatedAt: 1_760_000_000_000,
          agenticTeam: { status: 'unavailable', data: null, error: null },
          infrastructure: {
            status: 'ready',
            error: null,
            data: {
              nodes: [
                { id: 'evo', name: 'evo', health: 'healthy' },
                { id: 'dgx', name: 'dgx', health: 'healthy' },
              ],
              services: [
                { id: 'cloud', name: 'cloud', health: 'healthy' },
                { id: 'ingress', name: 'ingress', health: 'healthy' },
              ],
              builds: [],
              healthyNodes: 2,
              totalNodes: 2,
              healthyServices: 2,
              totalServices: 2,
              healthyTotal: 4,
              totalUnits: 4,
              degradedNodes: [],
              degradedServices: [],
              queuedBuilds: [],
              failedBuilds: [],
              runningBuilds: [],
              allHealthy: true,
              buildsAvailable: true,
            },
          },
          surfaces: { status: 'unavailable', data: null, error: null },
        }),
      }),
    )
    expect(healthyHtml).toContain('4/4')
    expect(healthyHtml).toContain('data-slot="fleet-infra-healthy"')
    expect(healthyHtml).not.toContain('data-slot="fleet-infra-degraded"')
    expect(healthyHtml).not.toContain('data-slot="fleet-degraded-node"')

    const degradedHtml = renderToStaticMarkup(
      createElement(FleetInfraPanel, {
        overview: makeOverview({
          updatedAt: 1_760_000_000_000,
          agenticTeam: { status: 'unavailable', data: null, error: null },
          infrastructure: {
            status: 'ready',
            error: null,
            data: {
              nodes: [
                { id: 'evo', name: 'evo', health: 'healthy' },
                { id: 'dgx', name: 'dgx', health: 'degraded', detail: 'High memory pressure' },
              ],
              services: [
                { id: 'cloud', name: 'cloud', health: 'healthy' },
                { id: 'mail', name: 'mail', health: 'unhealthy', detail: 'Relay down' },
              ],
              builds: [
                { id: 'b-9', name: 'hanzoai/cloud', status: 'failed', startedAt: 1000, href: '/dev/builds' },
              ],
              healthyNodes: 1,
              totalNodes: 2,
              healthyServices: 1,
              totalServices: 2,
              healthyTotal: 2,
              totalUnits: 4,
              degradedNodes: [{ id: 'dgx', name: 'dgx', health: 'degraded', detail: 'High memory pressure' }],
              degradedServices: [{ id: 'mail', name: 'mail', health: 'unhealthy', detail: 'Relay down' }],
              queuedBuilds: [],
              failedBuilds: [{ id: 'b-9', name: 'hanzoai/cloud', status: 'failed', startedAt: 1000, href: '/dev/builds' }],
              runningBuilds: [],
              allHealthy: false,
              buildsAvailable: true,
            },
          },
          surfaces: { status: 'unavailable', data: null, error: null },
        }),
      }),
    )
    expect(degradedHtml).toContain('2/4')
    expect(degradedHtml).toContain('data-slot="fleet-infra-degraded"')
    expect(degradedHtml).toContain('data-slot="fleet-degraded-node"')
    expect(degradedHtml).toContain('dgx')
    expect(degradedHtml).toContain('data-slot="fleet-degraded-service"')
    expect(degradedHtml).toContain('mail')
    expect(degradedHtml).toContain('data-slot="fleet-attention-build"')
    expect(degradedHtml).toContain('hanzoai/cloud')
  })

  test('supports scope toggle, manual refresh, run navigation, and expandable surfaces/alerts drawer', () => {
    const setScope = vi.fn()
    const refresh = vi.fn()
    const onNavigate = vi.fn()

    const overview = makeOverview(
      {
        updatedAt: 1_760_000_000_000,
        agenticTeam: {
          status: 'ready',
          error: null,
          data: {
            activeAgentsCount: 1,
            totalAgentsCount: 1,
            agents: [],
            runs: [],
            activeRuns: [
              {
                id: 'run-7',
                source: 'agent_run',
                agentName: 'Infra Agent',
                org: 'hanzo',
                summary: 'Rotate ingress TLS',
                status: 'waiting_decision',
                startedAt: Date.now() - 120_000,
                updatedAt: Date.now(),
                href: '/approvals/apr-7',
              },
            ],
          },
        },
        infrastructure: { status: 'unavailable', data: null, error: null },
        surfaces: {
          status: 'ready',
          error: null,
          data: {
            sitesCount: 1,
            sites: [
              { id: 's1', name: 'hanzo.app', deployStatus: 'live', updatedAt: 1000, href: 'https://hanzo.app' },
            ],
            openAlertsCount: 3,
            sentinelProjects: [
              { id: 'p1', name: 'cloud-api', openAlerts: 3, severity: 'critical', lastSeenAt: 1000, href: 'https://sentry.hanzo.ai' },
            ],
          },
        },
      },
      { setScope, refresh },
    )

    const root = createRoot(host)
    act(() => root.render(createElement(FleetInfraPanel, { overview, onNavigate })))

    // Toggle org scope
    const orgBtn = host.querySelector('[data-slot="fleet-scope-org"]') as HTMLButtonElement
    act(() => orgBtn.click())
    expect(setScope).toHaveBeenCalledWith('org')

    // Click refresh
    const refreshBtn = host.querySelector('[data-slot="fleet-refresh"]') as HTMLButtonElement
    act(() => refreshBtn.click())
    expect(refresh).toHaveBeenCalledTimes(1)

    // Click active agent run -> navigates to session/approval href
    const runBtn = host.querySelector('[data-slot="fleet-agent-run"]') as HTMLButtonElement
    act(() => runBtn.click())
    expect(onNavigate).toHaveBeenCalledWith('/approvals/apr-7')

    // Surfaces & Sentinel drawer is collapsed by default, expands on click
    expect(host.querySelector('[data-slot="fleet-surfaces-drawer"]')).toBeNull()
    const toggleBtn = host.querySelector('[data-slot="fleet-surfaces-toggle"]') as HTMLButtonElement
    act(() => toggleBtn.click())
    expect(host.querySelector('[data-slot="fleet-surfaces-drawer"]')).not.toBeNull()
    expect(host.textContent).toContain('cloud-api')
    expect(host.textContent).toContain('3 open')

    act(() => root.unmount())
  })
})
