// @vitest-environment happy-dom
// Hanzo eSign — real @hanzo/gui + @hanzo/ui rendering test covering loading/empty/error/populated states,
// desktop split-pane layout, real audit event action names, PDF Studio field placement, Draw/Type Signature Pad,
// status transitions, and public recipient token signing (/sign/:org/:token).
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount, tap, type Mounted } from '../vitest.real'
import { Esign } from './Esign'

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

describe('Hanzo eSign (@hanzo/gui workspace)', () => {
  test('handles loading, error + Retry recovery, and empty state cleanly', async () => {
    let release: (() => void) | null = null
    let failedOnce = false
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'https://api.test').pathname
      calls.push({ method: init?.method ?? 'GET', path })
      if (!failedOnce) {
        await new Promise<void>((r) => {
          release = r
        })
        failedOnce = true
        return json({ error: 'eSign backend unavailable' }, 503)
      }
      return json({ documents: [] })
    })

    at = await mount()
    await at.draw(
      createElement(Esign, {
        requestContext: { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch },
      }),
    )

    expect(document.querySelector('[data-slot="esign-loading"]')).not.toBeNull()

    release!()
    await settle(160)
    expect(document.querySelector('[data-slot="esign-error"]')).not.toBeNull()

    await tap(document.querySelector('[data-slot="esign-error-action"]')!)
    await settle(160)
    expect(document.querySelector('[data-slot="esign-empty"]')).not.toBeNull()
  })

  test('renders real audit actions, PDF Studio field placement, Signature Pad, and DRAFT -> PENDING -> VOIDED + sealed download', async () => {
    const docs: Record<string, Record<string, unknown>> = {
      env_draft: {
        id: 'env_draft',
        title: 'Mutual NDA — Enterprise Partner',
        message: 'Please review and sign sequentially.',
        status: 'DRAFT',
        signingOrder: 'SEQUENTIAL',
        pageCount: 3,
        recipients: [
          { id: 'r1', name: 'Ada Lovelace', email: 'ada@hanzo.ai', role: 'SIGNER', signingOrder: 1, status: 'PENDING' },
          { id: 'r2', name: 'Grace Hopper', email: 'grace@partner.io', role: 'SIGNER', signingOrder: 2, status: 'PENDING' },
        ],
        fields: [],
        auditTrail: [
          { id: 'e1', action: 'DOCUMENT_CREATED', actor: 'Ada Lovelace', summary: 'Envelope drafted', createdAt: '2026-12-13T20:00:00Z' },
        ],
      },
      env_done: {
        id: 'env_done',
        title: 'Series A Side Letter',
        status: 'COMPLETED',
        signingOrder: 'PARALLEL',
        sha256: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3',
        sealedPdfUrl: 'https://cdn.hanzo.ai/sealed/env_done.pdf',
        recipients: [
          { id: 'r3', name: 'Lead Partner', email: 'lead@fund.vc', role: 'SIGNER', signingOrder: 1, status: 'SIGNED', signedAt: '2026-12-12T18:30:00Z' },
        ],
        fields: [],
        auditTrail: [
          { id: 'e2', action: 'DOCUMENT_COMPLETED', actor: 'Lead Partner', summary: 'All signatures sealed', createdAt: '2026-12-12T18:30:00Z' },
        ],
      },
    }

    const openSpy = vi.fn()
    vi.stubGlobal('open', openSpy)

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'https://api.test').pathname
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method, path, body })

      if (method === 'GET' && path === '/v1/esign/documents') {
        return json({ documents: Object.values(docs) })
      }
      const docMatch = /^\/v1\/esign\/documents\/([^/]+)$/.exec(path)
      if (method === 'GET' && docMatch) {
        return json(docs[docMatch[1]!] ?? {})
      }
      const auditMatch = /^\/v1\/esign\/documents\/([^/]+)\/audit$/.exec(path)
      if (method === 'GET' && auditMatch) {
        return json({ events: (docs[auditMatch[1]!]?.auditTrail as unknown[]) ?? [] })
      }
      if (method === 'POST' && path === '/v1/esign/documents/env_draft/fields') {
        const created = { id: 'fld_1', ...body }
        ;(docs.env_draft.fields as unknown[]).push(created)
        return json(created, 201)
      }
      if (method === 'POST' && path === '/v1/esign/documents/env_draft/send') {
        docs.env_draft = {
          ...docs.env_draft,
          status: 'PENDING',
          auditTrail: [
            ...(docs.env_draft.auditTrail as unknown[]),
            { id: 'e_sent', action: 'DOCUMENT_SENT', actor: 'Ada Lovelace', summary: 'Dispatched to signer #1', createdAt: '2026-12-13T21:00:00Z' },
          ],
        }
        return json(docs.env_draft)
      }
      if (method === 'POST' && path === '/v1/esign/documents/env_draft/void') {
        docs.env_draft = {
          ...docs.env_draft,
          status: 'VOIDED',
          auditTrail: [
            ...(docs.env_draft.auditTrail as unknown[]),
            { id: 'e_void', action: 'DOCUMENT_VOIDED', actor: 'Ada Lovelace', summary: 'Voided by sender', createdAt: '2026-12-13T21:05:00Z' },
          ],
        }
        return json(docs.env_draft)
      }
      if (method === 'GET' && path === '/v1/esign/documents/env_done/download') {
        return json({
          url: 'https://cdn.hanzo.ai/sealed/env_done.pdf',
          filename: 'Series_A_Side_Letter_sealed.pdf',
          sha256: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3',
        })
      }
      if (method === 'POST' && path === '/v1/esign/documents') {
        const created = {
          id: 'env_new',
          title: body.title,
          status: 'DRAFT',
          signingOrder: body.signingOrder,
          recipients: body.recipients.map((r: Record<string, unknown>, i: number) => ({
            id: `nr_${i + 1}`,
            ...r,
            status: 'PENDING',
          })),
          fields: [],
          auditTrail: [{ id: 'en1', action: 'DOCUMENT_CREATED', summary: 'Created', createdAt: '2026-12-13T22:00:00Z' }],
        }
        docs.env_new = created
        return json(created, 201)
      }
      return json({})
    })

    at = await mount()
    await at.draw(
      createElement(Esign, {
        requestContext: { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch },
      }),
    )
    await settle(180)

    // Verify workspace-bar header, split-pane list + detail, and real audit action name (not generic EVENT)
    expect(document.querySelector('[data-slot="workspace-bar"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="esign-doc-list"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="esign-doc-detail"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="esign-recipients"]')?.textContent).toContain('#1')
    expect(document.querySelector('[data-slot="esign-recipients"]')?.textContent).toContain('#2')
    expect(document.querySelector('[data-slot="esign-audit-trail"]')?.textContent).toContain('DOCUMENT_CREATED')

    // Open PDF Studio tab and click canvas to place a SIGNATURE field
    await tap(document.querySelector('[data-slot="esign-detail-tab-studio"]')!)
    await settle(80)
    await tap(document.querySelector('[data-slot="esign-pdf-canvas"]')!)
    await settle(140)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/documents/env_draft/fields')).toBe(true)
    expect(document.querySelector('[data-slot="esign-placed-field"]')).not.toBeNull()

    // Open Signature Pad tab, switch to Type mode, and adopt signature
    await tap(document.querySelector('[data-slot="esign-detail-tab-pad"]')!)
    await settle(80)
    await tap(document.querySelector('[data-slot="esign-pad-mode-type"]')!)
    await settle(60)
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Typed signature"]')!, 'Ada Lovelace')
    await tap(document.querySelector('[data-slot="esign-pad-apply"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="esign-adopted-preview"]')).not.toBeNull()

    // Switch back to Overview & execute DRAFT -> PENDING -> VOIDED
    await tap(document.querySelector('[data-slot="esign-detail-tab-overview"]')!)
    await settle(80)
    await tap(document.querySelector('[data-slot="esign-send-btn"]')!)
    await settle(160)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/documents/env_draft/send')).toBe(true)
    expect(document.querySelector('[data-slot="esign-audit-trail"]')?.textContent).toContain('DOCUMENT_SENT')

    await tap(document.querySelector('[data-slot="esign-void-btn"]')!)
    await settle(160)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/documents/env_draft/void')).toBe(true)
    expect(document.querySelector('[data-slot="esign-doc-detail"]')?.textContent).toContain('VOIDED')

    // Filter to COMPLETED and download sealed PDF
    await tap(document.querySelector('[data-slot="esign-filter-completed"]')!)
    await settle(100)
    const doneRow = document.querySelector('[data-slot="esign-doc-row"][data-doc-id="env_done"]')!
    expect(doneRow).not.toBeNull()
    await tap(doneRow)
    await settle(140)
    await tap(document.querySelector('[data-slot="esign-download-btn"]')!)
    await settle(140)
    expect(calls.some((c) => c.method === 'GET' && c.path === '/v1/esign/documents/env_done/download')).toBe(true)
    expect(document.querySelector('[data-slot="esign-status-banner"]')?.textContent).toContain('a94a8fe5ccb1')
  })

  test('executes public recipient token signing flow (/sign/:org/:token)', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'https://api.test').pathname
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method, path, body })

      if (method === 'GET' && path === '/v1/esign/o/hanzo/sign/tok_live_1') {
        return json({
          document: { id: 'doc_pub', title: 'Series A SAFE', status: 'PENDING', pageCount: 2 },
          recipient: { id: 'r_pub', name: 'Grace Hopper', email: 'grace@partner.io', role: 'SIGNER', status: 'SENT' },
          fields: [
            { id: 'f_sig', recipientId: 'r_pub', type: 'SIGNATURE', page: 1, x: 15, y: 72, width: 24, height: 8, required: true },
            { id: 'f_date', recipientId: 'r_pub', type: 'DATE', page: 1, x: 55, y: 72, width: 18, height: 5, required: true },
          ],
        })
      }
      if (method === 'POST' && path.includes('/fields/')) {
        return json({ id: path.split('/').pop(), value: body.value, filledAt: '2026-12-14T00:00:00Z' })
      }
      if (method === 'POST' && path === '/v1/esign/o/hanzo/sign/tok_live_1/complete') {
        return json({ id: 'doc_pub', title: 'Series A SAFE', status: 'COMPLETED' })
      }
      return json({})
    })

    at = await mount()
    await at.draw(
      createElement(Esign, {
        routeAt: 'hanzo/tok_live_1',
        requestContext: { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch },
      }),
    )
    await settle(160)

    expect(document.querySelector('[data-slot="esign-public-signer"]')?.textContent).toContain('Series A SAFE')

    // Fill signature field via Type Signature Pad
    await tap(document.querySelector('[data-slot="esign-fill-field-f_sig"]')!)
    await settle(80)
    await tap(document.querySelector('[data-slot="esign-pad-mode-type"]')!)
    await settle(60)
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Typed signature"]')!, 'Grace Hopper')
    await tap(document.querySelector('[data-slot="esign-pad-apply"]')!)
    await settle(140)

    // Stamp date field
    await tap(document.querySelector('[data-slot="esign-fill-field-f_date"]')!)
    await settle(140)

    // Complete execution
    await tap(document.querySelector('[data-slot="esign-public-complete-btn"]')!)
    await settle(160)

    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/o/hanzo/sign/tok_live_1/fields/f_sig')).toBe(true)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/o/hanzo/sign/tok_live_1/fields/f_date')).toBe(true)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/o/hanzo/sign/tok_live_1/complete')).toBe(true)
    expect(document.querySelector('[data-slot="esign-public-completed"]')).not.toBeNull()
  })
})
