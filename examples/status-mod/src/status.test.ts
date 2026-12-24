import { describe, expect, it, vi } from 'vitest'
import { validateMod } from '@hanzo/mod'
import { ago, health, readStatus, runtimeOf, summarize, STALE, type StatusClient } from './status'

const NOW = Date.parse('2026-12-10T12:00:00Z')

function client(over: Partial<{ machines: unknown; models: unknown; caps: { status: number; body: unknown } | Error }> = {}): StatusClient {
  const fail = (v: unknown) => v instanceof Error
  return {
    machines: { list: vi.fn(async () => { if (fail(over.machines)) throw over.machines; return (over.machines ?? []) as never }) },
    models: { list: vi.fn(async () => { if (fail(over.models)) throw over.models; return (over.models ?? []) as never }) },
    http: {
      raw: vi.fn(async () => {
        const caps = over.caps ?? { status: 200, body: { placement: 'private', capabilities: { chat: { available: true, streaming: true } } } }
        if (caps instanceof Error) throw caps
        return new Response(JSON.stringify(caps.body), { status: caps.status })
      }),
    },
  }
}

describe('readStatus', () => {
  it('makes the three /v1 reads through the client', async () => {
    const c = client({ machines: [{ id: 'm1' }], models: [{ id: 'enso', object: 'model' }] })
    const s = await readStatus(c, undefined, () => NOW)
    expect(c.http.raw).toHaveBeenCalledWith(expect.objectContaining({ path: '/v1/platform/capabilities' }))
    expect(s).toEqual({
      machines: { ok: true, value: [{ id: 'm1' }] },
      models: { ok: true, value: [{ id: 'enso', object: 'model' }] },
      runtime: { ok: true, value: { placement: 'private', lanes: { chat: { available: true, streaming: true } } } },
      at: NOW,
    })
  })

  it('names a read that failed and keeps the others', async () => {
    const s = await readStatus(client({ machines: new Error('401 Unauthorized'), caps: { status: 503, body: {} } }), undefined, () => NOW)
    expect(s.machines).toEqual({ ok: false, error: '401 Unauthorized' })
    expect(s.runtime).toEqual({ ok: false, error: 'capabilities answered 503' })
    expect(s.models).toEqual({ ok: true, value: [] })
  })
})

describe('the readings', () => {
  it('folds capabilities to a placement and lanes', () => {
    expect(runtimeOf(null)).toEqual({ placement: 'unknown', lanes: {} })
    expect(runtimeOf({ placement: 'cloud', capabilities: { agents: { available: 'yes' }, chat: {} } })).toEqual({
      placement: 'cloud',
      lanes: { agents: { available: false }, chat: { available: false } },
    })
  })

  it("reads a machine's health from status, sessions and metric age", () => {
    const fresh = new Date(NOW - 1000).toISOString()
    const old = new Date(NOW - STALE - 1000).toISOString()
    expect(health({ id: 'a', status: 'online', metricsAt: fresh }, NOW)).toBe('online')
    expect(health({ id: 'b', status: 'online', running: 2 }, NOW)).toBe('busy')
    expect(health({ id: 'c', status: 'online', metricsAt: old }, NOW)).toBe('stale')
    expect(health({ id: 'd', status: 'offline', running: 1 }, NOW)).toBe('offline')
    expect(health({ id: 'e' }, NOW)).toBe('unknown')
  })

  it('summarizes the fleet', () => {
    const s = summarize([{ id: 'a', status: 'ready' }, { id: 'b', status: 'online', running: 3 }, { id: 'c', status: 'down' }], NOW)
    expect(s).toEqual({ total: 3, running: 3, byHealth: { online: 1, busy: 1, stale: 0, offline: 1, unknown: 0 } })
  })

  it('says how long ago', () => {
    expect(ago(NOW, NOW)).toBe('just now')
    expect(ago(NOW - 42_000, NOW)).toBe('42s ago')
    expect(ago(NOW - 3 * 60_000, NOW)).toBe('3m ago')
    expect(ago(NOW - 2 * 3_600_000, NOW)).toBe('2h ago')
  })
})

describe('the descriptor', () => {
  it('is a valid mod at /status with a Pane and a Bar', async () => {
    vi.doMock('./Pane', () => ({ Pane: () => null }))
    vi.doMock('./Bar', () => ({ Bar: () => null }))
    const { statusMod } = await import('./index')
    expect(validateMod(statusMod)).toEqual([])
    expect(statusMod).toMatchObject({ id: 'status', path: '/status' })
    expect(typeof statusMod.Bar).toBe('function')
  })
})
