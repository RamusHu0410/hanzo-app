import { describe, expect, test, vi } from 'vitest'
import {
  isValidLuhn,
  parseCustomTerms,
  sanitizeCorpusText,
} from './sanitizer'
import {
  buildHmemBinary,
  DEFAULT_LOCAL_MEMORY_ENGINE_URL,
  MAX_RESALE_ROYALTY_BPS,
  MemoryApiError,
  publishBank,
  queueBankTraining,
  queueLocalPrivateTraining,
  resaleRoyaltyPctToBps,
} from './api'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('local privacy sanitizer: secret detectors', () => {
  test('redacts all supported API key prefixes (sk-, ghp_, gho_, AKIA, hf_, hnz_, AIza)', async () => {
    const keys = [
      'sk-proj-1234567890abcdef1234567890',
      'ghp_1234567890abcdef1234567890abcdef',
      'gho_abcdef1234567890abcdef1234567890',
      'AKIAIOSFODNN7EXAMPLE',
      'hf_AbCdEfGhIjKlMnOpQrStUvWxYz1234',
      'hnz_live_9876543210fedcba98765432',
      'AIzaSyD-1234567890abcdefghijklmnopqr',
    ]
    const corpus = keys.map((k, i) => `line_${i}: token=${k}`).join('\n')
    const res = await sanitizeCorpusText(corpus)

    expect(res.shareSafe).toBe(true)
    expect(res.verification.remainingSecrets).toBe(0)
    expect(res.verification.remainingPii).toBe(0)
    expect(res.details.apiKeys).toBe(keys.length)
    expect(res.counts.secrets).toBe(keys.length)
    for (const k of keys) {
      expect(res.sanitizedText).not.toContain(k)
    }
    expect(res.sanitizedText).toContain('[REDACTED_API_KEY]')
  })

  test('redacts PEM private key blocks, JWTs, and opaque Bearer tokens', async () => {
    const pem = [
      '-----BEGIN RSA PRIVATE KEY-----',
      'MIIEowIBAAKCAQEAn9fakeKeyMaterialLineOne1234567890',
      'MIIEowIBAAKCAQEAn9fakeKeyMaterialLineTwo0987654321',
      '-----END RSA PRIVATE KEY-----',
    ].join('\n')
    const ecPem = [
      '-----BEGIN EC PRIVATE KEY-----',
      'MHcCAQEEIPfakeEcKeyBody1234567890',
      '-----END EC PRIVATE KEY-----',
    ].join('\n')
    const jwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzQyIiwib3JnIjoiaGFuem8ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
    const opaqueBearer = 'opaque_session_secret_9a8b7c6d5e4f3a2b1c'

    const corpus = [
      'Deploy notes:',
      pem,
      ecPem,
      `JWT sample: ${jwt}`,
      `Authorization: Bearer ${opaqueBearer}`,
    ].join('\n')

    const res = await sanitizeCorpusText(corpus)
    expect(res.shareSafe).toBe(true)
    expect(res.details.pemPrivateKeys).toBe(2)
    expect(res.details.jwts).toBe(1)
    expect(res.details.bearerTokens).toBe(1)
    expect(res.counts.secrets).toBe(4)
    expect(res.sanitizedText).not.toContain('BEGIN RSA PRIVATE KEY')
    expect(res.sanitizedText).not.toContain('BEGIN EC PRIVATE KEY')
    expect(res.sanitizedText).not.toContain(jwt)
    expect(res.sanitizedText).not.toContain(opaqueBearer)
    expect(res.sanitizedText).toContain('[REDACTED_PEM_PRIVATE_KEY]')
    expect(res.sanitizedText).toContain('[REDACTED_JWT]')
    expect(res.sanitizedText).toContain('Bearer [REDACTED_BEARER_TOKEN]')
  })
})

describe('local privacy sanitizer: PII detectors & Luhn credit card verification', () => {
  test('validates Luhn checksums positively and rejects non-Luhn / all-zero numbers', () => {
    expect(isValidLuhn('4111 1111 1111 1111')).toBe(true)
    expect(isValidLuhn('4532-0151-1283-0366')).toBe(true)
    expect(isValidLuhn('378282246310005')).toBe(true)
    expect(isValidLuhn('5500000000000004')).toBe(true)

    // Non-Luhn and invalid lengths / all zeros must return false
    expect(isValidLuhn('4111-1111-1111-1112')).toBe(false)
    expect(isValidLuhn('1234567890123456')).toBe(false)
    expect(isValidLuhn('0000000000000000')).toBe(false)
    expect(isValidLuhn('411111111111')).toBe(false) // 12 digits (<13)
  })

  test('redacts SSNs, Luhn-valid credit cards, emails, phones, and IPv4 while preserving non-Luhn IDs and invalid IPs', async () => {
    const validCard1 = '4111 1111 1111 1111'
    const validCard2 = '3782-822463-10005'
    const nonLuhnTrackingId = '4111-1111-1111-1112'
    const nonLuhnOrderId = '1234567890123456'

    const corpus = [
      'Patient SSN: 123-45-6789 and backup SSN: 987654321.',
      `Billing Visa ${validCard1} and Amex ${validCard2}.`,
      `Non-Luhn tracking ID ${nonLuhnTrackingId} and order ${nonLuhnOrderId} must stay intact.`,
      'Contact alice.smith+lab@clinic.example.org for protocol updates.',
      'Call (415) 555-0199 or 650-555-0144 or +44 20 7946 0958.',
      'Internal nodes 10.24.0.8 and 192.168.1.42 handled v1.2.3 (invalid ip 999.999.999.999).',
    ].join('\n')

    const res = await sanitizeCorpusText(corpus)
    expect(res.shareSafe).toBe(true)
    expect(res.verification.remainingPii).toBe(0)
    expect(res.details.ssns).toBe(2)
    expect(res.details.creditCards).toBe(2)
    expect(res.details.emails).toBe(1)
    expect(res.details.phones).toBe(3)
    expect(res.details.ipv4Addresses).toBe(2)
    expect(res.counts.pii).toBe(10)

    expect(res.sanitizedText).not.toContain('123-45-6789')
    expect(res.sanitizedText).not.toContain('987654321')
    expect(res.sanitizedText).not.toContain(validCard1)
    expect(res.sanitizedText).not.toContain(validCard2)
    expect(res.sanitizedText).not.toContain('alice.smith+lab@clinic.example.org')
    expect(res.sanitizedText).not.toContain('(415) 555-0199')
    expect(res.sanitizedText).not.toContain('650-555-0144')
    expect(res.sanitizedText).not.toContain('+44 20 7946 0958')
    expect(res.sanitizedText).not.toContain('10.24.0.8')
    expect(res.sanitizedText).not.toContain('192.168.1.42')

    // Negative checks: non-Luhn IDs, semver, and invalid IPv4 octets are NOT falsely redacted
    expect(res.sanitizedText).toContain(nonLuhnTrackingId)
    expect(res.sanitizedText).toContain(nonLuhnOrderId)
    expect(res.sanitizedText).toContain('v1.2.3')
    expect(res.sanitizedText).toContain('999.999.999.999')
  })
})

describe('local privacy sanitizer: custom terms, deduplication, report hygiene, fail-closed & SHA-256', () => {
  test('redacts custom org/client/patient terms longest-first, case-insensitively, without corrupting placeholders', async () => {
    const terms = parseCustomTerms('Acme, Acme Medical Group\nPatient-402; REDACTED')
    expect(terms[0]).toBe('Acme Medical Group')

    const corpus = [
      'Acme Medical Group partnered with acme labs on Patient-402.',
      'Email: doctor@hospital.org',
    ].join('\n')

    const res = await sanitizeCorpusText(corpus, { customTerms: terms })
    expect(res.shareSafe).toBe(true)
    expect(res.counts.custom).toBe(3)
    expect(res.counts.pii).toBe(1)
    expect(res.sanitizedText).not.toMatch(/acme/i)
    expect(res.sanitizedText).not.toContain('Patient-402')
    expect(res.sanitizedText).toContain('[REDACTED_TERM]')
    expect(res.sanitizedText).toContain('[REDACTED_EMAIL]')
  })

  test('deduplicates exact duplicate non-empty lines for anti-regurgitation and honors dedupLines: false', async () => {
    const corpus = [
      'Catalyst ZN-42 achieves 94.2% yield at 298K.',
      'Solvent: anhydrous THF under argon.',
      'Catalyst ZN-42 achieves 94.2% yield at 298K.',
      '   Solvent: anhydrous THF under argon.   ',
      'Final recrystallization from heptane.',
    ].join('\n')

    const deduped = await sanitizeCorpusText(corpus)
    expect(deduped.counts.duplicates).toBe(2)
    expect(deduped.details.duplicateLines).toBe(2)
    expect(deduped.sanitizedText.split('\n')).toEqual([
      'Catalyst ZN-42 achieves 94.2% yield at 298K.',
      'Solvent: anhydrous THF under argon.',
      'Final recrystallization from heptane.',
    ])

    const kept = await sanitizeCorpusText(corpus, { dedupLines: false })
    expect(kept.counts.duplicates).toBe(0)
    expect(kept.sanitizedText.split('\n')).toHaveLength(5)
  })

  test('never leaks raw PII, secrets, or custom terms inside the sanitization report', async () => {
    const secret = 'hnz_live_supersecret1234567890abcd'
    const email = 'jane.doe@secretclinic.org'
    const ssn = '555-44-3322'
    const card = '4111 1111 1111 1111'
    const patient = 'PatientZero-X99'

    const corpus = `Key ${secret} | ${email} | ${ssn} | ${card} | ${patient}`
    const res = await sanitizeCorpusText(corpus, { customTerms: [patient] })
    const serializedReport = JSON.stringify(res.report)

    expect(res.shareSafe).toBe(true)
    expect(serializedReport).not.toContain(secret)
    expect(serializedReport).not.toContain(email)
    expect(serializedReport).not.toContain(ssn)
    expect(serializedReport).not.toContain(card)
    expect(serializedReport).not.toContain(patient)
    expect(serializedReport).not.toContain('4111')
  })

  test('fails closed (shareSafe: false) when redaction is disabled on dirty input', async () => {
    const dirtySecrets = 'token=sk-live-1234567890abcdef123456'
    const resSecretsDisabled = await sanitizeCorpusText(dirtySecrets, {
      redactSecrets: false,
      redactPii: true,
    })
    expect(resSecretsDisabled.shareSafe).toBe(false)
    expect(resSecretsDisabled.report.shareSafe).toBe(false)
    expect(resSecretsDisabled.verification.remainingSecrets).toBe(1)
    expect(resSecretsDisabled.verification.remainingPii).toBe(0)

    const dirtyPii = 'Email ceo@acme.example and SSN 123-45-6789 for Acme Holdings'
    const resPiiDisabled = await sanitizeCorpusText(dirtyPii, {
      redactSecrets: true,
      redactPii: false,
      customTerms: ['Acme Holdings'],
    })
    expect(resPiiDisabled.shareSafe).toBe(false)
    expect(resPiiDisabled.verification.remainingSecrets).toBe(0)
    expect(resPiiDisabled.verification.remainingPii).toBe(3)
    expect(resPiiDisabled.verification.remainingCustomTerms).toBe(1)

    // Even when fail-closed, zero raw PII appears in report
    const reportJson = JSON.stringify(resPiiDisabled.report)
    expect(reportJson).not.toContain('ceo@acme.example')
    expect(reportJson).not.toContain('123-45-6789')
    expect(reportJson).not.toContain('Acme Holdings')
  })

  test('computes deterministic 64-hex Web Crypto sanitizationSha256 over canonical output + report', async () => {
    const corpus = 'Notes from alice@example.com with key hnz_1234567890abcdef123456\nRepeated\nRepeated'
    const a = await sanitizeCorpusText(corpus)
    const b = await sanitizeCorpusText(corpus)
    const c = await sanitizeCorpusText(`${corpus}\nExtra unique line`)

    expect(a.sanitizationSha256).toMatch(/^[0-9a-f]{64}$/)
    expect(a.sanitizationSha256).toBe(b.sanitizationSha256)
    expect(a.report.sanitizationSha256).toBe(a.sanitizationSha256)
    expect(c.sanitizationSha256).not.toBe(a.sanitizationSha256)
  })
})

describe('4-tier visibility, local-only fail-closed guard & secondary resale royalty controls', () => {
  test('resaleRoyaltyPctToBps enforces 0–10% (0–1000 bps) bounds fail-closed', () => {
    expect(resaleRoyaltyPctToBps(0)).toBe(0)
    expect(resaleRoyaltyPctToBps(2.5)).toBe(250)
    expect(resaleRoyaltyPctToBps(5)).toBe(500)
    expect(resaleRoyaltyPctToBps(10)).toBe(MAX_RESALE_ROYALTY_BPS)
    expect(() => resaleRoyaltyPctToBps(-0.1)).toThrow(MemoryApiError)
    expect(() => resaleRoyaltyPctToBps(10.5)).toThrow(MemoryApiError)
    expect(() => resaleRoyaltyPctToBps(Number.NaN)).toThrow(MemoryApiError)
  })

  test('private visibility fails closed against cloud publish/train and routes strictly to local hanzod', async () => {
    const cloudFetch = vi.fn()
    const validBytes = buildHmemBinary({ bank_id: 'priv-v1', head_width: 64, quant: 'int4' })

    await expect(
      publishBank(
        {
          name: 'Private Bank',
          domain: 'enterprise.docs',
          quantization: 'int4',
          spdx_license: 'proprietary',
          visibility: 'private',
          pricing_mode: 'free',
          hmem_bytes: validBytes,
        },
        { baseUrl: 'https://api.hanzo.ai', fetchImpl: cloudFetch },
      ),
    ).rejects.toThrow(/Private \(Local Only\)/i)

    await expect(
      queueBankTraining(
        {
          name: 'Private Corpus',
          domain: 'enterprise.docs',
          quantization: 'int4',
          spdx_license: 'proprietary',
          visibility: 'private',
          pricing_mode: 'free',
          dataset_name: 'private.jsonl',
          dataset_sha256: 'a'.repeat(64),
          dataset_bytes: 1024,
        },
        { baseUrl: 'https://api.hanzo.ai', fetchImpl: cloudFetch },
      ),
    ).rejects.toThrow(/Private \(Local Only\)/i)
    expect(cloudFetch).not.toHaveBeenCalled()

    let localUrl = ''
    const localRes = await queueLocalPrivateTraining(
      DEFAULT_LOCAL_MEMORY_ENGINE_URL,
      {
        name: 'Private Corpus',
        domain: 'enterprise.docs',
        quantization: 'int4',
        dataset_name: 'private.jsonl',
        dataset_sha256: 'a'.repeat(64),
        dataset_bytes: 1024,
      },
      {
        fetchImpl: async (url) => {
          localUrl = String(url)
          return jsonResponse({ id: 'local-job-7', status: 'queued_local' })
        },
      },
    )
    expect(localUrl).toBe('http://127.0.0.1:36900/v1/memory/train')
    expect(localRes.local_only).toBe(true)
    expect(localRes.job_id).toBe('local-job-7')
  })

  test('market visibility sends $AI prices, 0–10% resale royalty bps, blind_metered_serving, and sanitization_sha256', async () => {
    const validBytes = buildHmemBinary({ bank_id: 'market-chem-v1', head_width: 128, quant: 'int4' })
    const sanitized = await sanitizeCorpusText('Catalyst ZN-42 yield=94.2% contact dr@lab.org')
    expect(sanitized.shareSafe).toBe(true)

    // Rejects >10% resale royalty fail-closed
    await expect(
      publishBank(
        {
          name: 'Over-royalty',
          domain: 'science.chemistry',
          quantization: 'int4',
          spdx_license: 'proprietary',
          visibility: 'market',
          pricing_mode: 'metered',
          resale_royalty_bps: 1500,
          hmem_bytes: validBytes,
        },
        { baseUrl: 'https://api.hanzo.ai', fetchImpl: vi.fn() },
      ),
    ).rejects.toThrow(/0 and 1000 bps/i)

    let posted: Record<string, unknown> = {}
    const out = await publishBank(
      {
        name: 'Market Chem Bank',
        domain: 'science.chemistry',
        quantization: 'int4',
        spdx_license: 'proprietary',
        visibility: 'market',
        sanitization_sha256: sanitized.sanitizationSha256,
        encryption_envelope: 'poai-enclave',
        pricing_mode: 'metered',
        price_per_call_ai: 0.005,
        license_price_ai: 49,
        buyout_price_ai: 2500,
        resale_royalty_bps: resaleRoyaltyPctToBps(7.5),
        blind_metered_serving: true,
        hmem_bytes: validBytes,
      },
      {
        baseUrl: 'https://api.hanzo.ai',
        fetchImpl: async (_url, init) => {
          posted = JSON.parse(String(init?.body))
          return jsonResponse({
            bank: {
              id: 'bk_market_1',
              bank_id: 'market-chem-v1',
              name: 'Market Chem Bank',
              domain: 'science.chemistry',
              visibility: 'market',
              sanitization_sha256: sanitized.sanitizationSha256,
              encryption_envelope: 'poai-enclave',
              price_per_call_ai: 0.005,
              license_price_ai: 49,
              buyout_price_ai: 2500,
              resale_royalty_bps: 750,
              blind_metered_serving: true,
              spdx_license: 'proprietary',
            },
          })
        },
      },
    )

    expect(posted.visibility).toBe('market')
    expect(posted.sanitization_sha256).toBe(sanitized.sanitizationSha256)
    expect(posted.encryption_envelope).toBe('poai-enclave')
    expect(posted.price_per_call_ai).toBe(0.005)
    expect(posted.license_price_ai).toBe(49)
    expect(posted.buyout_price_ai).toBe(2500)
    expect(posted.resale_royalty_bps).toBe(750)
    expect(posted.blind_metered_serving).toBe(true)

    expect(out.visibility).toBe('market')
    expect(out.sanitization_sha256).toBe(sanitized.sanitizationSha256)
    expect(out.resale_royalty_bps).toBe(750)
    expect(out.blind_metered_serving).toBe(true)
  })

  test('org and public visibility forward iam-pq-wrap / open-standard licenses and sanitization_sha256 on queueBankTraining', async () => {
    const sanitized = await sanitizeCorpusText('Protocol alpha verified for Acme Bio.', {
      customTerms: ['Acme Bio'],
    })
    expect(sanitized.shareSafe).toBe(true)

    const payloads: Array<Record<string, unknown>> = []
    const fetchImpl: typeof fetch = async (_url, init) => {
      payloads.push(JSON.parse(String(init?.body)))
      return jsonResponse({ id: `job-${payloads.length}`, status: 'queued' })
    }

    const orgJob = await queueBankTraining(
      {
        name: 'Org Internal SOP',
        domain: 'enterprise.docs',
        quantization: 'int4',
        spdx_license: 'proprietary',
        visibility: 'org',
        encryption_envelope: 'iam-pq-wrap',
        sanitization_sha256: sanitized.sanitizationSha256,
        pricing_mode: 'free',
        dataset_name: 'sop.jsonl',
        dataset_sha256: 'd'.repeat(64),
        dataset_bytes: 2048,
      },
      { baseUrl: 'https://api.hanzo.ai', fetchImpl },
    )

    const publicJob = await queueBankTraining(
      {
        name: 'Open Bio Commons',
        domain: 'science.biology',
        quantization: 'int4',
        spdx_license: 'cc-by-4.0',
        visibility: 'public',
        encryption_envelope: 'none',
        sanitization_sha256: sanitized.sanitizationSha256,
        pricing_mode: 'free',
        dataset_name: 'bio.jsonl',
        dataset_sha256: 'e'.repeat(64),
        dataset_bytes: 4096,
      },
      { baseUrl: 'https://api.hanzo.ai', fetchImpl },
    )

    expect(orgJob.visibility).toBe('org')
    expect(orgJob.sanitization_sha256).toBe(sanitized.sanitizationSha256)
    expect((payloads[0].input as Record<string, unknown>).encryption_envelope).toBe('iam-pq-wrap')
    expect((payloads[0].input as Record<string, unknown>).sanitization_sha256).toBe(
      sanitized.sanitizationSha256,
    )

    expect(publicJob.visibility).toBe('public')
    expect((payloads[1].input as Record<string, unknown>).spdx_license).toBe('cc-by-4.0')
    expect((payloads[1].input as Record<string, unknown>).sanitization_sha256).toBe(
      sanitized.sanitizationSha256,
    )
  })
})
