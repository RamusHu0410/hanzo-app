// @vitest-environment happy-dom
// Hanzo eSign — real @hanzo/gui + @hanzo/ui rendering test covering loading/empty/error/populated states,
// status filtering, sequential & parallel recipients, send/void/download sealed PDF actions, and audit trail.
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

  test('executes DRAFT -> PENDING -> VOIDED status transitions, sealed PDF download, and audit trail view', async () => {
    const docs: Record<string, Record<string, unknown>> = {
      env_draft: {
        id: 'env_draft',
        title: 'Mutual NDA — Enterprise Partner',
        message: 'Please review and sign sequentially.',
        status: 'DRAFT',
        signingOrder: 'SEQUENTIAL',
        recipients: [
          { id: 'r1', name: 'Ada Lovelace', email: 'ada@hanzo.ai', role: 'SIGNER', signingOrder: 1, status: 'PENDING' },
          { id: 'r2', name: 'Grace Hopper', email: 'grace@partner.io', role: 'SIGNER', signingOrder: 2, status: 'PENDING' },
        ],
        auditTrail: [
          { id: 'e1', type: 'CREATED', actor: 'Ada Lovelace', summary: 'Envelope drafted', createdAt: '2026-12-13T20:00:00Z' },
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
        auditTrail: [
          { id: 'e2', type: 'COMPLETED', actor: 'Lead Partner', summary: 'All signatures sealed', createdAt: '2026-12-12T18:30:00Z' },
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
      if (method === 'POST' && path === '/v1/esign/documents/env_draft/send') {
        docs.env_draft = {
          ...docs.env_draft,
          status: 'PENDING',
          auditTrail: [
            ...(docs.env_draft.auditTrail as unknown[]),
            { id: 'e_sent', type: 'SENT', actor: 'Ada Lovelace', summary: 'Dispatched to signer #1', createdAt: '2026-12-13T21:00:00Z' },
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
            { id: 'e_void', type: 'VOIDED', actor: 'Ada Lovelace', summary: 'Voided by sender', createdAt: '2026-12-13T21:05:00Z' },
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
          auditTrail: [{ id: 'en1', type: 'CREATED', summary: 'Created', createdAt: '2026-12-13T22:00:00Z' }],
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

    // Verify sequential recipients and initial DRAFT status + audit trail
    expect(document.body.textContent).toContain('Mutual NDA — Enterprise Partner')
    expect(document.querySelector('[data-slot="esign-recipients"]')?.textContent).toContain('#1')
    expect(document.querySelector('[data-slot="esign-recipients"]')?.textContent).toContain('#2')
    expect(document.querySelector('[data-slot="esign-audit-trail"]')?.textContent).toContain('CREATED')

    // Send DRAFT -> PENDING
    await tap(document.querySelector('[data-slot="esign-send-btn"]')!)
    await settle(160)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/esign/documents/env_draft/send')).toBe(true)
    expect(document.querySelector('[data-slot="esign-doc-detail"]')?.textContent).toContain('PENDING')
    expect(document.querySelector('[data-slot="esign-audit-trail"]')?.textContent).toContain('SENT')

    // Void PENDING -> VOIDED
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

    // Create a new sequential envelope
    await tap(document.querySelector('[data-slot="esign-new-btn"]')!)
    await settle(80)
    await tap(document.querySelector('[data-slot="esign-order-sequential"]')!)
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Document title"]')!, 'Advisor Agreement')
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Recipient name"]')!, 'Alan Turing')
    await typeInto(document.querySelector<HTMLInputElement>('input[aria-label="Recipient email"]')!, 'alan@bletchley.org')
    await tap(document.querySelector('[data-slot="esign-create-submit"]')!)
    await settle(160)

    const createCall = calls.find((c) => c.method === 'POST' && c.path === '/v1/esign/documents')
    expect(createCall?.body).toMatchObject({ title: 'Advisor Agreement', signingOrder: 'SEQUENTIAL' })
  })
})
