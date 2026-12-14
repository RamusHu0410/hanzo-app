import { describe, expect, test, vi } from 'vitest'
import {
  addEsignField,
  addEsignRecipient,
  completePublicSigning,
  getPublicSigningSession,
  normalizeAuditEvent,
  parsePublicSignPath,
  rejectPublicSigning,
  submitPublicFieldValue,
} from './api'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('eSign API contract & public token signing', () => {
  test('parses real backend audit event action names instead of generic EVENT', () => {
    expect(normalizeAuditEvent({ id: 'a1', action: 'DOCUMENT_CREATED', createdAt: '2026-12-14T00:00:00Z' }).action).toBe('DOCUMENT_CREATED')
    expect(normalizeAuditEvent({ id: 'a2', actionType: 'DOCUMENT_SENT', createdAt: '2026-12-14T00:00:00Z' }).action).toBe('DOCUMENT_SENT')
    expect(normalizeAuditEvent({ id: 'a3', event_type: 'RECIPIENT_SIGNED', createdAt: '2026-12-14T00:00:00Z' }).action).toBe('RECIPIENT_SIGNED')
    expect(normalizeAuditEvent({ id: 'a4', type: 'DOCUMENT_VOIDED', createdAt: '2026-12-14T00:00:00Z' }).action).toBe('DOCUMENT_VOIDED')
  })

  test('parses public signing route paths cleanly', () => {
    expect(parsePublicSignPath('hanzo/tok_abc')).toEqual({ org: 'hanzo', token: 'tok_abc' })
    expect(parsePublicSignPath('/sign/hanzo/tok_abc')).toEqual({ org: 'hanzo', token: 'tok_abc' })
    expect(parsePublicSignPath('/o/acme/sign/tok_xyz')).toEqual({ org: 'acme', token: 'tok_xyz' })
    expect(parsePublicSignPath('env_single_id')).toBeNull()
  })

  test('hits recipients, fields, and public token signing endpoints', async () => {
    const calls: Array<{ method: string; path: string; auth?: string | null; body?: unknown }> = []
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname
      const method = init?.method ?? 'GET'
      const headers = (init?.headers ?? {}) as Record<string, string>
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method, path, auth: headers.Authorization ?? null, body })
      if (path.endsWith('/sign/tok_123')) {
        return json({
          document: { id: 'doc_1', title: 'SAFE', status: 'PENDING', pageCount: 2 },
          recipient: { id: 'rec_1', name: 'Grace', email: 'grace@vc.com', status: 'SENT' },
          fields: [{ id: 'fld_1', recipientId: 'rec_1', type: 'SIGNATURE', page: 1, x: 20, y: 70, width: 24, height: 8 }],
        })
      }
      return json({ id: 'ok_1', type: 'SIGNATURE', x: 20, y: 70, width: 24, height: 8 })
    })
    const ctx = { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch }

    await addEsignRecipient('doc_1', { name: 'Grace', email: 'grace@vc.com', role: 'SIGNER' }, ctx)
    await addEsignField('doc_1', { recipientId: 'rec_1', type: 'SIGNATURE', page: 1, x: 20, y: 70, width: 24, height: 8 }, ctx)
    const session = await getPublicSigningSession('hanzo', 'tok_123', ctx)
    expect(session.fields).toHaveLength(1)
    await submitPublicFieldValue('hanzo', 'tok_123', 'fld_1', 'data:image/png;base64,abc', ctx)
    await completePublicSigning('hanzo', 'tok_123', ctx)
    await rejectPublicSigning('hanzo', 'tok_123', 'Incorrect terms', ctx)

    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /v1/esign/documents/doc_1/recipients',
      'POST /v1/esign/documents/doc_1/fields',
      'GET /v1/esign/o/hanzo/sign/tok_123',
      'POST /v1/esign/o/hanzo/sign/tok_123/fields/fld_1',
      'POST /v1/esign/o/hanzo/sign/tok_123/complete',
      'POST /v1/esign/o/hanzo/sign/tok_123/reject',
    ])
    // Public routes must not leak auth header
    expect(calls[2]!.auth).toBeNull()
    expect(calls[3]!.auth).toBeNull()
  })
})
