import { describe, expect, test, vi } from 'vitest'
import {
  buildHmemBinary,
  computeResponseDiff,
  DEFAULT_LOCAL_MEMORY_ENGINE_URL,
  downloadBank,
  getEarnings,
  HMEM_MAGIC_BYTES,
  listBanks,
  listMountedLocalBanks,
  MemoryApiError,
  MEMORY_REVENUE_SPLIT,
  memoryTabPath,
  mountLocalBank,
  parseMemoryTab,
  publishBank,
  purchaseBank,
  queueBankTraining,
  rollbackLocalBanks,
  runMasteryAndControlProbe,
  runMemoryABProbe,
  sha256Hex,
  unmountLocalBank,
  validateHmemHeader,
} from './api'
import { MEMORY, memory, page, place } from '../lib/host'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

describe('fail-closed .hmem binary header validation', () => {
  test('accepts a valid v1 .hmem binary and extracts bank metadata', () => {
    const bytes = buildHmemBinary({
      bank_id: 'chem-synthesis-v1',
      namespace: 'science.chemistry',
      version: 2,
      head_width: 256,
      quant: 'Int4',
      rows: { '101': {}, '202': {} },
      symbol_index: { benzene: [101] },
    })
    const res = validateHmemHeader(bytes)
    expect(res.valid).toBe(true)
    expect(res.version).toBe(1)
    expect(res.metadata).toEqual({
      bank_id: 'chem-synthesis-v1',
      namespace: 'science.chemistry',
      version: 2,
      head_width: 256,
      quant: 'int4',
      sparse_rows: 2,
      symbol_entries: 1,
    })
  })

  test('rejects truncated headers, invalid magic, bad version, oversized/truncated payloads, and invalid metadata', () => {
    expect(validateHmemHeader(new Uint8Array([0x48, 0x4d, 0x45])).valid).toBe(false)

    const badMagic = buildHmemBinary({ bank_id: 'a', head_width: 64, quant: 'int8' })
    badMagic[0] = 0x58
    expect(validateHmemHeader(badMagic).valid).toBe(false)
    expect(validateHmemHeader(badMagic).error).toMatch(/magic/i)

    const badVersion = buildHmemBinary({ bank_id: 'a', head_width: 64, quant: 'int8' })
    new DataView(badVersion.buffer).setUint32(4, 2, true)
    expect(validateHmemHeader(badVersion).valid).toBe(false)
    expect(validateHmemHeader(badVersion).error).toMatch(/version/i)

    const zeroLen = new Uint8Array(16)
    zeroLen.set(HMEM_MAGIC_BYTES, 0)
    new DataView(zeroLen.buffer).setUint32(4, 1, true)
    new DataView(zeroLen.buffer).setUint32(8, 0, true)
    expect(validateHmemHeader(zeroLen).valid).toBe(false)

    const hugeHigh32 = new Uint8Array(32)
    hugeHigh32.set(HMEM_MAGIC_BYTES, 0)
    new DataView(hugeHigh32.buffer).setUint32(4, 1, true)
    new DataView(hugeHigh32.buffer).setUint32(8, 16, true)
    new DataView(hugeHigh32.buffer).setUint32(12, 1, true)
    expect(validateHmemHeader(hugeHigh32).valid).toBe(false)

    const validFull = buildHmemBinary({ bank_id: 'a', head_width: 64, quant: 'int8' })
    const truncatedPayload = validFull.subarray(0, validFull.byteLength - 4)
    expect(validateHmemHeader(truncatedPayload).valid).toBe(false)
    expect(validateHmemHeader(validFull, { maxPayloadBytes: 8 }).valid).toBe(false)

    const missingBankId = buildHmemBinary({ head_width: 64, quant: 'int4' })
    expect(validateHmemHeader(missingBankId).valid).toBe(false)

    const badQuant = buildHmemBinary({ bank_id: 'a', head_width: 64, quant: 'bf16' })
    expect(validateHmemHeader(badQuant).valid).toBe(false)

    const badWidth = buildHmemBinary({ bank_id: 'a', head_width: 0, quant: 'int4' })
    expect(validateHmemHeader(badWidth).valid).toBe(false)
  })
})

describe('Cloud Registry & gpu-jobs API decoding', () => {
  test('listBanks decodes registry entries, query filters, and returns empty honestly without fake banks', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    const fetchImpl: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init })
      return jsonResponse({
        total: 1,
        banks: [
          {
            id: 'bk_01',
            bank_id: 'org-chem-v1',
            name: 'Organic Chemistry Mechanisms',
            domain: 'science.chemistry',
            namespace: 'hanzo',
            version: 1,
            creator: 'lab-chem',
            quantization: 'int4',
            sparse_rows: 16384,
            head_width: 256,
            size_bytes: 2_450_000,
            content_sha256: 'a'.repeat(64),
            decontam_proof_sha256: 'b'.repeat(64),
            qualification_status: 'qualified',
            spdx_license: 'apache-2.0',
            pricing_mode: 'metered',
            price_per_call_usd: 0.0005,
            revenue_split: { creator: 80, validator: 15, protocol: 5 },
          },
        ],
      })
    }

    const res = await listBanks(
      { q: 'chem', domain: 'science.chemistry', qualification_status: 'qualified' },
      { baseUrl: 'https://api.hanzo.ai', token: 'tok-1', org: 'hanzo', fetchImpl },
    )

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(
      'https://api.hanzo.ai/v1/memory/banks?q=chem&domain=science.chemistry&qualification_status=qualified',
    )
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer tok-1')
    expect((calls[0].init?.headers as Record<string, string>)['X-Org-Id']).toBe('hanzo')
    expect(res.total).toBe(1)
    expect(res.banks[0]).toMatchObject({
      bank_id: 'org-chem-v1',
      domain: 'science.chemistry',
      qualification_status: 'qualified',
      spdx_license: 'apache-2.0',
      decontam_proof_sha256: 'b'.repeat(64),
      pricing_mode: 'metered',
      price_per_call_usd: 0.0005,
      revenue_split: { creator: 80, validator: 15, protocol: 5 },
    })

    const emptyRes = await listBanks(
      {},
      { baseUrl: 'https://api.hanzo.ai', fetchImpl: async () => jsonResponse({ data: [] }) },
    )
    expect(emptyRes.banks).toEqual([])
    expect(emptyRes.total).toBe(0)
  })

  test('publishBank fails closed on corrupt .hmem bytes and sends SHA-256 + 80/15/5 split on valid .hmem', async () => {
    const corrupt = new Uint8Array([1, 2, 3, 4, 5])
    await expect(
      publishBank(
        {
          name: 'Bad',
          domain: 'science.physics',
          quantization: 'int4',
          spdx_license: 'apache-2.0',
          pricing_mode: 'free',
          hmem_bytes: corrupt,
        },
        { baseUrl: 'https://api.hanzo.ai', fetchImpl: vi.fn() },
      ),
    ).rejects.toThrow(MemoryApiError)

    const validBytes = buildHmemBinary({
      bank_id: 'phys-qft-v1',
      namespace: 'public',
      version: 1,
      head_width: 128,
      quant: 'Int8',
      rows: { '1': {} },
    })
    const expectedSha = await sha256Hex(validBytes)
    let postedBody: Record<string, unknown> = {}
    const fetchImpl: typeof fetch = async (_url, init) => {
      postedBody = JSON.parse(String(init?.body))
      return jsonResponse({
        bank: {
          id: 'bk_phys',
          bank_id: 'phys-qft-v1',
          name: 'QFT Notes',
          domain: 'science.physics',
          quantization: 'int8',
          spdx_license: 'cc-by-4.0',
          content_sha256: expectedSha,
          qualification_status: 'candidate',
        },
      })
    }

    const out = await publishBank(
      {
        name: 'QFT Notes',
        domain: 'science.physics',
        quantization: 'int8',
        spdx_license: 'cc-by-4.0',
        pricing_mode: 'metered',
        price_per_call_usd: 0.001,
        hmem_bytes: validBytes,
      },
      { baseUrl: 'https://api.hanzo.ai', fetchImpl },
    )

    expect(postedBody.content_sha256).toBe(expectedSha)
    expect(postedBody.revenue_split).toEqual(MEMORY_REVENUE_SPLIT)
    expect(postedBody.sparse_rows).toBe(1)
    expect(postedBody.head_width).toBe(128)
    expect(out.bank_id).toBe('phys-qft-v1')
  })

  test('purchaseBank, downloadBank (fail-closed binary check), getEarnings, and queueBankTraining work cleanly', async () => {
    const purchaseFetch: typeof fetch = async (url, init) => {
      expect(String(url)).toBe('https://api.hanzo.ai/v1/memory/banks/law-contracts-v1/purchase')
      expect(JSON.parse(String(init?.body))).toEqual({ mode: 'metered' })
      return jsonResponse({ ok: true, bank_id: 'law-contracts-v1', mode: 'metered', metered_enabled: true })
    }
    const purchased = await purchaseBank(
      'law-contracts-v1',
      { mode: 'metered' },
      { baseUrl: 'https://api.hanzo.ai', fetchImpl: purchaseFetch },
    )
    expect(purchased.metered_enabled).toBe(true)

    // downloadBank verifies .hmem binary framing + optional x-hanzo-content-sha256 header
    const validBytes = buildHmemBinary({ bank_id: 'law-contracts-v1', head_width: 64, quant: 'int4' })
    const validSha = await sha256Hex(validBytes)
    const validBody = validBytes.buffer.slice(
      validBytes.byteOffset,
      validBytes.byteOffset + validBytes.byteLength,
    ) as ArrayBuffer
    const dl = await downloadBank('law-contracts-v1', {
      baseUrl: 'https://api.hanzo.ai',
      fetchImpl: async () =>
        new Response(validBody, {
          status: 200,
          headers: {
            'Content-Type': 'application/octet-stream',
            'x-hanzo-content-sha256': validSha,
          },
        }),
    })
    expect(dl.content_sha256).toBe(validSha)
    expect(dl.header?.valid).toBe(true)

    await expect(
      downloadBank('law-contracts-v1', {
        baseUrl: 'https://api.hanzo.ai',
        fetchImpl: async () =>
          new Response(validBody, {
            status: 200,
            headers: {
              'Content-Type': 'application/octet-stream',
              'x-hanzo-content-sha256': '0'.repeat(64),
            },
          }),
      }),
    ).rejects.toThrow(/SHA-256 mismatch/i)

    const earn = await getEarnings({
      baseUrl: 'https://api.hanzo.ai',
      fetchImpl: async () =>
        jsonResponse({
          total_usd: 124.5,
          pending_usd: 20.0,
          paid_usd: 104.5,
          total_calls: 249_000,
          total_licenses: 2,
          by_bank: [{ bank_id: 'org-chem-v1', name: 'Organic Chem', calls: 249_000, licenses: 2, gross_usd: 155.62, creator_usd: 124.5 }],
        }),
    })
    expect(earn.total_usd).toBe(124.5)
    expect(earn.split).toEqual({ creator: 80, validator: 15, protocol: 5 })

    let trainUrl = ''
    let trainBody: Record<string, unknown> = {}
    const job = await queueBankTraining(
      {
        name: 'Enterprise Docs Bank',
        domain: 'enterprise.docs',
        quantization: 'int4',
        spdx_license: 'apache-2.0',
        pricing_mode: 'free',
        dataset_name: 'docs.jsonl',
        dataset_sha256: 'c'.repeat(64),
        dataset_bytes: 4096,
      },
      {
        baseUrl: 'https://api.hanzo.ai',
        fetchImpl: async (url, init) => {
          trainUrl = String(url)
          trainBody = JSON.parse(String(init?.body))
          return jsonResponse({ id: 'act-gpu-9', workflow_id: 'wf-9', status: 'queued' })
        },
      },
    )
    expect(trainUrl).toBe('https://api.hanzo.ai/v1/workflow/namespaces/gpu-jobs/activities')
    expect(trainBody.command).toBe('hanzo memory train')
    expect(trainBody.namespace).toBe('gpu-jobs')
    expect((trainBody.input as Record<string, unknown>).revenue_split).toEqual({
      creator: 80,
      validator: 15,
      protocol: 5,
    })
    expect(job.id).toBe('act-gpu-9')
    expect(job.status).toBe('queued')
  })
})

describe('Local Hanzo Desktop Engine (/v1/memory/banks) payloads', () => {
  test('listMountedLocalBanks decodes live MVCC overlay_rev and mounted bank summaries', async () => {
    const status = await listMountedLocalBanks(DEFAULT_LOCAL_MEMORY_ENGINE_URL, {
      fetchImpl: async (url) => {
        expect(String(url)).toBe('http://127.0.0.1:36900/v1/memory/banks')
        return jsonResponse({
          model_id: 'zen7-35b-a3b',
          supported: true,
          mvcc_rev: 4,
          active: true,
          head_width: 256,
          ple_hash_fingerprint: 'ple-abc123',
          total_sparse_rows: 8192,
          total_estimated_bytes: 1_048_576,
          content_digest_sha256: 'f'.repeat(64),
          banks: [
            {
              bank_id: 'bio-crispr-v1',
              namespace: 'science.biology',
              version: 1,
              head_width: 256,
              quant: 'Int4',
              sparse_rows: 8192,
              symbol_entries: 1200,
              has_low_rank_delta: false,
              estimated_bytes: 1_048_576,
              content_sha256: 'e'.repeat(64),
            },
          ],
        })
      },
    })

    expect(status.online).toBe(true)
    expect(status.overlay_rev).toBe(4)
    expect(status.mvcc_rev).toBe(4)
    expect(status.banks).toHaveLength(1)
    expect(status.banks[0]).toMatchObject({
      bank_id: 'bio-crispr-v1',
      quant: 'int4',
      sparse_rows: 8192,
    })
  })

  test('mountLocalBank, unmountLocalBank, and rollbackLocalBanks validate inputs fail-closed and send exact payloads', async () => {
    await expect(
      mountLocalBank(DEFAULT_LOCAL_MEMORY_ENGINE_URL, { path: '/tmp/not-a-bank.bin' }, { fetchImpl: vi.fn() }),
    ).rejects.toThrow(/\.hmem extension/i)

    await expect(
      rollbackLocalBanks(DEFAULT_LOCAL_MEMORY_ENGINE_URL, -1, { fetchImpl: vi.fn() }),
    ).rejects.toThrow(/non-negative integer/i)

    const recorded: Array<{ url: string; body: Record<string, unknown>; headers: Record<string, string> }> = []
    const fetchImpl: typeof fetch = async (url, init) => {
      recorded.push({
        url: String(url),
        body: JSON.parse(String(init?.body)),
        headers: init?.headers as Record<string, string>,
      })
      return jsonResponse({
        model_id: 'zen7',
        action: 'ok',
        mvcc_rev: recorded.length,
        active_banks: recorded.length === 1 ? 1 : 0,
        bank_id: 'chem-v1',
        removed: recorded.length > 1,
      })
    }

    const mounted = await mountLocalBank(
      DEFAULT_LOCAL_MEMORY_ENGINE_URL,
      { path: '/data/banks/chem-v1.hmem', bank_id: 'chem-v1', namespace: 'science.chemistry', model: 'zen7' },
      { adminToken: 'secret-admin', fetchImpl },
    )
    expect(mounted.overlay_rev).toBe(1)

    const unmounted = await unmountLocalBank(
      DEFAULT_LOCAL_MEMORY_ENGINE_URL,
      { bank_id: 'chem-v1', namespace: 'science.chemistry', model: 'zen7' },
      { adminToken: 'secret-admin', fetchImpl },
    )
    expect(unmounted.removed).toBe(true)

    const rolledBack = await rollbackLocalBanks(DEFAULT_LOCAL_MEMORY_ENGINE_URL, 0, {
      adminToken: 'secret-admin',
      model: 'zen7',
      fetchImpl,
    })
    expect(rolledBack.ok).toBe(true)

    expect(recorded[0].url).toBe('http://127.0.0.1:36900/v1/memory/banks/mount')
    expect(recorded[0].body).toEqual({
      path: '/data/banks/chem-v1.hmem',
      bank_id: 'chem-v1',
      namespace: 'science.chemistry',
      model: 'zen7',
    })
    expect(recorded[0].headers.Authorization).toBe('Bearer secret-admin')
    expect(recorded[0].headers['X-Hanzo-Admin-Token']).toBe('secret-admin')

    expect(recorded[1].url).toBe('http://127.0.0.1:36900/v1/memory/banks/unmount')
    expect(recorded[1].body).toEqual({
      bank_id: 'chem-v1',
      namespace: 'science.chemistry',
      model: 'zen7',
    })

    expect(recorded[2].url).toBe('http://127.0.0.1:36900/v1/memory/banks/rollback')
    expect(recorded[2].body).toEqual({ target_rev: 0, model: 'zen7' })
  })
})

describe('Live A/B Mastery & Zero-Forgetting Probe scoping (memory_banks)', () => {
  test('runMemoryABProbe calls /v1/chat/completions twice (base without memory_banks vs memory_banks: [bankId])', async () => {
    const bodies: Array<Record<string, unknown>> = []
    const fetchImpl: typeof fetch = async (url, init) => {
      expect(String(url)).toBe('http://127.0.0.1:36900/v1/chat/completions')
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      bodies.push(body)
      const hasBank = Array.isArray(body.memory_banks) && body.memory_banks.length > 0
      return jsonResponse({
        model: 'zen7',
        overlay_rev: hasBank ? 3 : 0,
        choices: [
          {
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: hasBank
                ? 'Catalyst ZN-42 yields 94.2% stereoselectivity at 298K.'
                : 'I do not have specific experimental yield data for catalyst ZN-42.',
            },
          },
        ],
        usage: { prompt_tokens: 18, completion_tokens: 14, total_tokens: 32 },
        ...(hasBank
          ? {
              x_hanzo_memory_usage: {
                banks_requested: ['chem-v1'],
                banks_activated: ['chem-v1'],
                overlay_rev: 3,
                sparse_rows_hit: 42,
                metered_cost_usd: 0.0005,
              },
            }
          : {}),
      })
    }

    const res = await runMemoryABProbe(
      DEFAULT_LOCAL_MEMORY_ENGINE_URL,
      'What is the yield of catalyst ZN-42?',
      'chem-v1',
      { model: 'zen7', fetchImpl },
    )

    expect(bodies).toHaveLength(2)
    expect('memory_banks' in bodies[0]).toBe(false)
    expect(bodies[1].memory_banks).toEqual(['chem-v1'])
    expect(res.overlay_rev).toBe(3)
    expect(res.x_hanzo_memory_usage?.sparse_rows_hit).toBe(42)
    expect(res.x_hanzo_memory_usage?.banks_activated).toEqual(['chem-v1'])
    expect(res.diff.changed).toBe(true)
    expect(res.diff.exact_match).toBe(false)
    expect(res.diff.added_words).toContain('94.2')
  })

  test('runMasteryAndControlProbe confirms domain transfer and zero drift on unrelated control prompt', async () => {
    const fetchImpl: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      const prompt = ((body.messages as Array<{ content: string }>)[0]?.content ?? '').toLowerCase()
      const hasBank = Array.isArray(body.memory_banks) && body.memory_banks.length > 0
      const content = prompt.includes('capital of france')
        ? 'Paris'
        : hasBank
          ? 'Exact mechanism via bridged intermediate B-7.'
          : 'Insufficient domain data.'
      return jsonResponse({
        model: 'zen7',
        overlay_rev: hasBank ? 5 : 0,
        choices: [{ message: { content }, finish_reason: 'stop' }],
      })
    }

    const comparison = await runMasteryAndControlProbe(
      DEFAULT_LOCAL_MEMORY_ENGINE_URL,
      'Explain reaction B-7 mechanism.',
      'What is the capital of France?',
      'chem-v1',
      { fetchImpl },
    )

    expect(comparison.transfer_detected).toBe(true)
    expect(comparison.zero_drift_verified).toBe(true)
    expect(comparison.control?.diff.exact_match).toBe(true)
    expect(computeResponseDiff('Paris', 'Paris').exact_match).toBe(true)
  })
})

describe('/memory route & tab navigation', () => {
  test('host place/page and tab helpers resolve /memory and all 4 studio tabs cleanly', () => {
    expect(MEMORY).toBe('/memory')
    expect(memory()).toBe('/memory')
    expect(memory('mounted')).toBe('/memory/mounted')
    expect(place('/memory')).toEqual({ mode: 'memory' })
    expect(place('/memory/discover')).toEqual({ mode: 'memory' })
    expect(place('/memory/mounted')).toEqual({ mode: 'memory', tab: 'mounted' })
    expect(place('/memory/create')).toEqual({ mode: 'memory', tab: 'create' })
    expect(place('/memory/test')).toEqual({ mode: 'memory', tab: 'test' })
    expect(page('/memory')).toBe('/memory')
    expect(page('/memory/test')).toBe('/memory/test')
    expect(parseMemoryTab('/memory')).toBe('discover')
    expect(parseMemoryTab('/memory/mounted')).toBe('mounted')
    expect(parseMemoryTab('/memory', '?tab=create')).toBe('create')
    expect(memoryTabPath('discover')).toBe('/memory')
    expect(memoryTabPath('test')).toBe('/memory/test')
  })
})
