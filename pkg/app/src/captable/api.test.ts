import { describe, expect, test, vi } from 'vitest'
import {
  addRoundInvestment,
  closeFundingRound,
  createConvertible,
  createFundingRound,
  createOptionPlan,
  createSafe,
  createShareClass,
  deleteOption,
  deleteSafe,
  deleteShares,
  deleteStakeholder,
  getCapTableSummary,
  getCompany,
  grantOptions,
  issueShares,
  listConvertibles,
  listFundingRounds,
  listOptionPlans,
  listOptions,
  listSafes,
  listShareClasses,
  listShares,
  normalizeShareClass,
  normalizeStakeholder,
  normalizeSummary,
  transferShares,
  updateCompany,
  updateShareClass,
  updateStakeholder,
} from './api'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('CapTable 31-route backend contract (hanzoai/cloud/apps/captable)', () => {
  test('parses real Go backend nested /summary payload with USD dollar totals', () => {
    const parsed = normalizeSummary({
      company: { name: 'Hanzo Labs Inc.' },
      totals: {
        outstandingShares: 10_000_000,
        grantedOptions: 1_200_000,
        fullyDilutedShares: 12_000_000,
        authorizedShares: 15_000_000,
        stakeholders: 8,
        shareClasses: 3,
      },
      byStakeholder: [
        { stakeholderId: 'sh_1', name: 'Founder', shares: 8_000_000, options: 0, fullyDiluted: 8_000_000, ownershipPct: 80, fullyDilutedPct: 66.67 },
      ],
      byShareClass: [
        { id: 'sc_common', name: 'Common', type: 'COMMON', shares: 8_000_000, authorizedShares: 10_000_000, ownershipPct: 66.67 },
        { id: 'sc_seed', name: 'Series Seed', type: 'PREFERRED', shares: 2_000_000, authorizedShares: 3_000_000, ownershipPct: 16.67 },
      ],
      convertibles: {
        safes: 750_000, // $750k in USD dollars
        notes: 250_000,
      },
      rounds: {
        count: 2,
        totalRaised: 5_000_000, // $5.00M in USD dollars
        latestValuation: 25_000_000, // $25.00M in USD dollars
        pricePerShare: 2.5,
      },
    })

    expect(parsed.companyName).toBe('Hanzo Labs Inc.')
    expect(parsed.totalIssuedShares).toBe(10_000_000)
    expect(parsed.grantedOptions).toBe(1_200_000)
    expect(parsed.fullyDilutedShares).toBe(12_000_000)
    expect(parsed.totalRaisedCents).toBe(500_000_000)
    expect(parsed.latestValuationCents).toBe(2_500_000_000)
    expect(parsed.pricePerShareCents).toBe(250)
    expect(parsed.safesTotalCents).toBe(75_000_000)
    expect(parsed.notesTotalCents).toBe(25_000_000)
    expect(parsed.ownershipByClass).toHaveLength(2)
    expect(parsed.byStakeholder).toHaveLength(1)
  })

  test('computes real share class issued %, optionPoolAvailable, and currentRelationship badges from real Go backend wire shape', () => {
    const summary = normalizeSummary({
      company: { name: 'Hanzo AI Inc.' },
      totals: {
        outstandingShares: 12_000_000,
        grantedOptions: 850_000,
        fullyDilutedShares: 12_850_000,
        authorizedShares: 15_000_000,
        stakeholders: 4,
        shareClasses: 3,
      },
      byShareClass: [
        { shareClassId: 'sc_common', name: 'Common Stock', classType: 'COMMON', authorized: 10_000_000, issued: 10_000_000 },
        { shareClassId: 'sc_pref', name: 'Series Seed Preferred', classType: 'PREFERRED', authorized: 3_000_000, issued: 2_000_000 },
        { shareClassId: 'sc_pool', name: '2026 Option Pool', classType: 'OPTION_POOL', authorized: 2_000_000, issued: 850_000 },
      ],
      rounds: { count: 1, totalRaised: 15_000_000, latestValuation: 150_000_000, pricePerShare: 7.5 },
    })

    expect(summary.ownershipByClass[0]!.shares).toBe(10_000_000)
    expect(summary.ownershipByClass[0]!.ownershipPct).toBeCloseTo(77.82, 2)
    expect(summary.ownershipByClass[1]!.shares).toBe(2_000_000)
    expect(summary.ownershipByClass[1]!.ownershipPct).toBeCloseTo(15.56, 2)
    expect(summary.ownershipByClass[2]!.shares).toBe(850_000)
    expect(summary.ownershipByClass[2]!.ownershipPct).toBeCloseTo(6.61, 2)
    expect(summary.optionPoolAuthorized).toBe(2_000_000)
    expect(summary.optionPoolAvailable).toBe(1_150_000)
    expect(summary.latestValuationCents).toBe(15_000_000_000)

    const cls = normalizeShareClass({
      shareClassId: 'sc_common',
      name: 'Common Stock',
      classType: 'COMMON',
      authorized: 10_000_000,
      issued: 10_000_000,
    })
    expect(cls.id).toBe('sc_common')
    expect(cls.authorizedShares).toBe(10_000_000)
    expect(cls.issuedShares).toBe(10_000_000)

    expect(
      normalizeStakeholder({ id: 'sh_1', name: 'Zach Kelling', type: 'INDIVIDUAL', currentRelationship: 'FOUNDER' }).type,
    ).toBe('FOUNDER')
    expect(
      normalizeStakeholder({ id: 'sh_2', name: 'Lead Engineer', type: 'INDIVIDUAL', currentRelationship: 'EMPLOYEE' }).type,
    ).toBe('EMPLOYEE')
    expect(
      normalizeStakeholder({ id: 'sh_3', name: 'Strategic Advisor', type: 'INDIVIDUAL', currentRelationship: 'ADVISOR' }).type,
    ).toBe('ADVISOR')
    expect(
      normalizeStakeholder({ id: 'sh_4', name: 'General Counsel', type: 'INDIVIDUAL', currentRelationship: 'OFFICER' }).type,
    ).toBe('OFFICER')
    expect(
      normalizeStakeholder({ id: 'sh_5', name: 'Independent Director', type: 'INDIVIDUAL', currentRelationship: 'BOARD_MEMBER' }).type,
    ).toBe('BOARD_MEMBER')
    expect(
      normalizeStakeholder({ id: 'sh_6', name: 'Horizon Ventures', type: 'INSTITUTION', currentRelationship: 'INVESTOR' }).type,
    ).toBe('INVESTOR')
  })

  test('hits canonical /classes, /plans, /shares, /shares/transfer, /options, /safes, /rounds/* routes', async () => {
    const calls: Array<{ method: string; path: string; body?: unknown }> = []
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method, path, body })
      return json({ id: 'ok_1', name: 'Test', totals: { outstandingShares: 100 }, rounds: { totalRaised: 1_000_000 } })
    })
    const ctx = { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch }

    await getCompany(ctx)
    await updateCompany({ name: 'Hanzo' }, ctx)
    await getCapTableSummary(ctx)
    await updateStakeholder('sh_1', { name: 'Updated' }, ctx)
    await deleteStakeholder('sh_1', ctx)
    await listShareClasses(ctx)
    await createShareClass({ name: 'Seed', type: 'PREFERRED', authorizedShares: 2_000_000 }, ctx)
    await updateShareClass('sc_1', { authorizedShares: 3_000_000 }, ctx)
    await listOptionPlans(ctx)
    await createOptionPlan({ name: '2026 Plan', authorizedShares: 1_000_000 }, ctx)
    await listShares(ctx)
    await issueShares({ stakeholderId: 'sh_1', shareClassId: 'sc_1', shares: 1000 }, ctx)
    await transferShares({ fromStakeholderId: 'sh_1', toStakeholderId: 'sh_2', shareClassId: 'sc_1', shares: 500 }, ctx)
    await deleteShares('cert_1', ctx)
    await listOptions(ctx)
    await grantOptions({ stakeholderId: 'sh_1', shares: 50_000, exercisePrice: 0.25 }, ctx)
    await deleteOption('opt_1', ctx)
    await listSafes(ctx)
    await createSafe({ stakeholderName: 'VC', principal: 250_000, valuationCap: 10_000_000 }, ctx)
    await deleteSafe('safe_1', ctx)
    await listConvertibles(ctx)
    await createConvertible({ stakeholderName: 'Angel', principal: 100_000, interestRatePct: 6 }, ctx)
    await listFundingRounds(ctx)
    await createFundingRound({ name: 'Series A', preMoneyValuation: 20_000_000, amountRaised: 5_000_000 }, ctx)
    await addRoundInvestment('rd_1', { stakeholderId: 'sh_1', amount: 1_000_000 }, ctx)
    await closeFundingRound('rd_1', {}, ctx)

    const sigs = calls.map((c) => `${c.method} ${c.path}`)
    expect(sigs).toContain('GET /v1/captable/company')
    expect(sigs).toContain('PUT /v1/captable/company')
    expect(sigs).toContain('GET /v1/captable/classes')
    expect(sigs).toContain('POST /v1/captable/classes')
    expect(sigs).toContain('PATCH /v1/captable/classes/sc_1')
    expect(sigs).toContain('GET /v1/captable/plans')
    expect(sigs).toContain('POST /v1/captable/plans')
    expect(sigs).toContain('GET /v1/captable/shares')
    expect(sigs).toContain('POST /v1/captable/shares')
    expect(sigs).toContain('POST /v1/captable/shares/transfer')
    expect(sigs).toContain('DELETE /v1/captable/shares/cert_1')
    expect(sigs).toContain('GET /v1/captable/options')
    expect(sigs).toContain('POST /v1/captable/options')
    expect(sigs).toContain('DELETE /v1/captable/options/opt_1')
    expect(sigs).toContain('GET /v1/captable/safes')
    expect(sigs).toContain('POST /v1/captable/safes')
    expect(sigs).toContain('DELETE /v1/captable/safes/safe_1')
    expect(sigs).toContain('POST /v1/captable/rounds/rd_1/investments')
    expect(sigs).toContain('POST /v1/captable/rounds/rd_1/close')
    // Must NEVER call deprecated paths
    expect(sigs.some((s) => s.includes('/share-classes') || s.includes('/certificates'))).toBe(false)
  })
})
