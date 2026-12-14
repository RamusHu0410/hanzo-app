// @vitest-environment happy-dom
// Full End-to-End Interactive Workflow Suite for CapTable, eSign, and Dataroom (@hanzo/gui).
// Uses a stateful in-memory `/v1/*` server simulating exact Go backend wire shapes:
//   - CapTable: `byShareClass` (shareClassId, classType, authorized, issued), `currentRelationship`, `totals`, Modeling, CSV/OCF export
//   - eSign: desktop split-pane, SIGNED/PENDING recipients, verbatim audit actions, embedded PDF preview, field placement, signature pad, public token completion, void
//   - Dataroom: linked Shared Drive, nested folders, Drive sync, watermarked PDF preview with download blocking, email-gated watermarked Share Links
import { act, createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, tap, type Mounted } from '../../vitest.real'
import { CapTable } from '../CapTable'
import { Dataroom } from '../Dataroom'
import { Esign } from '../Esign'

let at: Mounted | undefined

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// Minimal valid PDF base64 payload (`%PDF-1.4\n%%EOF`)
const SAMPLE_PDF_BASE64 = 'JVBERi0xLjQKJcOkw7zDtsOfCjEgMCBvYmoKPDwvVHlwZS9DYXRhbG9nPj4KZW5kb2JqCiUlRU9GCg=='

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

afterEach(async () => {
  await at?.done()
  at = undefined
  vi.unstubAllGlobals()
})

/**
 * Stateful in-memory `/v1/*` server simulating the exact Go backend wire contracts
 * across CapTable, eSign, and Dataroom.
 */
function createStatefulBackend() {
  const calls: Array<{ method: string; path: string; body?: unknown }> = []

  // ── CapTable state (real Go backend field names: byShareClass.issued/authorized/classType/shareClassId, stakeholder.currentRelationship) ──
  const capStakeholders = [
    {
      id: 'sh_zach',
      name: 'Zach Kelling',
      email: 'zach@hanzo.ai',
      type: 'INDIVIDUAL',
      currentRelationship: 'FOUNDER',
    },
    {
      id: 'sh_cofounder',
      name: 'David Sacks',
      email: 'david@hanzo.ai',
      type: 'INDIVIDUAL',
      currentRelationship: 'FOUNDER',
    },
    {
      id: 'sh_eng',
      name: 'Ada Lovelace',
      email: 'ada@hanzo.ai',
      type: 'INDIVIDUAL',
      currentRelationship: 'EMPLOYEE',
    },
    {
      id: 'sh_vc',
      name: 'Apex Frontier Ventures',
      email: 'ops@apexfrontier.vc',
      type: 'INSTITUTION',
      currentRelationship: 'INVESTOR',
    },
    {
      id: 'sh_adv',
      name: 'Grace Hopper',
      email: 'grace@advisor.io',
      type: 'INDIVIDUAL',
      currentRelationship: 'ADVISOR',
    },
  ]

  const capClasses = [
    {
      shareClassId: 'sc_common',
      name: 'Common Stock',
      classType: 'COMMON',
      authorized: 10_000_000,
      issued: 10_000_000,
      pricePerShare: 0.01,
    },
    {
      shareClassId: 'sc_seed',
      name: 'Series Seed Preferred',
      classType: 'PREFERRED',
      authorized: 3_000_000,
      issued: 2_000_000,
      pricePerShare: 7.5,
      liquidationPreference: '1x non-participating',
      seniority: 1,
    },
    {
      shareClassId: 'sc_pool',
      name: '2026 Equity Incentive Pool',
      classType: 'OPTION_POOL',
      authorized: 2_000_000,
      issued: 850_000,
    },
  ]

  const capShares = [
    {
      id: 'cert_1',
      certificateNumber: 'CS-001',
      stakeholderId: 'sh_zach',
      stakeholderName: 'Zach Kelling',
      shareClassId: 'sc_common',
      shareClassName: 'Common Stock',
      shares: 7_000_000,
      status: 'ACTIVE',
    },
    {
      id: 'cert_2',
      certificateNumber: 'CS-002',
      stakeholderId: 'sh_cofounder',
      stakeholderName: 'David Sacks',
      shareClassId: 'sc_common',
      shareClassName: 'Common Stock',
      shares: 3_000_000,
      status: 'ACTIVE',
    },
    {
      id: 'cert_3',
      certificateNumber: 'PS-001',
      stakeholderId: 'sh_vc',
      stakeholderName: 'Apex Frontier Ventures',
      shareClassId: 'sc_seed',
      shareClassName: 'Series Seed Preferred',
      shares: 2_000_000,
      pricePerShare: 7.5,
      status: 'ACTIVE',
    },
  ]

  const capOptions = [
    {
      id: 'opt_1',
      grantNumber: 'OPT-001',
      stakeholderId: 'sh_eng',
      stakeholderName: 'Ada Lovelace',
      shareClassId: 'sc_pool',
      shareClassName: '2026 Equity Incentive Pool',
      shares: 750_000,
      vestedShares: 250_000,
      exercisePrice: 0.45,
      status: 'ACTIVE',
    },
    {
      id: 'opt_2',
      grantNumber: 'OPT-002',
      stakeholderId: 'sh_adv',
      stakeholderName: 'Grace Hopper',
      shareClassId: 'sc_pool',
      shareClassName: '2026 Equity Incentive Pool',
      shares: 100_000,
      vestedShares: 50_000,
      exercisePrice: 0.45,
      status: 'ACTIVE',
    },
  ]

  const capSafes = [
    {
      id: 'safe_1',
      kind: 'SAFE_POST_MONEY',
      stakeholderId: 'sh_vc',
      stakeholderName: 'Apex Frontier Ventures',
      principal: 2_000_000,
      valuationCap: 100_000_000,
      discountPct: 20,
      status: 'OUTSTANDING',
    },
  ]

  const capRounds = [
    {
      id: 'rd_series_a',
      name: 'Series A',
      preMoneyValuation: 135_000_000,
      amountRaised: 15_000_000,
      postMoneyValuation: 150_000_000,
      pricePerShare: 7.5,
      status: 'CLOSED',
    },
  ]

  // ── eSign state (stateful envelopes, fields, public token signing, void, audit) ──
  const esignDocs: Record<
    string,
    {
      id: string
      title: string
      message?: string
      status: string
      signingOrder: string
      orgSlug: string
      fileName: string
      pdfUrl?: string
      pdfBase64?: string
      pageCount: number
      recipients: Array<Record<string, unknown>>
      fields: Array<Record<string, unknown>>
      auditTrail: Array<Record<string, unknown>>
    }
  > = {
    env_draft: {
      id: 'env_draft',
      title: 'Series A SAFE — Apex Frontier',
      message: 'Please review and sign all marked fields.',
      status: 'DRAFT',
      signingOrder: 'SEQUENTIAL',
      orgSlug: 'hanzo',
      fileName: 'Series_A_SAFE.pdf',
      pdfBase64: SAMPLE_PDF_BASE64,
      pageCount: 2,
      recipients: [
        {
          id: 'rec_1',
          name: 'Zach Kelling',
          email: 'zach@hanzo.ai',
          role: 'SIGNER',
          signingOrder: 1,
          status: 'SIGNED',
          signedAt: '2026-12-14T10:00:00Z',
        },
        {
          id: 'rec_2',
          name: 'Apex Managing Partner',
          email: 'partner@apexfrontier.vc',
          role: 'SIGNER',
          signingOrder: 2,
          status: 'PENDING',
          signingToken: 'tok_apex_2026',
        },
      ],
      fields: [],
      auditTrail: [
        {
          id: 'aud_1',
          action: 'DOCUMENT_CREATED',
          actor: 'Zach Kelling',
          summary: 'Envelope created with PDF attachment',
          createdAt: '2026-12-14T09:50:00Z',
        },
        {
          id: 'aud_2',
          action: 'DOCUMENT_SENT',
          actor: 'Zach Kelling',
          summary: 'Sent signing notice to recipients',
          createdAt: '2026-12-14T09:55:00Z',
        },
        {
          id: 'aud_3',
          action: 'RECIPIENT_SIGNED',
          actor: 'Zach Kelling',
          summary: 'Signer #1 executed signature',
          createdAt: '2026-12-14T10:00:00Z',
        },
      ],
    },
    env_live: {
      id: 'env_live',
      title: 'Board Consent — 2026 Option Pool',
      status: 'PENDING',
      signingOrder: 'PARALLEL',
      orgSlug: 'hanzo',
      fileName: 'Board_Consent_2026.pdf',
      pdfUrl: 'blob:https://api.test/board-consent-2026.pdf',
      pageCount: 1,
      recipients: [
        {
          id: 'rec_board_1',
          name: 'Zach Kelling',
          email: 'zach@hanzo.ai',
          role: 'SIGNER',
          signingOrder: 1,
          status: 'SIGNED',
          signedAt: '2026-12-14T11:00:00Z',
        },
        {
          id: 'rec_board_2',
          name: 'Grace Hopper',
          email: 'grace@advisor.io',
          role: 'SIGNER',
          signingOrder: 1,
          status: 'PENDING',
          signingToken: 'tok_board_grace',
        },
      ],
      fields: [
        {
          id: 'fld_board_sig',
          recipientId: 'rec_board_2',
          type: 'SIGNATURE',
          page: 1,
          x: 18,
          y: 72,
          width: 24,
          height: 8,
          label: 'Director Signature',
          required: true,
        },
      ],
      auditTrail: [
        {
          id: 'aud_b1',
          action: 'DOCUMENT_CREATED',
          actor: 'Zach Kelling',
          createdAt: '2026-12-14T10:45:00Z',
        },
        {
          id: 'aud_b2',
          action: 'DOCUMENT_SENT',
          actor: 'Zach Kelling',
          createdAt: '2026-12-14T10:50:00Z',
        },
      ],
    },
  }

  let fieldCounter = 1

  // ── Dataroom state (linked Shared Drive, nested folders, view-only PDF, share links) ──
  let driveSyncedCount = 0
  const dataroomDocs = [
    {
      id: 'dr_doc_deck',
      name: 'Hanzo_Series_A_Deck.pdf',
      folderPath: '00_Executive_Deck',
      sizeBytes: 4_200_000,
      pageCount: 22,
      driveSynced: true,
      previewUrl: 'blob:https://api.test/Hanzo_Series_A_Deck.pdf',
      downloadUrl: 'blob:https://api.test/Hanzo_Series_A_Deck.pdf',
      allowDownload: false,
    },
    {
      id: 'dr_doc_fin',
      name: 'Q4_Audited_Financials.pdf',
      folderPath: '01_Financials/2026',
      sizeBytes: 1_850_000,
      pageCount: 14,
      driveSynced: true,
      pdfBase64: SAMPLE_PDF_BASE64,
      allowDownload: false,
    },
  ]

  const dataroomLinks: Array<Record<string, unknown>> = [
    {
      id: 'lnk_existing',
      dataroomId: 'dr_series_a',
      name: 'Initial Partner Link',
      url: 'https://dataroom.hanzo.ai/view/lnk_existing',
      emailRequired: true,
      allowDownload: false,
      enableWatermark: true,
      passwordProtected: false,
      viewCount: 12,
      active: true,
    },
  ]

  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    const parsedUrl = new URL(url, 'https://api.test')
    const path = parsedUrl.pathname
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path, body })

    // ── CapTable routes ──
    if (method === 'GET' && path === '/v1/captable/company') {
      return json({ id: 'co_hanzo', name: 'Hanzo AI Inc.', jurisdiction: 'DE', currency: 'USD' })
    }
    if (method === 'GET' && path === '/v1/captable/summary') {
      // Exact real Go backend wire shape: NO flat optionPoolAvailable, byShareClass uses shareClassId/classType/authorized/issued
      return json({
        company: { name: 'Hanzo AI Inc.' },
        totals: {
          outstandingShares: 12_000_000,
          grantedOptions: 850_000,
          fullyDilutedShares: 12_850_000,
          authorizedShares: 15_000_000,
          stakeholders: capStakeholders.length,
          shareClasses: capClasses.length,
        },
        byShareClass: capClasses,
        byStakeholder: [
          { stakeholderId: 'sh_zach', name: 'Zach Kelling', currentRelationship: 'FOUNDER', shares: 7_000_000, options: 0, fullyDiluted: 7_000_000 },
          { stakeholderId: 'sh_cofounder', name: 'David Sacks', currentRelationship: 'FOUNDER', shares: 3_000_000, options: 0, fullyDiluted: 3_000_000 },
          { stakeholderId: 'sh_vc', name: 'Apex Frontier Ventures', currentRelationship: 'INVESTOR', shares: 2_000_000, options: 0, fullyDiluted: 2_000_000 },
          { stakeholderId: 'sh_eng', name: 'Ada Lovelace', currentRelationship: 'EMPLOYEE', shares: 0, options: 750_000, fullyDiluted: 750_000 },
          { stakeholderId: 'sh_adv', name: 'Grace Hopper', currentRelationship: 'ADVISOR', shares: 0, options: 100_000, fullyDiluted: 100_000 },
        ],
        convertibles: { safes: 2_000_000, notes: 0 },
        rounds: { count: 1, totalRaised: 15_000_000, latestValuation: 150_000_000, pricePerShare: 7.5 },
      })
    }
    if (method === 'GET' && path === '/v1/captable/stakeholders') return json({ stakeholders: capStakeholders })
    if (method === 'GET' && path === '/v1/captable/classes') return json({ classes: capClasses })
    if (method === 'GET' && path === '/v1/captable/plans') return json({ plans: [] })
    if (method === 'GET' && path === '/v1/captable/shares') return json({ shares: capShares })
    if (method === 'GET' && path === '/v1/captable/options') return json({ options: capOptions })
    if (method === 'GET' && path === '/v1/captable/safes') return json({ safes: capSafes })
    if (method === 'GET' && path === '/v1/captable/convertibles') return json({ convertibles: [] })
    if (method === 'GET' && path === '/v1/captable/rounds') return json({ rounds: capRounds })

    // ── eSign routes ──
    if (method === 'GET' && path === '/v1/esign/documents') {
      return json({ documents: Object.values(esignDocs) })
    }
    const esignDocMatch = /^\/v1\/esign\/documents\/([^/]+)$/.exec(path)
    if (method === 'GET' && esignDocMatch) {
      return json(esignDocs[esignDocMatch[1]!] ?? {})
    }
    const esignAuditMatch = /^\/v1\/esign\/documents\/([^/]+)\/audit$/.exec(path)
    if (method === 'GET' && esignAuditMatch) {
      return json({ auditLogs: esignDocs[esignAuditMatch[1]!]?.auditTrail ?? [] })
    }
    const esignFieldsMatch = /^\/v1\/esign\/documents\/([^/]+)\/fields$/.exec(path)
    if (method === 'POST' && esignFieldsMatch) {
      const doc = esignDocs[esignFieldsMatch[1]!]!
      const created = { id: `fld_new_${fieldCounter++}`, ...body }
      doc.fields.push(created)
      return json(created, 201)
    }
    const esignVoidMatch = /^\/v1\/esign\/documents\/([^/]+)\/void$/.exec(path)
    if (method === 'POST' && esignVoidMatch) {
      const doc = esignDocs[esignVoidMatch[1]!]!
      doc.status = 'VOIDED'
      doc.auditTrail.push({
        id: `aud_void_${Date.now()}`,
        action: 'DOCUMENT_VOIDED',
        actor: 'Zach Kelling',
        summary: body?.reason || 'Voided by sender',
        createdAt: '2026-12-14T12:00:00Z',
      })
      return json(doc)
    }
    if (method === 'GET' && path === '/v1/esign/o/hanzo/sign/tok_board_grace') {
      const doc = esignDocs.env_live!
      return json({
        document: doc,
        recipient: doc.recipients.find((r) => r.signingToken === 'tok_board_grace'),
        fields: doc.fields,
      })
    }
    const pubFieldMatch = /^\/v1\/esign\/o\/hanzo\/sign\/tok_board_grace\/fields\/([^/]+)$/.exec(path)
    if (method === 'POST' && pubFieldMatch) {
      const fld = esignDocs.env_live!.fields.find((f) => f.id === pubFieldMatch[1])
      if (fld) {
        fld.value = body.value
        fld.filledAt = '2026-12-14T11:30:00Z'
      }
      return json(fld ?? { id: pubFieldMatch[1], value: body.value })
    }
    if (method === 'POST' && path === '/v1/esign/o/hanzo/sign/tok_board_grace/complete') {
      const doc = esignDocs.env_live!
      doc.status = 'COMPLETED'
      const rec = doc.recipients.find((r) => r.signingToken === 'tok_board_grace')
      if (rec) {
        rec.status = 'SIGNED'
        rec.signedAt = '2026-12-14T11:31:00Z'
      }
      doc.auditTrail.push({
        id: 'aud_b3',
        action: 'RECIPIENT_SIGNED',
        actor: 'Grace Hopper',
        createdAt: '2026-12-14T11:31:00Z',
      })
      return json(doc)
    }

    // ── Dataroom routes ──
    if (method === 'GET' && path === '/v1/dataroom/datarooms') {
      return json({
        datarooms: [
          {
            id: 'dr_series_a',
            name: 'Hanzo Series A Diligence',
            description: 'Board-approved investor diligence room',
            documentCount: dataroomDocs.length,
            drive: {
              linked: true,
              sharedDrive: true,
              driveId: 'gdrive_hanzo_a',
              driveName: 'Hanzo Series A Shared Drive',
              folderUrl: 'https://drive.google.com/drive/folders/gdrive_hanzo_a',
              lastSyncedAt: '2026-12-14T08:00:00Z',
            },
          },
        ],
      })
    }
    if (method === 'GET' && path === '/v1/dataroom/datarooms/dr_series_a') {
      return json({
        id: 'dr_series_a',
        name: 'Hanzo Series A Diligence',
        description: 'Board-approved investor diligence room',
        documentCount: dataroomDocs.length,
        documents: dataroomDocs,
        folders: [
          { name: '00_Executive_Deck', path: '00_Executive_Deck', folders: [], documents: [dataroomDocs[0]] },
          {
            name: '01_Financials',
            path: '01_Financials',
            folders: [{ name: '2026', path: '01_Financials/2026', folders: [], documents: [dataroomDocs[1]] }],
            documents: [],
          },
        ],
      })
    }
    if (method === 'GET' && path === '/v1/dataroom/datarooms/dr_series_a/drive') {
      return json({
        linked: true,
        sharedDrive: true,
        driveId: 'gdrive_hanzo_a',
        driveName: 'Hanzo Series A Shared Drive',
        folderUrl: 'https://drive.google.com/drive/folders/gdrive_hanzo_a',
        lastSyncedAt: driveSyncedCount > 0 ? '2026-12-14T12:10:00Z' : '2026-12-14T08:00:00Z',
        pulled: driveSyncedCount > 0 ? 5 : undefined,
        updated: driveSyncedCount > 0 ? 2 : undefined,
        pushed: driveSyncedCount > 0 ? 1 : undefined,
      })
    }
    if (method === 'POST' && path === '/v1/dataroom/datarooms/dr_series_a/drive/sync') {
      driveSyncedCount += 1
      return json({
        pulled: 5,
        updated: 2,
        pushed: 1,
        totalFiles: dataroomDocs.length,
        lastSyncedAt: '2026-12-14T12:10:00Z',
        status: 'synced',
      })
    }
    if (method === 'GET' && path === '/v1/dataroom/links') {
      return json({ links: dataroomLinks })
    }
    if (method === 'POST' && path === '/v1/dataroom/links') {
      const created = {
        id: `lnk_created_${dataroomLinks.length + 1}`,
        dataroomId: body.dataroomId,
        name: body.name || 'Investor Link',
        url: `https://dataroom.hanzo.ai/view/lnk_created_${dataroomLinks.length + 1}`,
        emailRequired: Boolean(body.emailRequired),
        allowDownload: Boolean(body.allowDownload),
        enableWatermark: Boolean(body.enableWatermark),
        passwordProtected: Boolean(body.password),
        viewCount: 0,
        active: true,
      }
      dataroomLinks.unshift(created)
      return json(created, 201)
    }

    return json({})
  })

  return {
    calls,
    ctx: {
      baseUrl: 'https://api.test',
      token: 'e2e_test_token',
      orgId: 'hanzo',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    },
  }
}

describe('Round 2 Full End-to-End Suite (CapTable · eSign · Dataroom)', () => {
  test('CapTable E2E: real Go backend byShareClass %, Pool avail, currentRelationship badges, Modeling, and CSV/OCF export', async () => {
    const backend = createStatefulBackend()

    at = await mount()
    await at.draw(createElement(CapTable, { requestContext: backend.ctx }))
    await settle(200)

    // 1. Headline metrics: Pool avail: 1,150,000 and $150.00M valuation
    const summaryEl = document.querySelector('[data-slot="captable-summary"]')!
    expect(summaryEl).not.toBeNull()
    const summaryText = summaryEl.textContent ?? ''
    expect(summaryText).toContain('12,850,000')
    expect(summaryText).toContain('Pool avail: 1,150,000')
    expect(summaryText).toContain('$150.00M')

    // 2. Ownership by Share Class breakdown: real shares, real %, non-zero bars (NEVER 0 0.00%)
    const breakdownEl = document.querySelector('[data-slot="captable-ownership-breakdown"]')!
    expect(breakdownEl).not.toBeNull()
    const commonRow = breakdownEl.querySelector('[data-slot="captable-ownership-row"][data-class-id="sc_common"]')!
    expect(commonRow).not.toBeNull()
    expect(commonRow.textContent).toContain('Common Stock')
    expect(commonRow.textContent).toContain('10,000,000')
    expect(commonRow.textContent).toContain('77.82%')
    expect(commonRow.textContent).not.toContain('0.00%')
    const commonProgress = commonRow.querySelector('[data-slot="progress"]')
    expect(commonProgress).not.toBeNull()
    expect(Number(commonProgress?.getAttribute('aria-valuenow') ?? 0)).toBeGreaterThan(70)

    const prefRow = breakdownEl.querySelector('[data-slot="captable-ownership-row"][data-class-id="sc_seed"]')!
    expect(prefRow.textContent).toContain('2,000,000')
    expect(prefRow.textContent).toContain('15.56%')

    const poolRow = breakdownEl.querySelector('[data-slot="captable-ownership-row"][data-class-id="sc_pool"]')!
    expect(poolRow.textContent).toContain('850,000')
    expect(poolRow.textContent).toContain('6.61%')

    // 3. Stakeholder role badges from real Go backend `currentRelationship` (not everyone INVESTOR)
    const zachRow = document.querySelector('[data-slot="captable-stakeholder-row"][data-stakeholder-id="sh_zach"]')!
    expect(zachRow.textContent).toContain('Zach Kelling')
    expect(zachRow.querySelector('[data-slot="captable-stakeholder-role"]')?.textContent).toBe('FOUNDER')

    const adaRow = document.querySelector('[data-slot="captable-stakeholder-row"][data-stakeholder-id="sh_eng"]')!
    expect(adaRow.querySelector('[data-slot="captable-stakeholder-role"]')?.textContent).toBe('EMPLOYEE')

    const vcRow = document.querySelector('[data-slot="captable-stakeholder-row"][data-stakeholder-id="sh_vc"]')!
    expect(vcRow.querySelector('[data-slot="captable-stakeholder-role"]')?.textContent).toBe('INVESTOR')

    const graceRow = document.querySelector('[data-slot="captable-stakeholder-row"][data-stakeholder-id="sh_adv"]')!
    expect(graceRow.querySelector('[data-slot="captable-stakeholder-role"]')?.textContent).toBe('ADVISOR')

    // 4. Switch to Modeling tab -> assert Vesting Schedule & Exit Waterfall payout rows render
    await tap(document.querySelector('[data-slot="captable-tab-modeling"]')!)
    await settle(120)
    const vestingEl = document.querySelector('[data-slot="captable-vesting-calculator"]')!
    expect(vestingEl).not.toBeNull()
    expect(vestingEl.textContent).toContain('180,000')
    expect(vestingEl.textContent).toContain('37.50%')

    const waterfallEl = document.querySelector('[data-slot="captable-waterfall-simulator"]')!
    expect(waterfallEl).not.toBeNull()
    const classPayoutRows = waterfallEl.querySelectorAll('[data-slot="captable-waterfall-class-row"]')
    expect(classPayoutRows.length).toBeGreaterThanOrEqual(2)
    expect(waterfallEl.textContent).toContain('Common Stock')
    expect(waterfallEl.textContent).toContain('Series Seed Preferred')
    const stakeholderPayoutRows = waterfallEl.querySelectorAll('[data-slot="captable-waterfall-stakeholder-row"]')
    expect(stakeholderPayoutRows.length).toBeGreaterThanOrEqual(2)

    // 5. Trigger CSV & OCF export
    await tap(document.querySelector('[data-slot="captable-export-csv-btn"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="captable-status-banner"]')?.textContent).toContain('CSV')

    await tap(document.querySelector('[data-slot="captable-export-ocf-btn"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="captable-status-banner"]')?.textContent).toContain('OCF v1.0.0')
  })

  test('eSign E2E: split-pane list+detail, SIGNED/PENDING statuses, verbatim audit actions, embedded PDF preview, field placement, Signature Pad, public token signing, and Void', async () => {
    const backend = createStatefulBackend()

    at = await mount()
    await at.draw(createElement(Esign, { requestContext: backend.ctx }))
    await settle(200)

    // 1. Desktop split-pane renders BOTH left envelope list and right detail pane on initial load
    const splitPane = document.querySelector('[data-slot="esign-split-pane"]')
    const docList = document.querySelector('[data-slot="esign-doc-list"]')
    const docDetail = document.querySelector('[data-slot="esign-doc-detail"]')
    expect(splitPane).not.toBeNull()
    expect(docList).not.toBeNull()
    expect(docDetail).not.toBeNull()
    expect(docList?.textContent).toContain('Series A SAFE — Apex Frontier')
    expect(docDetail?.textContent).toContain('Series A SAFE — Apex Frontier')

    // 2. Real recipient statuses (SIGNED vs PENDING) and verbatim audit event actions
    const recSigned = document.querySelector('[data-slot="esign-recipient-row"][data-recipient-id="rec_1"]')!
    const recPending = document.querySelector('[data-slot="esign-recipient-row"][data-recipient-id="rec_2"]')!
    expect(recSigned.getAttribute('data-recipient-status')).toBe('SIGNED')
    expect(recSigned.textContent).toContain('SIGNED')
    expect(recPending.getAttribute('data-recipient-status')).toBe('PENDING')
    expect(recPending.textContent).toContain('PENDING')

    const auditText = document.querySelector('[data-slot="esign-audit-trail"]')?.textContent ?? ''
    expect(auditText).toContain('DOCUMENT_CREATED')
    expect(auditText).toContain('DOCUMENT_SENT')
    expect(auditText).toContain('RECIPIENT_SIGNED')

    // 3. Open Field Placement Studio -> verify embedded PDF preview renders beneath canvas -> place field (POST /fields)
    await tap(document.querySelector('[data-slot="esign-detail-tab-studio"]')!)
    await settle(120)
    const pdfCanvas = document.querySelector('[data-slot="esign-pdf-canvas"]')!
    expect(pdfCanvas.getAttribute('data-has-pdf')).toBe('true')
    expect(document.querySelector('[data-slot="esign-pdf-embed"]')).not.toBeNull()

    await tap(pdfCanvas)
    await settle(160)
    expect(backend.calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/documents/env_draft/fields')).toBe(true)
    expect(document.querySelector('[data-slot="esign-placed-field"]')).not.toBeNull()

    // 4. Open Signature Pad -> switch to Type mode -> adopt signature
    await tap(document.querySelector('[data-slot="esign-detail-tab-pad"]')!)
    await settle(100)
    await tap(document.querySelector('[data-slot="esign-pad-mode-type"]')!)
    await settle(60)
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Typed signature"]')!, 'Zach Kelling')
    await tap(document.querySelector('[data-slot="esign-pad-apply"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="esign-adopted-preview"]')).not.toBeNull()

    // 5. Test Void on draft envelope (`POST /v1/esign/documents/env_draft/void`)
    await tap(document.querySelector('[data-slot="esign-detail-tab-overview"]')!)
    await settle(80)
    await tap(document.querySelector('[data-slot="esign-void-btn"]')!)
    await settle(160)
    expect(backend.calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/documents/env_draft/void')).toBe(true)
    expect(document.querySelector('[data-slot="esign-doc-detail"]')?.textContent).toContain('VOIDED')

    // 6. Select PENDING envelope (`env_live`), click Sign Now to enter Public Token Signing -> sign & complete
    await tap(document.querySelector('[data-slot="esign-doc-row"][data-doc-id="env_live"]')!)
    await settle(160)
    const signNowBtn = document.querySelector('[data-slot="esign-sign-now-rec_board_2"]')!
    expect(signNowBtn).not.toBeNull()
    await tap(signNowBtn)
    await settle(180)

    expect(document.querySelector('[data-slot="esign-public-signer"]')?.textContent).toContain('Board Consent — 2026 Option Pool')
    expect(document.querySelector('[data-slot="esign-public-pdf-embed"]')).not.toBeNull()

    await tap(document.querySelector('[data-slot="esign-fill-field-fld_board_sig"]')!)
    await settle(80)
    await tap(document.querySelector('[data-slot="esign-pad-mode-type"]')!)
    await settle(60)
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Typed signature"]')!, 'Grace Hopper')
    await tap(document.querySelector('[data-slot="esign-pad-apply"]')!)
    await settle(140)

    await tap(document.querySelector('[data-slot="esign-public-complete-btn"]')!)
    await settle(160)
    expect(backend.calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/o/hanzo/sign/tok_board_grace/complete')).toBe(true)
    expect(document.querySelector('[data-slot="esign-public-completed"]')).not.toBeNull()
  })

  test('Dataroom E2E: linked Shared Drive, nested folders, Sync Drive Now, watermarked PDF preview with download blocking, and email-gated watermarked Share Link creation', async () => {
    const backend = createStatefulBackend()

    at = await mount()
    await at.draw(createElement(Dataroom, { requestContext: backend.ctx }))
    await settle(200)

    // 1. Verify linked Shared Drive status and nested folder tree
    expect(document.querySelector('[data-slot="dataroom-drive-badge"]')?.textContent).toContain('Hanzo Series A Shared Drive')
    expect(document.querySelector('[data-slot="dataroom-folder-node"][data-folder-path="00_Executive_Deck"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="dataroom-folder-node"][data-folder-path="01_Financials"]')).not.toBeNull()

    // 2. Click Sync Drive Now -> assert POST .../drive/sync and sync summary counts
    await tap(document.querySelector('[data-slot="dataroom-drive-sync-btn"]')!)
    await settle(200)
    expect(backend.calls.some((c) => c.method === 'POST' && c.path === '/v1/dataroom/datarooms/dr_series_a/drive/sync')).toBe(true)
    const syncCounts = document.querySelector('[data-slot="dataroom-drive-sync-counts"]')?.textContent ?? ''
    expect(syncCounts).toContain('Pulled: 5')
    expect(syncCounts).toContain('Updated: 2')
    expect(syncCounts).toContain('Pushed: 1')

    // 3. Navigate into nested folder `00_Executive_Deck` -> select doc -> open DocumentPreview -> assert embedded PDF + diagonal watermark + blocked downloads
    await tap(document.querySelector('[data-slot="dataroom-folder-node"][data-folder-path="00_Executive_Deck"]')!)
    await settle(100)
    await tap(document.querySelector('[data-slot="dataroom-file-row"][data-doc-id="dr_doc_deck"]')!)
    await settle(80)
    await tap(document.querySelector('[data-slot="dataroom-doc-open-preview-btn"]')!)
    await settle(140)

    const previewEl = document.querySelector('[data-slot="dataroom-doc-preview"]')!
    expect(previewEl).not.toBeNull()
    expect(previewEl.getAttribute('data-allow-download')).toBe('false')
    expect(previewEl.getAttribute('data-has-pdf')).toBe('true')
    expect(document.querySelector('[data-slot="dataroom-preview-pdf-embed"]')).not.toBeNull()

    const wmOverlay = document.querySelector('[data-slot="dataroom-watermark-overlay"]')!
    expect(wmOverlay).not.toBeNull()
    expect(wmOverlay.textContent).toContain('CONFIDENTIAL — DO NOT DISTRIBUTE')
    expect(document.querySelector('[data-slot="dataroom-preview-download-locked"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="dataroom-preview-download-btn"]')).toBeNull()

    // 4. Switch to Share Links tab -> create a new email-gated watermarked link
    await tap(document.querySelector('[data-slot="dataroom-tab-links"]')!)
    await settle(100)
    await tap(document.querySelector('[data-slot="dataroom-new-link-btn"]')!)
    await settle(80)
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Link name"]')!, 'Series A Lead Diligence')
    await tap(document.querySelector('[data-slot="dataroom-create-link-submit"]')!)
    await settle(160)

    const createLinkCall = backend.calls.find((c) => c.method === 'POST' && c.path === '/v1/dataroom/links')
    expect(createLinkCall?.body).toMatchObject({
      dataroomId: 'dr_series_a',
      name: 'Series A Lead Diligence',
      emailRequired: true,
      allowDownload: false,
      enableWatermark: true,
    })
    const linksViewText = document.querySelector('[data-slot="dataroom-links-view"]')?.textContent ?? ''
    expect(linksViewText).toContain('Series A Lead Diligence')
    expect(linksViewText).toContain('Email required')
    expect(linksViewText).toContain('View only')
    expect(linksViewText).toContain('Watermarked')
  })
})
