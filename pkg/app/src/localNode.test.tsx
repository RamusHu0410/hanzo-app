// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const { part, inputPart, buttonPart } = vi.hoisted(() => {
  type AnyProps = Record<string, unknown> & { children?: ReactNode }
  const keepDomProps = (rest: AnyProps) => {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(rest)) {
      if (
        k === 'role' ||
        k === 'disabled' ||
        k === 'value' ||
        k === 'placeholder' ||
        k === 'onClick' ||
        k === 'onChange' ||
        k === 'onKeyDown' ||
        k.startsWith('data-') ||
        k.startsWith('aria-')
      ) {
        out[k] = v
      }
    }
    return out
  }
  const part = ({ children, ...rest }: AnyProps) => createElement('div', keepDomProps(rest), children)
  const buttonPart = ({ children, ...rest }: AnyProps) =>
    createElement('button', { type: 'button', ...keepDomProps(rest) }, children)
  const inputPart = ({ children: _c, ...rest }: AnyProps) =>
    createElement('input', { type: 'text', ...keepDomProps(rest) })
  return { part, inputPart, buttonPart }
})

vi.mock('@hanzo/ui', () => ({
  Box: part,
  Button: buttonPart,
  Input: inputPart,
  Text: part,
  XStack: part,
  YStack: part,
}))

import {
  DEFAULT_HANZOD_URL,
  cancelNodePull,
  fetchNodeHealth,
  fetchNodeModels,
  fetchNodePulls,
  fetchNodeRuntimes,
  fetchNodeStatus,
  formatBytes,
  formatNodeBrandBadge,
  getHanzodUrl,
  groupChainsByBrand,
  loadNodeModel,
  parseNodeHealth,
  rollbackNodeModel,
  setHanzodUrl,
  startNodePull,
  streamNodeChat,
  unloadNodeModel,
  type NodeModel,
} from './localNode'
import { LocalNodePanel } from './LocalNodePanel'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function sseResponse(events: string[]): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const ev of events) {
        controller.enqueue(encoder.encode(ev))
      }
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

async function flushUi() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 15))
  })
}

describe('localNode universal hanzod client', () => {
  beforeEach(() => {
    localStorage.clear()
    delete process.env.HANZOD_URL
  })

  afterEach(() => {
    localStorage.clear()
    delete process.env.HANZOD_URL
    vi.restoreAllMocks()
  })

  test('resolves hanzod URL from override, localStorage, env, or default :3690', () => {
    expect(getHanzodUrl()).toBe(DEFAULT_HANZOD_URL)
    process.env.HANZOD_URL = 'http://127.0.0.1:4690/'
    expect(getHanzodUrl()).toBe('http://127.0.0.1:4690')

    setHanzodUrl('http://127.0.0.1:5690/')
    expect(getHanzodUrl()).toBe('http://127.0.0.1:5690')

    expect(getHanzodUrl('http://127.0.0.1:6690/')).toBe('http://127.0.0.1:6690')

    setHanzodUrl(null)
    expect(getHanzodUrl()).toBe('http://127.0.0.1:4690')
  })

  test('fetchNodeStatus returns normalized status and falls back gracefully offline', async () => {
    const onlineFetch = vi.fn(async () =>
      jsonResponse({
        status: 'running',
        engine_running: true,
        active_runtime: 'hanzo-engine',
        default_runtime: 'hanzo-engine',
        active_model: 'zen-eco-3b-agent',
        active_models: [{ id: 'zen-eco-3b-agent', runtime: 'hanzo-engine', format: 'gguf', model_type: 'llm', size_bytes: 1_900_000_000, loaded: true, status: 'loaded' }],
        models_available: 3,
        uptime_seconds: 120.5,
        memory_bytes: 137_438_953_472,
        runtimes: [
          { id: 'hanzo-engine', name: 'Hanzo Engine', default: true, installed: true, running: true, url: 'http://127.0.0.1:3690/v1/engine', openai_url: 'http://127.0.0.1:3690/v1', models: ['zen-eco-3b-agent'], models_count: 3 },
          { id: 'omlx', name: 'oMLX', default: false, installed: true, running: true, url: 'http://127.0.0.1:8000', openai_url: 'http://127.0.0.1:8000/v1', models: ['qwen3-8b-4bit'], models_count: 1 },
        ],
      }),
    ) as unknown as typeof fetch

    const st = await fetchNodeStatus({ fetchImpl: onlineFetch })
    expect(st.online).toBe(true)
    expect(st.status).toBe('running')
    expect(st.active_model).toBe('zen-eco-3b-agent')
    expect(st.runtimes).toHaveLength(2)

    const offlineFetch = vi.fn(async () => {
      throw new Error('ECONNREFUSED')
    }) as unknown as typeof fetch

    const off = await fetchNodeStatus({ fetchImpl: offlineFetch, timeoutMs: 200 })
    expect(off.online).toBe(false)
    expect(off.status).toBe('offline')
    expect(off.runtimes).toEqual([])
    expect(off.error).toContain('ECONNREFUSED')
  })

  test('fetchNodeRuntimes and fetchNodeModels normalize stores and fallback routes', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.endsWith('/v1/engine/runtimes')) {
        return jsonResponse({
          default_runtime: 'omlx',
          runtimes: [
            { id: 'hanzo-engine', name: 'Hanzo Engine', running: true, url: 'http://127.0.0.1:3690/v1/engine', models: [], models_count: 2 },
            { id: 'ollama', name: 'Ollama', running: true, url: 'http://127.0.0.1:11434', models: ['llama3.2'], models_count: 1 },
          ],
        })
      }
      if (url.endsWith('/v1/engine/models')) {
        return jsonResponse({
          object: 'list',
          data: [
            { id: 'zen-eco-3b-agent', format: 'gguf', quantization: 'Q4_K_M', size_bytes: 1_929_902_464, source: 'catalog', runtime: 'hanzo-engine', loaded: true },
            { id: 'mlx-community/Qwen3-8B-4bit', format: 'mlx', size_bytes: 4_800_000_000, source: 'huggingface', runtime: 'omlx', loaded: false },
            { id: 'llama3.2', format: 'gguf', size_bytes: 2_100_000_000, source: 'runtime:ollama', runtime: 'ollama', loaded: true },
          ],
        })
      }
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const rts = await fetchNodeRuntimes({ fetchImpl: mockFetch })
    expect(rts.online).toBe(true)
    expect(rts.default_runtime).toBe('omlx')
    expect(rts.runtimes.map((r) => r.id)).toEqual(['hanzo-engine', 'ollama'])

    const md = await fetchNodeModels({ fetchImpl: mockFetch })
    expect(md.online).toBe(true)
    expect(md.models).toHaveLength(3)
    expect(md.models[0].store).toBe('hanzo')
    expect(md.models[1].store).toBe('huggingface')
    expect(md.models[2].store).toBe('ollama')
  })

  test('fetchNodePulls, startNodePull, cancelNodePull support /v1/engine/pulls and catalog fallback', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = []
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined })
      if (url.endsWith('/v1/engine/pulls') && (init?.method ?? 'GET') === 'GET') {
        return jsonResponse({
          pulls: [{ repo: 'mlx-community/Qwen3-8B-4bit', state: 'pulling', done: 2_400_000_000, total: 4_800_000_000 }],
        })
      }
      if (url.endsWith('/v1/engine/pulls') && init?.method === 'POST') {
        return jsonResponse({ repo: 'zenlm/zen-eco-4b-agent-gguf', file: 'model.gguf', state: 'pulling', done: 0, total: 2_000_000_000 })
      }
      if (url.includes('/v1/engine/pulls/') && init?.method === 'DELETE') {
        return jsonResponse({ ok: true, cancelled: true })
      }
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const pulls = await fetchNodePulls({ fetchImpl: mockFetch })
    expect(pulls.online).toBe(true)
    expect(pulls.pulls[0].percent).toBe(50)

    const started = await startNodePull('zenlm/zen-eco-4b-agent-gguf', 'model.gguf', { fetchImpl: mockFetch })
    expect(started.ok).toBe(true)
    expect(started.data?.repo).toBe('zenlm/zen-eco-4b-agent-gguf')
    expect(started.data?.file).toBe('model.gguf')

    const cancelled = await cancelNodePull('mlx-community/Qwen3-8B-4bit', { fetchImpl: mockFetch })
    expect(cancelled.ok).toBe(true)
    expect(calls.some((c) => c.method === 'DELETE' && c.url.includes('mlx-community%2FQwen3-8B-4bit'))).toBe(true)

    // Catalog fallback when /v1/engine/pulls returns 404
    const legacyFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/engine/pulls')) return jsonResponse({ error: 'not found' }, 404)
      if (url.endsWith('/v1/engine/catalog') && (init?.method ?? 'GET') === 'GET') {
        return jsonResponse({
          models: [
            { id: 'zen-eco-3b-agent', bytes: 1_000, pull: { state: 'pulling', done: 250, total: 1_000, error: null } },
          ],
        })
      }
      if (url.endsWith('/v1/engine/catalog/pull') && init?.method === 'POST') {
        return jsonResponse({ id: 'zen-eco-3b-agent', state: 'pulling' })
      }
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const legacyPulls = await fetchNodePulls({ fetchImpl: legacyFetch })
    expect(legacyPulls.pulls).toHaveLength(1)
    expect(legacyPulls.pulls[0].percent).toBe(25)

    const legacyStart = await startNodePull('zen-eco-3b-agent', undefined, { fetchImpl: legacyFetch })
    expect(legacyStart.ok).toBe(true)
  })

  test('loadNodeModel and unloadNodeModel send expected payloads', async () => {
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {}
      if (url.endsWith('/v1/engine/load')) {
        return jsonResponse({ status: 'loaded', model: body.model, runtime: 'hanzo-engine', port: 36900 })
      }
      if (url.endsWith('/v1/engine/unload')) {
        return jsonResponse({ status: 'unloaded', unloaded: true })
      }
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const loaded = await loadNodeModel('zen-eco-3b-agent', { fetchImpl: mockFetch })
    expect(loaded.ok).toBe(true)
    expect(loaded.data?.model).toBe('zen-eco-3b-agent')
    expect(loaded.data?.port).toBe(36900)

    const unloaded = await unloadNodeModel('zen-eco-3b-agent', { fetchImpl: mockFetch })
    expect(unloaded.ok).toBe(true)
  })

  test('rollbackNodeModel posts atomic rollback request to /v1/engine/rollback', async () => {
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/engine/rollback') && init?.method === 'POST') {
        return jsonResponse({ active: 'zen7', previous: 'zen7-mini' })
      }
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const rolled = await rollbackNodeModel('zen7', { fetchImpl: mockFetch })
    expect(rolled.ok).toBe(true)
    expect(rolled.data).toEqual({ active: 'zen7', previous: 'zen7-mini' })
  })

  test('streamNodeChat streams SSE deltas, usage, done, and handles offline cleanly', async () => {
    const streamFetch = vi.fn(async () =>
      sseResponse([
        'data: {"model":"zen-eco-3b-agent","choices":[{"delta":{"content":"Hello "}}]}\n\n',
        'data: {"model":"zen-eco-3b-agent","choices":[{"delta":{"content":"world"},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}\n\n',
        'data: [DONE]\n\n',
      ]),
    ) as unknown as typeof fetch

    const chunks = []
    for await (const chunk of streamNodeChat(
      { model: 'zen-eco-3b-agent', messages: [{ role: 'user', content: 'hi' }] },
      { fetchImpl: streamFetch },
    )) {
      chunks.push(chunk)
    }

    expect(chunks.filter((c) => c.type === 'delta').map((c) => (c.type === 'delta' ? c.content : '')).join('')).toBe(
      'Hello world',
    )
    expect(chunks.some((c) => c.type === 'usage' && c.total_tokens === 7)).toBe(true)
    expect(chunks[chunks.length - 1]).toEqual({ type: 'done', finish_reason: 'stop' })

    const offlineFetch = vi.fn(async () => {
      throw new Error('socket hang up')
    }) as unknown as typeof fetch
    const errChunks = []
    for await (const chunk of streamNodeChat(
      { model: 'zen-eco-3b-agent', messages: [{ role: 'user', content: 'hi' }] },
      { fetchImpl: offlineFetch },
    )) {
      errChunks.push(chunk)
    }
    expect(errChunks).toEqual([{ type: 'error', error: 'socket hang up', offline: true }])
  })

  test('formatBytes renders GB, MB, KB cleanly', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(4_800_000_000)).toBe('4.8 GB')
    expect(formatBytes(120_000_000)).toBe('120 MB')
  })

  test('parseNodeHealth and fetchNodeHealth parse exact dgx (hanzod), isis (zood), and van (luxd) /health payloads', async () => {
    const makeLiveHealth = (brand: 'hanzo' | 'lux' | 'zoo', service: 'hanzod' | 'luxd' | 'zood') => ({
      ok: true,
      brand,
      service,
      version: '0.6.5',
      chain: {
        mode: 'embedded-multi',
        status: 'running',
        running: true,
        brand,
        node_id: '4e11d7cdbaa623cb463cdd764d689d96c210935d',
        rpc: '0.0.0.0:19630',
        mesh: '0.0.0.0:19640',
        chain_count: 9,
        peers_connected: 36,
        peers_expected: 36,
        chains: [
          { key: 'hanzo/devnet', brand: 'hanzo', network: 'devnet', network_id: 3, chain_id: 36964, peers_connected: 4, committee_len: 5, height: 0 },
          { key: 'hanzo/mainnet', brand: 'hanzo', network: 'mainnet', network_id: 1, chain_id: 36963, peers_connected: 4, committee_len: 5, height: 0 },
          { key: 'hanzo/testnet', brand: 'hanzo', network: 'testnet', network_id: 2, chain_id: 36962, peers_connected: 4, committee_len: 5, height: 0 },
          { key: 'lux/devnet', brand: 'lux', network: 'devnet', network_id: 3, chain_id: 96367, peers_connected: 4, committee_len: 5, height: 0 },
          { key: 'lux/mainnet', brand: 'lux', network: 'mainnet', network_id: 1, chain_id: 96369, peers_connected: 4, committee_len: 5, height: 0 },
          { key: 'lux/testnet', brand: 'lux', network: 'testnet', network_id: 2, chain_id: 96368, peers_connected: 4, committee_len: 5, height: 0 },
          { key: 'zoo/devnet', brand: 'zoo', network: 'devnet', network_id: 3, chain_id: 200202, peers_connected: 4, committee_len: 5, height: 0 },
          { key: 'zoo/mainnet', brand: 'zoo', network: 'mainnet', network_id: 1, chain_id: 200200, peers_connected: 4, committee_len: 5, height: 0 },
          { key: 'zoo/testnet', brand: 'zoo', network: 'testnet', network_id: 2, chain_id: 200201, peers_connected: 4, committee_len: 5, height: 0 },
        ],
      },
    })

    for (const [brand, service, label, badge] of [
      ['hanzo', 'hanzod', 'Hanzo', 'hanzod · Hanzo'],
      ['lux', 'luxd', 'Lux', 'luxd · Lux'],
      ['zoo', 'zood', 'Zoo', 'zood · Zoo'],
    ] as const) {
      const mockFetch = vi.fn(async (url: string) => {
        if (url.endsWith('/health')) return jsonResponse(makeLiveHealth(brand, service))
        return jsonResponse({}, 404)
      }) as unknown as typeof fetch

      const health = await fetchNodeHealth({ fetchImpl: mockFetch })
      expect(health.online).toBe(true)
      expect(health.brand).toBe(brand)
      expect(health.service).toBe(service)
      expect(health.brand_label).toBe(label)
      expect(health.version).toBe('0.6.5')
      expect(formatNodeBrandBadge(health.brand, health.service)).toBe(badge)
      expect(health.chain?.chain_count).toBe(9)
      expect(health.chain?.peers_connected).toBe(36)
      expect(health.chain?.peers_expected).toBe(36)

      const groups = groupChainsByBrand(health.chain?.chains ?? [])
      expect(groups.map((g) => g.brand)).toEqual(['hanzo', 'lux', 'zoo'])
      expect(groups[0].chains.map((c) => c.chain_id)).toEqual([36963, 36962, 36964])
      expect(groups[1].chains.map((c) => c.chain_id)).toEqual([96369, 96368, 96367])
      expect(groups[2].chains.map((c) => c.chain_id)).toEqual([200200, 200201, 200202])
    }

    // Rejects non-ok or non-tri-brand health payloads.
    expect(parseNodeHealth({ ok: false, brand: 'zoo', service: 'zood' })).toBeNull()
    expect(parseNodeHealth({ ok: true, service: 'nginx' })).toBeNull()
    expect(parseNodeHealth({ status: 'ok' })).toBeNull()
  })
})

describe('LocalNodePanel shared monochrome UI', () => {
  let host: HTMLDivElement

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
  })

  afterEach(() => {
    host.remove()
    vi.restoreAllMocks()
  })

  test('renders runtimes, concurrent pulls with cancel, models with load & use-in-chat, and quick pull', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = []
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? init.body : undefined
      calls.push({ url, method, body })

      if (url.endsWith('/v1/engine/status')) {
        return jsonResponse({
          status: 'running',
          engine_running: true,
          active_runtime: 'hanzo-engine',
          default_runtime: 'hanzo-engine',
          active_model: 'zen-eco-3b-agent',
          memory_bytes: 68_719_476_736,
          runtimes: [
            { id: 'hanzo-engine', name: 'Hanzo Engine', default: true, installed: true, running: true, url: 'http://127.0.0.1:3690/v1/engine', models: ['zen-eco-3b-agent'], models_count: 2 },
            { id: 'omlx', name: 'oMLX', default: false, installed: true, running: true, url: 'http://127.0.0.1:8000', models: ['mlx-community/Qwen3-8B-4bit'], models_count: 1 },
            { id: 'lmstudio', name: 'LM Studio', default: false, installed: false, running: false, url: 'http://127.0.0.1:1234', models: [], models_count: 0 },
            { id: 'ollama', name: 'Ollama', default: false, installed: true, running: true, url: 'http://127.0.0.1:11434', models: ['llama3.2'], models_count: 1 },
            { id: 'llamacpp', name: 'llama.cpp', default: false, installed: false, running: false, url: 'http://127.0.0.1:8080', models: [], models_count: 0 },
          ],
        })
      }
      if (url.endsWith('/v1/engine/runtimes')) {
        return jsonResponse({
          default_runtime: 'hanzo-engine',
          runtimes: [
            { id: 'hanzo-engine', name: 'Hanzo Engine', default: true, installed: true, running: true, url: 'http://127.0.0.1:3690/v1/engine', models: ['zen-eco-3b-agent'], models_count: 2 },
            { id: 'omlx', name: 'oMLX', default: false, installed: true, running: true, url: 'http://127.0.0.1:8000', models: ['mlx-community/Qwen3-8B-4bit'], models_count: 1 },
            { id: 'ollama', name: 'Ollama', default: false, installed: true, running: true, url: 'http://127.0.0.1:11434', models: ['llama3.2'], models_count: 1 },
          ],
        })
      }
      if (url.endsWith('/v1/engine/models')) {
        return jsonResponse({
          object: 'list',
          data: [
            { id: 'zen-eco-3b-agent', format: 'gguf', quantization: 'Q4_K_M', size_bytes: 1_929_902_464, source: 'catalog', runtime: 'hanzo-engine', loaded: true },
            { id: 'mlx-community/Qwen3-8B-4bit', format: 'mlx', size_bytes: 4_800_000_000, source: 'huggingface', runtime: 'omlx', loaded: false },
          ],
        })
      }
      if (url.endsWith('/v1/engine/pulls') && method === 'GET') {
        return jsonResponse({
          pulls: [
            { repo: 'mlx-community/Qwen3-32B-4bit', state: 'pulling', done: 9_000_000_000, total: 18_000_000_000 },
          ],
        })
      }
      if (url.endsWith('/v1/engine/pulls') && method === 'POST') {
        const parsed = body ? JSON.parse(body) : {}
        return jsonResponse({ repo: parsed.repo, state: 'pulling', done: 0, total: 4_000_000_000 })
      }
      if (url.includes('/v1/engine/pulls/') && method === 'DELETE') {
        return jsonResponse({ ok: true })
      }
      if (url.endsWith('/v1/engine/load') && method === 'POST') {
        return jsonResponse({ status: 'loaded', model: 'mlx-community/Qwen3-8B-4bit', runtime: 'omlx' })
      }
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const onUseInChat = vi.fn<(model: NodeModel) => void>()
    const onModelLoaded = vi.fn<(modelId: string) => void>()

    const root = createRoot(host)
    act(() => {
      root.render(
        createElement(LocalNodePanel, {
          baseUrl: 'http://127.0.0.1:3690',
          pollIntervalMs: 0,
          fetchImpl: mockFetch,
          onUseInChat,
          onModelLoaded,
        }),
      )
    })
    await flushUi()

    // Status & canonical 5 runtimes
    expect(host.textContent).toContain('Hanzo Node')
    expect(host.textContent).toContain('Running')
    expect(host.querySelector('[data-slot="local-node-panel-runtime-hanzo-engine"]')?.getAttribute('data-running')).toBe('true')
    expect(host.querySelector('[data-slot="local-node-panel-runtime-omlx"]')?.getAttribute('data-running')).toBe('true')
    expect(host.querySelector('[data-slot="local-node-panel-runtime-lmstudio"]')?.getAttribute('data-running')).toBe('false')
    expect(host.querySelector('[data-slot="local-node-panel-runtime-ollama"]')?.getAttribute('data-running')).toBe('true')
    expect(host.querySelector('[data-slot="local-node-panel-runtime-llamacpp"]')?.getAttribute('data-running')).toBe('false')

    // Live concurrent download queue with progressbar & cancel
    const bar = host.querySelector('[role="progressbar"]')
    expect(bar?.getAttribute('aria-valuenow')).toBe('50')
    expect(host.textContent).toContain('mlx-community/Qwen3-32B-4bit')

    const cancelBtn = host.querySelector('[data-slot="local-node-panel-pull-cancel"]') as HTMLButtonElement
    act(() => {
      cancelBtn.click()
    })
    await flushUi()
    expect(calls.some((c) => c.method === 'DELETE' && c.url.includes('Qwen3-32B-4bit'))).toBe(true)

    // Load model + Use in Chat
    const loadButtons = host.querySelectorAll('[data-slot="local-node-panel-model-load"]')
    expect(loadButtons).toHaveLength(2)
    act(() => {
      ;(loadButtons[1] as HTMLButtonElement).click()
    })
    await flushUi()
    expect(calls.some((c) => c.url.endsWith('/v1/engine/load') && c.body?.includes('Qwen3-8B-4bit'))).toBe(true)
    expect(onModelLoaded).toHaveBeenCalledWith('mlx-community/Qwen3-8B-4bit')

    const chatButtons = host.querySelectorAll('[data-slot="local-node-panel-model-chat"]')
    act(() => {
      ;(chatButtons[0] as HTMLButtonElement).click()
    })
    expect(onUseInChat).toHaveBeenCalledTimes(1)
    expect(onUseInChat.mock.calls[0][0].id).toBe('zen-eco-3b-agent')

    // Quick pull owner/repo
    const input = host.querySelector('[data-slot="local-node-panel-pull-input"]') as HTMLInputElement
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    act(() => {
      nativeSetter?.call(input, 'mlx-community/Qwen3-4B-4bit')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const pullBtn = host.querySelector('[data-slot="local-node-panel-pull-submit"]') as HTMLButtonElement
    act(() => {
      pullBtn.click()
    })
    await flushUi()
    expect(
      calls.some(
        (c) => c.method === 'POST' && c.url.endsWith('/v1/engine/pulls') && c.body?.includes('mlx-community/Qwen3-4B-4bit'),
      ),
    ).toBe(true)

    act(() => root.unmount())
  })

  test('renders graceful offline state when hanzod is unreachable', async () => {
    const offlineFetch = vi.fn(async () => {
      throw new Error('Failed to fetch')
    }) as unknown as typeof fetch

    const root = createRoot(host)
    act(() => {
      root.render(
        createElement(LocalNodePanel, {
          baseUrl: 'http://127.0.0.1:3690',
          pollIntervalMs: 0,
          fetchImpl: offlineFetch,
        }),
      )
    })
    await flushUi()

    expect(host.querySelector('[data-slot="local-node-panel"]')?.getAttribute('data-online')).toBe('false')
    expect(host.querySelector('[data-slot="local-node-panel-offline"]')).not.toBeNull()
    expect(host.textContent).toContain('Local node offline')
    expect(host.textContent).toContain('http://127.0.0.1:3690')

    act(() => root.unmount())
  })

  test('renders unified Zen 7 4-variant catalog with Private Alpha Cyber gate, quant badges, and rollback', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = []
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? init.body : undefined
      calls.push({ url, method, body })

      if (url.endsWith('/v1/engine/status')) {
        return jsonResponse({
          status: 'running',
          engine_running: true,
          active_runtime: 'hanzo-engine',
          default_runtime: 'hanzo-engine',
          active_model: 'zen7',
          memory_bytes: 68_719_476_736,
          runtimes: [],
        })
      }
      if (url.endsWith('/v1/engine/runtimes')) return jsonResponse({ default_runtime: 'hanzo-engine', runtimes: [] })
      if (url.endsWith('/v1/engine/models')) {
        return jsonResponse({
          data: [
            { id: 'zen7', repo: 'zenlm/zen7', format: 'afq', quantization: 'AFQ8', size_bytes: 38_000_000_000, source: 'catalog', runtime: 'hanzo-engine', loaded: true },
          ],
        })
      }
      if (url.endsWith('/v1/engine/pulls') && method === 'GET') return jsonResponse({ pulls: [] })
      if (url.endsWith('/v1/engine/pulls') && method === 'POST') return jsonResponse({ repo: 'zenlm/zen7-coder', state: 'pulling', done: 0, total: 14_000_000_000 })
      if (url.endsWith('/v1/engine/rollback') && method === 'POST') return jsonResponse({ active: 'zen7', previous: 'zen7-mini' })
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const root = createRoot(host)
    act(() => {
      root.render(
        createElement(LocalNodePanel, {
          baseUrl: 'http://127.0.0.1:3690',
          pollIntervalMs: 0,
          fetchImpl: mockFetch,
          accelerator: 'metal',
          authorizedCyber: false,
        }),
      )
    })
    await flushUi()

    const items = host.querySelectorAll('[data-slot="local-node-panel-zen7-item"]')
    expect(items).toHaveLength(4)
    expect(host.textContent).toContain('Zen 7')
    expect(host.textContent).toContain('Zen 7 Mini')
    expect(host.textContent).toContain('Zen 7 Coder')
    expect(host.textContent).toContain('Zen 7 Cyber')
    expect(host.textContent).toContain('Private Alpha · Kai/Nio')
    expect(host.textContent).toContain('Neural Memory · ZMDB v2')
    expect(host.textContent).toContain('Adaptive MTP-2 · DFlash2 opt-in')
    expect(host.textContent).toContain('SHA-256 Rollback')
    expect(host.textContent).toContain('Streaming Reasoning')
    expect(host.textContent).toContain('Tool Calling')

    const cyberItem = host.querySelector('[data-variant-id="zen7-cyber"]')
    expect(cyberItem?.getAttribute('data-authorized-only')).toBe('true')
    expect(cyberItem?.getAttribute('data-locked')).toBe('true')
    const cyberPull = cyberItem?.querySelector('[data-slot="local-node-panel-zen7-pull"]') as HTMLButtonElement
    expect(cyberPull.disabled).toBe(true)

    const rollbackBtn = host.querySelector('[data-slot="local-node-panel-zen7-rollback"]') as HTMLButtonElement
    expect(rollbackBtn).not.toBeNull()
    act(() => {
      rollbackBtn.click()
    })
    await flushUi()
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/v1/engine/rollback'))).toBe(true)

    act(() => root.unmount())
  })

  test('subscribes to hanzod /v1/events SSE instead of polling when EventSource is available', async () => {
    const openedUrls: string[] = []
    let snapshotHandler: ((ev: MessageEvent) => void) | null = null
    let closed = false

    class MockEventSource {
      onopen: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(url: string) {
        openedUrls.push(url)
        queueMicrotask(() => this.onopen?.())
      }
      addEventListener(type: string, fn: (ev: MessageEvent) => void) {
        if (type === 'snapshot') snapshotHandler = fn
      }
      removeEventListener() {}
      close() {
        closed = true
      }
    }

    const prevES = (globalThis as unknown as { EventSource?: unknown }).EventSource
    ;(globalThis as unknown as { EventSource: unknown }).EventSource = MockEventSource

    try {
      let statusFetches = 0
      const mockFetch = vi.fn(async (url: string) => {
        if (url.endsWith('/v1/engine/status')) {
          statusFetches += 1
          return jsonResponse({
            status: 'running',
            engine_running: true,
            active_runtime: 'hanzo-engine',
            default_runtime: 'hanzo-engine',
            active_model: 'zen-7',
            runtimes: [],
          })
        }
        if (url.endsWith('/v1/engine/runtimes')) return jsonResponse({ default_runtime: 'hanzo-engine', runtimes: [] })
        if (url.endsWith('/v1/engine/models')) return jsonResponse({ data: [] })
        if (url.endsWith('/v1/engine/pulls')) return jsonResponse({ pulls: [] })
        return jsonResponse({}, 404)
      }) as unknown as typeof fetch

      const root = createRoot(host)
      act(() => {
        root.render(
          createElement(LocalNodePanel, {
            baseUrl: 'http://127.0.0.1:3690',
            fetchImpl: mockFetch,
          }),
        )
      })
      await flushUi()

      expect(openedUrls).toEqual(['http://127.0.0.1:3690/v1/events'])
      expect(statusFetches).toBe(1)

      // Push an SSE snapshot with seq=2 — triggers exactly one refresh.
      act(() => {
        snapshotHandler?.({ data: JSON.stringify({ seq: 2, node: 'evo', loaded: [], disk_models: [], services: [], peers: [] }) } as MessageEvent)
      })
      await flushUi()
      expect(statusFetches).toBe(2)

      // Duplicate seq=2 snapshot must be ignored (no redundant refresh).
      act(() => {
        snapshotHandler?.({ data: JSON.stringify({ seq: 2, node: 'evo', loaded: [], disk_models: [], services: [], peers: [] }) } as MessageEvent)
      })
      await flushUi()
      expect(statusFetches).toBe(2)

      act(() => root.unmount())
      expect(closed).toBe(true)
    } finally {
      ;(globalThis as unknown as { EventSource?: unknown }).EventSource = prevES
    }
  })

  test('renders zood / luxd primary brand badge, co-validated networks, and unified local AI models', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.endsWith('/health')) {
        return jsonResponse({
          ok: true,
          brand: 'zoo',
          service: 'zood',
          version: '0.6.5',
          chain: {
            mode: 'embedded-multi',
            status: 'running',
            running: true,
            brand: 'zoo',
            chain_count: 9,
            peers_connected: 36,
            peers_expected: 36,
            chains: [
              { key: 'hanzo/mainnet', brand: 'hanzo', network: 'mainnet', chain_id: 36963 },
              { key: 'hanzo/testnet', brand: 'hanzo', network: 'testnet', chain_id: 36962 },
              { key: 'hanzo/devnet', brand: 'hanzo', network: 'devnet', chain_id: 36964 },
              { key: 'lux/mainnet', brand: 'lux', network: 'mainnet', chain_id: 96369 },
              { key: 'lux/testnet', brand: 'lux', network: 'testnet', chain_id: 96368 },
              { key: 'lux/devnet', brand: 'lux', network: 'devnet', chain_id: 96367 },
              { key: 'zoo/mainnet', brand: 'zoo', network: 'mainnet', chain_id: 200200 },
              { key: 'zoo/testnet', brand: 'zoo', network: 'testnet', chain_id: 200201 },
              { key: 'zoo/devnet', brand: 'zoo', network: 'devnet', chain_id: 200202 },
            ],
          },
        })
      }
      if (url.endsWith('/v1/engine/status')) {
        return jsonResponse({
          status: 'running',
          engine_running: true,
          active_runtime: 'hanzo-engine',
          default_runtime: 'hanzo-engine',
          active_model: 'zen7',
          memory_bytes: 130_660_753_408,
          runtimes: [
            { id: 'hanzo-engine', name: 'Hanzo Engine', default: true, installed: true, running: true, url: 'http://127.0.0.1:3690/v1/engine', models: ['zen7'], models_count: 1 },
          ],
        })
      }
      if (url.endsWith('/v1/engine/runtimes')) {
        return jsonResponse({
          default_runtime: 'hanzo-engine',
          runtimes: [
            { id: 'hanzo-engine', name: 'Hanzo Engine', default: true, installed: true, running: true, url: 'http://127.0.0.1:3690/v1/engine', models: ['zen7'], models_count: 1 },
          ],
        })
      }
      if (url.endsWith('/v1/engine/models')) {
        return jsonResponse({
          data: [
            { id: 'zen7', format: 'safetensors', model_type: 'vlm', size_bytes: 46_902_467_019, source: 'catalog', runtime: 'hanzo-engine', loaded: true },
          ],
        })
      }
      if (url.endsWith('/v1/engine/pulls')) return jsonResponse({ pulls: [] })
      return jsonResponse({}, 404)
    }) as unknown as typeof fetch

    const root = createRoot(host)
    act(() => {
      root.render(
        createElement(LocalNodePanel, {
          baseUrl: 'http://127.0.0.1:3690',
          pollIntervalMs: 0,
          fetchImpl: mockFetch,
        }),
      )
    })
    await flushUi()

    expect(host.textContent).toContain('Zoo Node')
    const brandPill = host.querySelector('[data-slot="local-node-panel-brand"]')
    expect(brandPill?.getAttribute('data-brand')).toBe('zoo')
    expect(brandPill?.getAttribute('data-service')).toBe('zood')
    expect(brandPill?.textContent).toContain('zood · Zoo · v0.6.5')
    expect(host.textContent).toContain('Co-Validated Networks (9)')
    expect(host.textContent).toContain('36/36 peers')
    expect(host.querySelector('[data-slot="local-node-panel-chain-group-hanzo"]')?.textContent).toContain('36963')
    expect(host.querySelector('[data-slot="local-node-panel-chain-group-lux"]')?.textContent).toContain('96369')
    expect(host.querySelector('[data-slot="local-node-panel-chain-group-zoo"]')?.textContent).toContain('200200')
    expect(host.querySelector('[data-slot="local-node-panel-runtime-hanzo-engine"]')?.getAttribute('data-running')).toBe('true')
    expect(host.textContent).toContain('zen7')

    act(() => root.unmount())
  })
})
