import { describe, expect, test } from 'vitest'
import {
  FLEET_ENDPOINTS,
  fetchFleetOverview,
  filterFleetOverviewByScope,
  formatElapsed,
  type FleetHttpJson,
} from './fleetOverview'

function makeHttp(routes: Record<string, () => unknown | Promise<unknown>>): FleetHttpJson {
  return async <T,>({ path }: { path: string }) => {
    const handler = routes[path]
    if (!handler) {
      const err = Object.assign(new Error(`Not found: ${path}`), { status: 404 })
      throw err
    }
    return (await handler()) as T
  }
}

describe('fleetOverview data aggregation', () => {
  test('aggregates all three slices in parallel from live endpoints', async () => {
    const now = 1_760_000_000_000
    const http = makeHttp({
      [FLEET_ENDPOINTS.agents]: () => ({
        agents: [
          { id: 'ag-1', name: 'Dev Agent', status: 'active', org: 'hanzo' },
          { id: 'ag-2', name: 'Ops Agent', status: 'paused', org: 'lux' },
        ],
      }),
      [FLEET_ENDPOINTS.agentRuns]: () => ({
        runs: [
          {
            id: 'run-1',
            agentName: 'Dev Agent',
            org: 'hanzo',
            task: 'Ship fleet overview panel',
            status: 'running',
            startedAt: now - 95_000,
            sessionId: 'sess-1',
          },
        ],
      }),
      [FLEET_ENDPOINTS.autoRuns]: () => ({
        runs: [
          {
            id: 'auto-1',
            flowName: 'Release gate',
            org: 'lux',
            status: 'WAITING_APPROVAL',
            startTime: now - 180_000,
            approval: { id: 'apr-99' },
          },
        ],
      }),
      [FLEET_ENDPOINTS.platformHealth]: () => ({
        nodes: [
          { name: 'evo', status: 'healthy', role: 'gpu' },
          { name: 'dgx', status: 'healthy', role: 'gpu' },
          { name: 'van', status: 'healthy', role: 'edge' },
        ],
        services: {
          cloud: 'ok',
          s3: 'ok',
          sql: 'ok',
          datastore: 'ok',
          git: 'ok',
          mail: 'ok',
          markets: 'ok',
          ingress: 'ok',
        },
      }),
      [FLEET_ENDPOINTS.builds]: () => ({
        builds: [{ id: 'b-1', name: 'hanzoai/app', status: 'succeeded', org: 'hanzo' }],
      }),
      [FLEET_ENDPOINTS.sites]: () => ({
        sites: [
          { id: 's-1', slug: 'hanzo-app', name: 'hanzo.app', liveUrl: 'https://hanzo.app', status: 'live', org: 'hanzo', updatedAt: now - 10_000 },
          { id: 's-2', slug: 'lux-network', name: 'lux.network', liveUrl: 'https://lux.network', status: 'live', org: 'lux', updatedAt: now - 20_000 },
        ],
      }),
      [FLEET_ENDPOINTS.sentinelProjects]: () => ({
        projects: [
          { id: 'p-1', name: 'cloud-api', org: 'hanzo', unresolvedCount: 2, severity: 'warning' },
          { id: 'p-2', name: 'lux-rpc', org: 'lux', unresolvedCount: 0, severity: 'info' },
        ],
      }),
    })

    const snap = await fetchFleetOverview(http, undefined, now)

    expect(snap.updatedAt).toBe(now)
    expect(snap.agenticTeam.status).toBe('ready')
    expect(snap.agenticTeam.data?.activeAgentsCount).toBe(1)
    expect(snap.agenticTeam.data?.totalAgentsCount).toBe(2)
    expect(snap.agenticTeam.data?.activeRuns.map((r) => [r.id, r.status])).toEqual([
      ['auto-1', 'waiting_decision'],
      ['run-1', 'working'],
    ])
    expect(snap.agenticTeam.data?.activeRuns[0]?.href).toBe('/approvals/apr-99')
    expect(snap.agenticTeam.data?.activeRuns[1]?.href).toBe('/work?session=sess-1')

    expect(snap.infrastructure.status).toBe('ready')
    expect(snap.infrastructure.data?.allHealthy).toBe(true)
    expect(snap.infrastructure.data?.healthyNodes).toBe(3)
    expect(snap.infrastructure.data?.healthyServices).toBe(8)
    expect(snap.infrastructure.data?.healthyTotal).toBe(11)
    expect(snap.infrastructure.data?.totalUnits).toBe(11)

    expect(snap.surfaces.status).toBe('ready')
    expect(snap.surfaces.data?.sitesCount).toBe(2)
    expect(snap.surfaces.data?.openAlertsCount).toBe(2)

    // Org scope filter narrows agents, runs, sites, and alerts to current org.
    const hanzoOnly = filterFleetOverviewByScope(snap, 'org', 'hanzo')
    expect(hanzoOnly.agenticTeam.data?.activeAgentsCount).toBe(1)
    expect(hanzoOnly.agenticTeam.data?.totalAgentsCount).toBe(1)
    expect(hanzoOnly.agenticTeam.data?.activeRuns.map((r) => r.id)).toEqual(['run-1'])
    expect(hanzoOnly.surfaces.data?.sitesCount).toBe(1)
    expect(hanzoOnly.surfaces.data?.sites[0]?.name).toBe('hanzo.app')
    expect(hanzoOnly.surfaces.data?.openAlertsCount).toBe(2)
  })

  test('partial API failure keeps healthy slices visible and marks ONLY the failed slice as error', async () => {
    const http = makeHttp({
      [FLEET_ENDPOINTS.agents]: () => [{ id: 'ag-1', name: 'Builder', status: 'active' }],
      [FLEET_ENDPOINTS.agentRuns]: () => [],
      [FLEET_ENDPOINTS.autoRuns]: () => [],
      [FLEET_ENDPOINTS.platformHealth]: () => {
        throw Object.assign(new Error('platform gateway 503'), { status: 503 })
      },
      [FLEET_ENDPOINTS.builds]: () => {
        throw Object.assign(new Error('build service 503'), { status: 503 })
      },
      [FLEET_ENDPOINTS.sites]: () => [{ id: 's-1', name: 'hanzo.app', status: 'live' }],
      [FLEET_ENDPOINTS.sentinelProjects]: () => {
        throw Object.assign(new Error('sentinel timeout'), { status: 504 })
      },
    })

    const snap = await fetchFleetOverview(http)

    // Healthy slice 1 remains ready
    expect(snap.agenticTeam.status).toBe('ready')
    expect(snap.agenticTeam.data?.activeAgentsCount).toBe(1)

    // Failed slice 2 reports honest error and never fabricates 0/0 healthy
    expect(snap.infrastructure.status).toBe('error')
    expect(snap.infrastructure.data).toBeNull()
    expect(snap.infrastructure.error).toContain('platform gateway 503')

    // Slice 3 keeps healthy sites visible and marks sentinel count as null (never 0) with partialError
    expect(snap.surfaces.status).toBe('ready')
    expect(snap.surfaces.data?.sitesCount).toBe(1)
    expect(snap.surfaces.data?.openAlertsCount).toBeNull()
    expect(snap.surfaces.partialError).toContain('sentinel timeout')
  })

  test('surfaces degraded nodes, unhealthy services, and queued/failed builds while supporting compact platform health', async () => {
    const degradedHttp = makeHttp({
      [FLEET_ENDPOINTS.agents]: () => [],
      [FLEET_ENDPOINTS.agentRuns]: () => [],
      [FLEET_ENDPOINTS.autoRuns]: () => [],
      [FLEET_ENDPOINTS.platformHealth]: () => ({
        nodes: [
          { name: 'evo', status: 'healthy' },
          { name: 'dgx', status: 'degraded', detail: 'GPU thermal throttle' },
        ],
        services: {
          cloud: 'ok',
          mail: { status: 'unhealthy', message: 'SMTP relay unreachable' },
        },
      }),
      [FLEET_ENDPOINTS.builds]: () => ({
        builds: [
          { id: 'b-fail', name: 'hanzoai/cloud', status: 'failed' },
          { id: 'b-q', name: 'hanzoai/team', status: 'queued' },
        ],
      }),
      [FLEET_ENDPOINTS.sites]: () => [],
      [FLEET_ENDPOINTS.sentinelProjects]: () => [],
    })

    const degraded = await fetchFleetOverview(degradedHttp)
    expect(degraded.infrastructure.data?.allHealthy).toBe(false)
    expect(degraded.infrastructure.data?.healthyTotal).toBe(2)
    expect(degraded.infrastructure.data?.totalUnits).toBe(4)
    expect(degraded.infrastructure.data?.degradedNodes.map((n) => n.name)).toEqual(['dgx'])
    expect(degraded.infrastructure.data?.degradedServices.map((s) => s.name)).toEqual(['mail'])
    expect(degraded.infrastructure.data?.failedBuilds.map((b) => b.id)).toEqual(['b-fail'])
    expect(degraded.infrastructure.data?.queuedBuilds.map((b) => b.id)).toEqual(['b-q'])

    // Compact live `/v1/platform/health` shape: `{ service: "platform", status: "ok", k8s: true, crd: true }`
    const compactHttp = makeHttp({
      [FLEET_ENDPOINTS.platformHealth]: () => ({ service: 'platform', status: 'ok', k8s: true, crd: true }),
    })
    const compact = await fetchFleetOverview(compactHttp)
    expect(compact.infrastructure.status).toBe('ready')
    expect(compact.infrastructure.data?.allHealthy).toBe(true)
    expect(compact.infrastructure.data?.healthyServices).toBe(3)
    expect(compact.infrastructure.data?.totalServices).toBe(3)
    // Missing endpoints report unavailable cleanly (never error or fabricated 0)
    expect(compact.agenticTeam.status).toBe('unavailable')
    expect(compact.surfaces.status).toBe('unavailable')
  })

  test('formatElapsed produces concise durations', () => {
    const now = 1_760_000_000_000
    expect(formatElapsed(now - 18_000, now)).toBe('18s')
    expect(formatElapsed(now - 134_000, now)).toBe('2m 14s')
    expect(formatElapsed(now - 3_900_000, now)).toBe('1h 05m')
    expect(formatElapsed(0, now)).toBe('just now')
  })
})
