import { describe, expect, test } from 'vitest'
import {
  addMonthsIso,
  calculateVesting,
  exportCapTableCsv,
  exportCapTableOcf,
  simulateExitWaterfall,
} from './modeling'

describe('CapTable Vesting Schedule Calculator', () => {
  test('enforces 1-year cliff and exact monthly vesting over 48 months', () => {
    const preCliff = calculateVesting({
      totalShares: 480_000,
      startDate: '2025-01-01',
      asOfDate: '2025-12-31',
      cliffMonths: 12,
      totalMonths: 48,
    })
    expect(preCliff.cliffReached).toBe(false)
    expect(preCliff.vestedShares).toBe(0)
    expect(preCliff.unvestedShares).toBe(480_000)
    expect(preCliff.vestedPct).toBe(0)
    expect(preCliff.nextVestDate).toBe('2026-01-01')
    expect(preCliff.nextVestShares).toBe(120_000)

    const atCliff = calculateVesting({
      totalShares: 480_000,
      startDate: '2025-01-01',
      asOfDate: '2026-01-01',
      cliffMonths: 12,
      totalMonths: 48,
    })
    expect(atCliff.cliffReached).toBe(true)
    expect(atCliff.vestedShares).toBe(120_000)
    expect(atCliff.unvestedShares).toBe(360_000)
    expect(atCliff.vestedPct).toBeCloseTo(25, 4)
    expect(atCliff.nextVestDate).toBe('2026-02-01')
    expect(atCliff.nextVestShares).toBe(10_000)

    const at18Months = calculateVesting({
      totalShares: 480_000,
      startDate: '2025-01-01',
      asOfDate: '2026-07-01',
      cliffMonths: 12,
      totalMonths: 48,
    })
    expect(at18Months.vestedShares).toBe(180_000)
    expect(at18Months.unvestedShares).toBe(300_000)
    expect(at18Months.vestedPct).toBeCloseTo(37.5, 4)
    expect(at18Months.nextVestDate).toBe('2026-08-01')

    const fullyVested = calculateVesting({
      totalShares: 480_000,
      startDate: '2025-01-01',
      asOfDate: '2029-01-01',
      cliffMonths: 12,
      totalMonths: 48,
    })
    expect(fullyVested.fullyVested).toBe(true)
    expect(fullyVested.vestedShares).toBe(480_000)
    expect(fullyVested.unvestedShares).toBe(0)
    expect(fullyVested.vestedPct).toBe(100)
    expect(fullyVested.nextVestDate).toBeNull()
  })

  test('clamps month-end dates properly (Jan 31 + 1 month -> Feb 28/29)', () => {
    expect(addMonthsIso('2025-01-31', 1)).toBe('2025-02-28')
    expect(addMonthsIso('2024-01-31', 1)).toBe('2024-02-29')
  })

  test('handles zero cliff and pre-start dates', () => {
    const preStart = calculateVesting({
      totalShares: 100_000,
      startDate: '2026-06-01',
      asOfDate: '2026-01-01',
      cliffMonths: 0,
      totalMonths: 24,
    })
    expect(preStart.vestedShares).toBe(0)
    expect(preStart.nextVestDate).toBe('2026-07-01')
  })
})

describe('CapTable Exit Waterfall Simulator', () => {
  const baseClasses = [
    { id: 'common', name: 'Common', type: 'COMMON' as const, shares: 8_000_000, pricePerShare: 0.01 },
    {
      id: 'seed',
      name: 'Series Seed',
      type: 'PREFERRED' as const,
      shares: 2_000_000,
      pricePerShare: 2.5, // $5M invested, 20% ownership
      liquidationMultiple: 1,
      participating: false,
      seniority: 1,
    },
  ]

  test('non-participating 1x preferred takes preference on low exit and converts on high exit', () => {
    // Low exit ($10M): 20% pro-rata = $2M < $5M preference -> takes $5M preference, common gets $5M
    const low = simulateExitWaterfall({ exitValuation: 10_000_000, shareClasses: baseClasses })
    const lowSeed = low.byClass.find((c) => c.id === 'seed')!
    const lowCommon = low.byClass.find((c) => c.id === 'common')!
    expect(lowSeed.converted).toBe(false)
    expect(lowSeed.totalPayout).toBeCloseTo(5_000_000, 2)
    expect(lowSeed.multiple).toBeCloseTo(1.0, 4)
    expect(lowCommon.totalPayout).toBeCloseTo(5_000_000, 2)
    expect(low.totalDistributed).toBeCloseTo(10_000_000, 2)

    // High exit ($50M): 20% pro-rata = $10M > $5M preference -> converts to common!
    const high = simulateExitWaterfall({ exitValuation: 50_000_000, shareClasses: baseClasses })
    const highSeed = high.byClass.find((c) => c.id === 'seed')!
    const highCommon = high.byClass.find((c) => c.id === 'common')!
    expect(highSeed.converted).toBe(true)
    expect(highSeed.totalPayout).toBeCloseTo(10_000_000, 2)
    expect(highSeed.multiple).toBeCloseTo(2.0, 4)
    expect(highCommon.totalPayout).toBeCloseTo(40_000_000, 2)
    expect(high.totalDistributed).toBeCloseTo(50_000_000, 2)
  })

  test('models participating preferred with double-dip and optional participation cap', () => {
    const participatingClasses = [
      { id: 'common', name: 'Common', type: 'COMMON' as const, shares: 8_000_000, pricePerShare: 0.01 },
      {
        id: 'seriesA',
        name: 'Series A',
        type: 'PREFERRED' as const,
        shares: 2_000_000,
        pricePerShare: 5.0, // $10M invested, 20%
        liquidationMultiple: 1,
        participating: true,
        participationCapMultiple: 3, // caps at $30M if participating; converts above $150M
        seniority: 2,
      },
    ]

    // At $40M: $10M preference + 20% of remaining $30M ($6M) = $16M (< $30M cap)
    const mid = simulateExitWaterfall({ exitValuation: 40_000_000, shareClasses: participatingClasses })
    const midA = mid.byClass.find((c) => c.id === 'seriesA')!
    expect(midA.converted).toBe(false)
    expect(midA.liquidationPayout).toBeCloseTo(10_000_000, 2)
    expect(midA.participationPayout).toBeCloseTo(6_000_000, 2)
    expect(midA.totalPayout).toBeCloseTo(16_000_000, 2)
    expect(mid.totalDistributed).toBeCloseTo(40_000_000, 2)

    // At $200M: converting gives 20% = $40M > $30M participation cap -> converts!
    const huge = simulateExitWaterfall({ exitValuation: 200_000_000, shareClasses: participatingClasses })
    const hugeA = huge.byClass.find((c) => c.id === 'seriesA')!
    expect(hugeA.converted).toBe(true)
    expect(hugeA.totalPayout).toBeCloseTo(40_000_000, 2)
    expect(huge.totalDistributed).toBeCloseTo(200_000_000, 2)
  })

  test('converts SAFEs using valuation cap / discount and rolls up per-stakeholder payouts', () => {
    const res = simulateExitWaterfall({
      exitValuation: 100_000_000,
      shareClasses: baseClasses,
      safes: [
        {
          id: 'safe_1',
          stakeholderId: 'sh_angel',
          stakeholderName: 'Angel Syndicate',
          principal: 1_000_000,
          valuationCap: 20_000_000,
          discountPct: 20,
          kind: 'SAFE_POST_MONEY',
        },
      ],
      stakeholders: [
        { id: 'sh_founder', name: 'Founder', holdings: [{ shareClassId: 'common', shares: 8_000_000 }] },
        { id: 'sh_vc', name: 'Seed VC', holdings: [{ shareClassId: 'seed', shares: 2_000_000 }] },
      ],
    })

    const safeOut = res.convertedSafes[0]!
    expect(safeOut.mode).toBe('CONVERTED')
    // Cap price = $20M / 10M shares = $2/sh -> 500,000 shares -> 500k / 10.5M * $100M ≈ $4.7619M
    expect(safeOut.convertedShares).toBeCloseTo(500_000, 1)
    expect(safeOut.payout).toBeCloseTo((100_000_000 * 500_000) / 10_500_000, 1)
    expect(safeOut.multiple).toBeGreaterThan(4.5)
    expect(res.totalDistributed).toBeCloseTo(100_000_000, 2)
    expect(res.byStakeholder.length).toBe(3)
  })
})

describe('CapTable CSV & OCF v1 Exporters', () => {
  const bundle = {
    company: { id: 'co_1', name: 'Hanzo AI Inc.', jurisdiction: 'DE', currency: 'USD' },
    stakeholders: [
      { id: 'sh_1', name: 'Ada, Lovelace', email: 'ada@hanzo.ai', type: 'FOUNDER' as const, shares: 8_000_000, fullyDilutedShares: 8_000_000, ownershipPct: 80, fullyDilutedPct: 80 },
    ],
    shareClasses: [
      { id: 'sc_1', name: 'Common Stock', type: 'COMMON' as const, authorizedShares: 10_000_000, issuedShares: 8_000_000, parValueCents: 1, pricePerShareCents: 10 },
    ],
    certificates: [
      { id: 'cert_1', certificateNumber: 'CS-001', kind: 'SHARE_CERTIFICATE' as const, stakeholderId: 'sh_1', stakeholderName: 'Ada, Lovelace', shareClassId: 'sc_1', shareClassName: 'Common Stock', shares: 8_000_000, status: 'ACTIVE' as const },
      { id: 'opt_1', certificateNumber: 'OPT-001', kind: 'OPTION_GRANT' as const, stakeholderId: 'sh_1', stakeholderName: 'Ada, Lovelace', shareClassName: 'Option Pool', shares: 100_000, exercisePriceCents: 25, status: 'ACTIVE' as const },
    ],
    convertibles: [
      { id: 'safe_1', kind: 'SAFE_POST_MONEY' as const, stakeholderName: 'Horizon VC', principalCents: 50_000_000, valuationCapCents: 2_000_000_000, discountPct: 20, status: 'OUTSTANDING' as const },
    ],
    rounds: [
      { id: 'rd_1', name: 'Seed', preMoneyValuationCents: 1_000_000_000, amountRaisedCents: 250_000_000, postMoneyValuationCents: 1_250_000_000, status: 'CLOSED' as const },
    ],
  }

  test('exports properly escaped RFC-4180 CSV containing all ledger sections', () => {
    const csv = exportCapTableCsv(bundle)
    expect(csv).toContain('"Ada, Lovelace"')
    expect(csv).toContain('STAKEHOLDER,sh_1')
    expect(csv).toContain('SHARE_CLASS,sc_1')
    expect(csv).toContain('SECURITY,cert_1')
    expect(csv).toContain('CONVERTIBLE,safe_1')
    expect(csv).toContain('ROUND,rd_1')
  })

  test('exports Open Cap Table Format (OCF v1.0.0) JSON manifest', () => {
    const ocf = exportCapTableOcf(bundle, '2026-12-14T00:00:00Z')
    expect(ocf.file_type).toBe('OCF_MANIFEST_FILE')
    expect(ocf.ocf_version).toBe('1.0.0')
    expect(ocf.issuer.legal_name).toBe('Hanzo AI Inc.')
    expect(ocf.stakeholders).toHaveLength(1)
    expect(ocf.stock_classes).toHaveLength(1)
    expect(ocf.transactions.map((tx) => tx.object_type)).toEqual([
      'TX_STOCK_ISSUANCE',
      'TX_EQUITY_COMPENSATION_ISSUANCE',
      'TX_CONVERTIBLE_ISSUANCE',
    ])
  })
})
