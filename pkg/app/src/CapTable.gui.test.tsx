// @vitest-environment happy-dom
// Hanzo CapTable — real @hanzo/gui + @hanzo/ui rendering test covering loading/empty/error/populated states,
// real 31-route Go backend contract (/classes, /shares, /options, /safes, /plans, /rounds, nested /summary in USD),
// write actions, Vesting Calculator, Exit Waterfall Simulator, and CSV/OCF export.
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount, tap, type Mounted } from '../vitest.real'
import { CapTable } from './CapTable'

let at: Mounted
let calls: Array<{ method: string; path: string; body?: unknown }>

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function settle(ms = 120) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function typeInto(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 40))
  })
}

beforeEach(() => {
  calls = []
})

afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

describe('Hanzo CapTable (@hanzo/gui workspace)', () => {
  test('handles loading, error + Retry recovery, and empty ledger state cleanly', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    let attempt = 0

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'https://api.test').pathname
      calls.push({ method: init?.method ?? 'GET', path })
      if (attempt === 0) {
        await gate
        return json({ error: 'CapTable ledger unreachable' }, 503)
      }
      if (path === '/v1/captable/summary') {
        return json({
          totals: { outstandingShares: 0, grantedOptions: 0, fullyDilutedShares: 0, stakeholders: 0, shareClasses: 0 },
          byShareClass: [],
          byStakeholder: [],
          convertibles: { safes: 0, notes: 0 },
          rounds: { count: 0, totalRaised: 0 },
        })
      }
      return json({ items: [] })
    })

    at = await mount()
    await at.draw(
      createElement(CapTable, {
        requestContext: { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch },
      }),
    )

    expect(document.querySelector('[data-slot="captable-loading"]')).not.toBeNull()

    release()
    await settle(180)
    expect(document.querySelector('[data-slot="captable-error"]')).not.toBeNull()

    attempt = 1
    await tap(document.querySelector('[data-slot="captable-error-action"]')!)
    await settle(180)
    expect(document.querySelector('[data-slot="captable-empty"]')).not.toBeNull()
  })

  test('renders real Go nested summary in USD dollars, all 6 tabs, write actions, Modeling, and CSV/OCF export', async () => {
    const stakeholders = [
      {
        id: 'sh_1',
        name: 'Founder Holdings LLC',
        email: 'founder@hanzo.ai',
        type: 'FOUNDER',
        shares: 8_000_000,
        fullyDilutedShares: 8_000_000,
        ownershipPct: 80.0,
        fullyDilutedPct: 66.67,
      },
      {
        id: 'sh_2',
        name: 'Horizon Ventures',
        email: 'ops@horizon.vc',
        type: 'INVESTOR',
        shares: 2_000_000,
        fullyDilutedShares: 2_000_000,
        ownershipPct: 20.0,
        fullyDilutedPct: 16.67,
      },
    ]

    const classes = [
      { id: 'sc_common', name: 'Common Stock', type: 'COMMON', authorizedShares: 10_000_000, issuedShares: 8_000_000, pricePerShare: 0.1 },
      { id: 'sc_pref', name: 'Series Seed Preferred', type: 'PREFERRED', authorizedShares: 3_000_000, issuedShares: 2_000_000, pricePerShare: 1.25, liquidationPreference: '1x non-participating', seniority: 1 },
    ]

    const rounds: Array<Record<string, unknown>> = [
      {
        id: 'rd_seed',
        name: 'Seed Round',
        preMoneyValuation: 10_000_000,
        amountRaised: 2_500_000,
        postMoneyValuation: 12_500_000,
        pricePerShare: 1.25,
        status: 'CLOSED',
      },
    ]

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'https://api.test').pathname
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method, path, body })

      if (method === 'GET' && path === '/v1/captable/company') {
        return json({ id: 'co_1', name: 'Hanzo AI Inc.', jurisdiction: 'DE', currency: 'USD' })
      }

      if (method === 'GET' && path === '/v1/captable/summary') {
        return json({
          company: { name: 'Hanzo AI Inc.' },
          totals: {
            outstandingShares: 10_000_000,
            grantedOptions: 550_000,
            fullyDilutedShares: 12_000_000,
            authorizedShares: 15_000_000,
            optionPoolAuthorized: 2_000_000,
            optionPoolAvailable: 1_450_000,
            stakeholders: 2,
            shareClasses: 2,
          },
          byShareClass: [
            { id: 'sc_common', name: 'Common Stock', type: 'COMMON', shares: 8_000_000, ownershipPct: 66.67 },
            { id: 'sc_pref', name: 'Series Seed Preferred', type: 'PREFERRED', shares: 2_000_000, ownershipPct: 16.67 },
            { id: 'sc_pool', name: '2026 Equity Incentive Pool', type: 'OPTION_POOL', shares: 2_000_000, ownershipPct: 16.66 },
          ],
          convertibles: { safes: 500_000, notes: 0 },
          rounds: { count: 1, totalRaised: 2_500_000, latestValuation: 12_500_000, pricePerShare: 1.25 },
        })
      }

      if (method === 'GET' && path === '/v1/captable/stakeholders') return json({ stakeholders })
      if (method === 'POST' && path === '/v1/captable/stakeholders') {
        const created = {
          id: 'sh_new',
          name: body.name,
          email: body.email,
          type: body.type,
          shares: 0,
          fullyDilutedShares: 0,
          ownershipPct: 0,
          fullyDilutedPct: 0,
        }
        stakeholders.unshift(created)
        return json(created, 201)
      }

      if (method === 'GET' && path === '/v1/captable/classes') return json({ classes })
      if (method === 'POST' && path === '/v1/captable/classes') {
        const created = { id: 'sc_new', ...body, issuedShares: 0 }
        classes.push(created)
        return json(created, 201)
      }

      if (method === 'GET' && path === '/v1/captable/plans') {
        return json({ plans: [{ id: 'pl_1', name: '2026 Plan', authorizedShares: 2_000_000, grantedShares: 550_000, availableShares: 1_450_000 }] })
      }

      if (method === 'GET' && path === '/v1/captable/shares') {
        return json({
          shares: [
            { id: 'cert_1', certificateNumber: 'CS-001', stakeholderId: 'sh_1', stakeholderName: 'Founder Holdings LLC', shareClassId: 'sc_common', shareClassName: 'Common Stock', shares: 8_000_000, status: 'ACTIVE' },
          ],
        })
      }

      if (method === 'GET' && path === '/v1/captable/options') {
        return json({
          options: [
            { id: 'grant_1', grantNumber: 'OPT-014', stakeholderId: 'sh_emp', stakeholderName: 'Senior Engineer', shareClassName: '2026 Equity Incentive Pool', shares: 550_000, vestedShares: 137_500, status: 'ACTIVE' },
          ],
        })
      }

      if (method === 'GET' && path === '/v1/captable/safes') {
        return json({
          safes: [
            { id: 'safe_1', kind: 'SAFE_POST_MONEY', stakeholderName: 'Frontier Syndicate', principal: 500_000, valuationCap: 25_000_000, discountPct: 20, status: 'OUTSTANDING' },
          ],
        })
      }

      if (method === 'GET' && path === '/v1/captable/convertibles') return json({ convertibles: [] })

      if (method === 'GET' && path === '/v1/captable/rounds') return json({ rounds })
      if (method === 'POST' && path === '/v1/captable/rounds') {
        const created = {
          id: 'rd_a',
          name: body.name,
          preMoneyValuation: body.preMoneyValuation,
          amountRaised: body.amountRaised,
          postMoneyValuation: body.preMoneyValuation + body.amountRaised,
          status: 'OPEN',
        }
        rounds.unshift(created)
        return json(created, 201)
      }
      if (method === 'POST' && path === '/v1/captable/rounds/rd_a/close') {
        return json({ id: 'rd_a', name: 'Series A', preMoneyValuation: 40_000_000, amountRaised: 10_000_000, postMoneyValuation: 50_000_000, status: 'CLOSED' })
      }

      return json({})
    })

    at = await mount()
    await at.draw(
      createElement(CapTable, {
        requestContext: { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch },
      }),
    )
    await settle(180)

    // Verify top-right chrome clearance header & dedicated toolbar
    expect(document.querySelector('[data-slot="workspace-bar"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="captable-toolbar"]')).not.toBeNull()

    // Verify canonical routes were hit (never /share-classes or /certificates)
    expect(calls.some((c) => c.path === '/v1/captable/classes')).toBe(true)
    expect(calls.some((c) => c.path === '/v1/captable/shares')).toBe(true)
    expect(calls.some((c) => c.path === '/v1/captable/options')).toBe(true)
    expect(calls.some((c) => c.path === '/v1/captable/safes')).toBe(true)
    expect(calls.some((c) => c.path === '/v1/captable/share-classes' || c.path === '/v1/captable/certificates')).toBe(false)

    // Summary metrics & ownership breakdown (real USD dollars parsed accurately — never $0.00)
    const summaryText = document.querySelector('[data-slot="captable-summary"]')?.textContent ?? ''
    expect(summaryText).toContain('12,000,000')
    expect(summaryText).toContain('$2.50M')
    expect(summaryText).toContain('$12.50M')
    expect(summaryText).toContain('Common Stock')
    expect(summaryText).toContain('66.67%')

    // Stakeholders tab & Add Stakeholder action
    expect(document.querySelector('[data-slot="captable-panel-stakeholders"]')?.textContent).toContain('Founder Holdings LLC')
    await tap(document.querySelector('[data-slot="captable-add-stakeholder-btn"]')!)
    await settle(80)
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Stakeholder name"]')!, 'Quantum Capital')
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Stakeholder email"]')!, 'deals@quantum.vc')
    await tap(document.querySelector('[data-slot="captable-add-stakeholder-submit"]')!)
    await settle(160)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/captable/stakeholders')).toBe(true)
    expect(document.body.textContent).toContain('Quantum Capital')

    // Share Classes tab
    await tap(document.querySelector('[data-slot="captable-tab-classes"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="captable-panel-classes"]')?.textContent).toContain('1x non-participating')

    // Shares & Options tab
    await tap(document.querySelector('[data-slot="captable-tab-certificates"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="captable-panel-certificates"]')?.textContent).toContain('OPT-014')

    // SAFEs & Notes tab
    await tap(document.querySelector('[data-slot="captable-tab-convertibles"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="captable-panel-convertibles"]')?.textContent).toContain('Frontier Syndicate')
    expect(document.querySelector('[data-slot="captable-panel-convertibles"]')?.textContent).toContain('SAFE_POST_MONEY')

    // Funding Rounds tab: Create Round + Close Round
    await tap(document.querySelector('[data-slot="captable-create-round-btn"]')!)
    await settle(80)
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Round name"]')!, 'Series A')
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Pre-money valuation (USD)"]')!, '40000000')
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Amount raised (USD)"]')!, '10000000')
    await tap(document.querySelector('[data-slot="captable-create-round-submit"]')!)
    await settle(160)

    const roundCall = calls.find((c) => c.method === 'POST' && c.path === '/v1/captable/rounds')
    expect(roundCall?.body).toMatchObject({
      name: 'Series A',
      preMoneyValuation: 40_000_000,
      amountRaised: 10_000_000,
    })
    expect(document.querySelector('[data-slot="captable-panel-rounds"]')?.textContent).toContain('Series A')

    await tap(document.querySelector('[data-slot="captable-round-close-btn"]')!)
    await settle(140)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/captable/rounds/rd_a/close')).toBe(true)

    // Modeling tab: Vesting Calculator + Exit Waterfall Simulator
    await tap(document.querySelector('[data-slot="captable-tab-modeling"]')!)
    await settle(100)
    expect(document.querySelector('[data-slot="captable-vesting-calculator"]')?.textContent).toContain('180,000')
    expect(document.querySelector('[data-slot="captable-waterfall-simulator"]')?.textContent).toContain('$50.00M')

    // Export CSV & OCF buttons
    await tap(document.querySelector('[data-slot="captable-export-csv-btn"]')!)
    await settle(60)
    expect(document.querySelector('[data-slot="captable-status-banner"]')?.textContent).toContain('CSV')

    await tap(document.querySelector('[data-slot="captable-export-ocf-btn"]')!)
    await settle(60)
    expect(document.querySelector('[data-slot="captable-status-banner"]')?.textContent).toContain('OCF v1.0.0')
  })
})
