// @vitest-environment happy-dom
// Hanzo CapTable — real @hanzo/gui + @hanzo/ui rendering test covering loading/empty/error/populated states,
// ownership & fully-diluted summary, all 5 equity tabs, and add-stakeholder / create-round actions.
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
          totalAuthorizedShares: 0,
          totalIssuedShares: 0,
          fullyDilutedShares: 0,
          optionPoolAuthorized: 0,
          optionPoolAvailable: 0,
          totalRaisedCents: 0,
          latestValuationCents: 0,
          pricePerShareCents: 0,
          ownershipByClass: [],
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

  test('renders ownership & fully-diluted summary, all 5 tabs, and supports Add Stakeholder + Create Round', async () => {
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

    const rounds = [
      {
        id: 'rd_seed',
        name: 'Seed Round',
        preMoneyValuationCents: 1_000_000_000,
        amountRaisedCents: 250_000_000,
        postMoneyValuationCents: 1_250_000_000,
        status: 'CLOSED',
      },
    ]

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'https://api.test').pathname
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method, path, body })

      if (method === 'GET' && path === '/v1/captable/summary') {
        return json({
          companyName: 'Hanzo AI Inc.',
          totalAuthorizedShares: 15_000_000,
          totalIssuedShares: 10_000_000,
          fullyDilutedShares: 12_000_000,
          optionPoolAuthorized: 2_000_000,
          optionPoolAvailable: 1_450_000,
          totalRaisedCents: 250_000_000,
          latestValuationCents: 1_250_000_000,
          pricePerShareCents: 125,
          ownershipByClass: [
            { shareClassId: 'sc_common', name: 'Common Stock', type: 'COMMON', shares: 8_000_000, ownershipPct: 66.67 },
            { shareClassId: 'sc_pref', name: 'Series Seed Preferred', type: 'PREFERRED', shares: 2_000_000, ownershipPct: 16.67 },
            { shareClassId: 'sc_pool', name: '2026 Equity Incentive Pool', type: 'OPTION_POOL', shares: 2_000_000, ownershipPct: 16.66 },
          ],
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

      if (method === 'GET' && path === '/v1/captable/share-classes') {
        return json({
          shareClasses: [
            { id: 'sc_common', name: 'Common Stock', type: 'COMMON', authorizedShares: 10_000_000, issuedShares: 8_000_000, pricePerShareCents: 10 },
            { id: 'sc_pref', name: 'Series Seed Preferred', type: 'PREFERRED', authorizedShares: 3_000_000, issuedShares: 2_000_000, pricePerShareCents: 125, liquidationPreference: '1x non-participating' },
          ],
        })
      }

      if (method === 'GET' && path === '/v1/captable/certificates') {
        return json({
          certificates: [
            { id: 'cert_1', certificateNumber: 'CS-001', kind: 'SHARE_CERTIFICATE', stakeholderId: 'sh_1', stakeholderName: 'Founder Holdings LLC', shareClassName: 'Common Stock', shares: 8_000_000, status: 'ACTIVE' },
            { id: 'grant_1', certificateNumber: 'OPT-014', kind: 'OPTION_GRANT', stakeholderId: 'sh_emp', stakeholderName: 'Senior Engineer', shareClassName: '2026 Equity Incentive Pool', shares: 550_000, vestedShares: 137_500, status: 'ACTIVE' },
          ],
        })
      }

      if (method === 'GET' && path === '/v1/captable/convertibles') {
        return json({
          convertibles: [
            { id: 'safe_1', kind: 'SAFE_POST_MONEY', stakeholderName: 'Frontier Syndicate', principalCents: 50_000_000, valuationCapCents: 2_500_000_000, discountPct: 20, status: 'OUTSTANDING' },
          ],
        })
      }

      if (method === 'GET' && path === '/v1/captable/rounds') return json({ rounds })
      if (method === 'POST' && path === '/v1/captable/rounds') {
        const created = {
          id: 'rd_a',
          name: body.name,
          preMoneyValuationCents: body.preMoneyValuationCents,
          amountRaisedCents: body.amountRaisedCents,
          postMoneyValuationCents: body.preMoneyValuationCents + body.amountRaisedCents,
          status: 'OPEN',
        }
        rounds.unshift(created)
        return json(created, 201)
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

    // Summary metrics & ownership breakdown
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

    // Certificates & Grants tab
    await tap(document.querySelector('[data-slot="captable-tab-certificates"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="captable-panel-certificates"]')?.textContent).toContain('OPT-014')

    // SAFEs & Notes tab
    await tap(document.querySelector('[data-slot="captable-tab-convertibles"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="captable-panel-convertibles"]')?.textContent).toContain('Frontier Syndicate')
    expect(document.querySelector('[data-slot="captable-panel-convertibles"]')?.textContent).toContain('SAFE_POST_MONEY')

    // Funding Rounds tab & Create Round action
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
      preMoneyValuationCents: 4_000_000_000,
      amountRaisedCents: 1_000_000_000,
    })
    expect(document.querySelector('[data-slot="captable-panel-rounds"]')?.textContent).toContain('Series A')
  })
})
