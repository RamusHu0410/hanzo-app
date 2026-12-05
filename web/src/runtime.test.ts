import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CLOUD_API_URL,
  DEFAULT_IAM_URL,
  DEFAULT_LOCAL_MODEL,
  fetchCapabilities,
  normalizeIamOrigin,
  resolveOssEndpoints,
  sendChatCompletion,
} from './runtime.ts'
import {
  buildCapabilitiesResponse,
  buildHealthResponse,
  isApiNamespace,
  matchRegisteredOperation,
  resolveExecutionPlan,
  type ExecutionTarget,
} from '../scripts/router.ts'

describe('HIP-0119 / HIP-0510 converged web runtime', () => {
  it('enforces unified https://hanzo.ai issuer and never hanzo.id', () => {
    expect(normalizeIamOrigin()).toBe('https://hanzo.ai')
    expect(normalizeIamOrigin('https://hanzo.id')).toBe('https://hanzo.ai')
    expect(normalizeIamOrigin('https://hanzo.ai/')).toBe('https://hanzo.ai')
  })

  it('defaults to private placement on localhost/.zt/.local and cloud on remote origins without leaking internal URLs', () => {
    const local = resolveOssEndpoints({
      locationOrigin: 'http://127.0.0.1:3000',
      locationHostname: '127.0.0.1',
    })
    expect(local.placement).toBe('private')
    expect(local.apiOrigin).toBe('http://127.0.0.1:3000')
    expect(local.iamOrigin).toBe(DEFAULT_IAM_URL)
    expect('hanzodOrigin' in local).toBe(false)
    expect('engineOrigin' in local).toBe(false)

    const zt = resolveOssEndpoints({
      locationOrigin: 'http://hanzo.mainnet.zt:3000',
      locationHostname: 'hanzo.mainnet.zt',
    })
    expect(zt.placement).toBe('private')
    expect(zt.apiOrigin).toBe('http://hanzo.mainnet.zt:3000')

    const remote = resolveOssEndpoints({
      locationOrigin: 'https://oss.example.com',
      locationHostname: 'oss.example.com',
    })
    expect(remote.placement).toBe('cloud')
    expect(remote.apiOrigin).toBe(DEFAULT_CLOUD_API_URL)
  })

  it('discovers capabilities via canonical /v1/capabilities with zero internal URLs or ports', async () => {
    const seen: string[] = []
    const snap = await fetchCapabilities({
      apiOrigin: 'http://127.0.0.1:3000',
      placement: 'private',
      fetchImpl: async (input) => {
        seen.push(String(input))
        return new Response(
          JSON.stringify(
            buildCapabilitiesResponse({
              placement: 'private',
              hanzodOnline: true,
              engineOnline: false,
              cloudReachable: false,
            }),
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      },
    })
    expect(seen).toEqual(['http://127.0.0.1:3000/v1/capabilities'])
    expect(snap.api_version).toBe('1')
    expect(snap.placement).toBe('private')
    expect(snap.capabilities.chat).toEqual({ available: true, streaming: true })
    expect(snap.capabilities.billing).toEqual({ available: false, reason: 'offline' })
    const serialized = JSON.stringify(snap)
    expect(serialized).not.toContain('3690')
    expect(serialized).not.toContain('1234')
    expect(serialized).not.toContain('127.0.0.1')
  })

  it('submits one single request to /v1/chat/completions with zen7 default and never constructs backend-specific URLs', async () => {
    const seen: string[] = []
    let capturedBody: Record<string, unknown> = {}
    let capturedPlacement = ''
    const reply = await sendChatCompletion({
      messages: [{ role: 'user', content: 'hello' }],
      placement: 'private',
      apiOrigin: 'http://127.0.0.1:3000',
      signal: new AbortController().signal,
      fetchImpl: async (input, init) => {
        seen.push(String(input))
        capturedBody = JSON.parse(String(init?.body ?? '{}'))
        capturedPlacement = (init?.headers as Record<string, string>)?.['X-Hanzo-Placement'] ?? ''
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'Hello from unified /v1' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      },
    })
    expect(seen).toEqual(['http://127.0.0.1:3000/v1/chat/completions'])
    expect(capturedBody.model).toBe(DEFAULT_LOCAL_MODEL)
    expect(capturedPlacement).toBe('private')
    expect(reply).toBe('Hello from unified /v1')
  })

  it('supports SSE streaming on /v1/chat/completions identically across local and remote execution', async () => {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n'))
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Zen 7"}}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const deltas: string[] = []
    const reply = await sendChatCompletion({
      messages: [{ role: 'user', content: 'stream' }],
      placement: 'private',
      stream: true,
      onDelta: (d) => deltas.push(d),
      apiOrigin: 'http://127.0.0.1:3000',
      signal: new AbortController().signal,
      fetchImpl: async () =>
        new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        }),
    })
    expect(deltas).toEqual(['Hello ', 'Zen 7'])
    expect(reply).toBe('Hello Zen 7')
  })
})

describe('P0 runtime router placement & operation registry invariants', () => {
  const localTargets: ExecutionTarget[] = [
    { kind: 'local', name: 'engine', origin: new URL('http://127.0.0.1:1234') },
    { kind: 'local', name: 'hanzod', origin: new URL('http://127.0.0.1:3690') },
  ]
  const cloudTarget: ExecutionTarget = {
    kind: 'cloud',
    name: 'cloud',
    origin: new URL('https://api.hanzo.ai'),
  }

  it('never falls back to cloud under private or sovereign placement', () => {
    const chatOp = matchRegisteredOperation('POST', '/v1/chat/completions')!
    expect(chatOp).toBeTruthy()

    const priv = resolveExecutionPlan({
      serverPlacement: 'private',
      operation: chatOp,
      localTargets,
      cloudTarget,
    })
    expect(priv.allowed).toBe(true)
    expect(priv.targets.every((t) => t.kind === 'local')).toBe(true)

    const sov = resolveExecutionPlan({
      serverPlacement: 'sovereign',
      requestedPlacement: 'cloud',
      operation: chatOp,
      localTargets,
      cloudTarget,
    })
    expect(sov.allowed).toBe(false)
    expect(sov.denyStatus).toBe(403)
    expect(sov.denyCode).toBe('placement_denied')
  })

  it('rejects unregistered /v1/* and legacy /__local/* or /__cloud/* paths instead of arbitrary proxying', () => {
    expect(matchRegisteredOperation('GET', '/v1/arbitrary/secret')).toBeNull()
    expect(matchRegisteredOperation('GET', '/__local/health')).toBeNull()
    expect(matchRegisteredOperation('POST', '/__local/engine/v1/chat/completions')).toBeNull()
    expect(matchRegisteredOperation('GET', '/__cloud/v1/models')).toBeNull()
    expect(isApiNamespace('/v1/arbitrary/secret')).toBe(true)
    expect(isApiNamespace('/api/legacy')).toBe(true)
    expect(isApiNamespace('/__local/health')).toBe(true)
    expect(isApiNamespace('/__cloud/v1/models')).toBe(true)
  })

  it('prevents non-idempotent mutations from retrying across multiple upstreams', () => {
    const mutateOp = matchRegisteredOperation('POST', '/v1/conversations')!
    expect(mutateOp).toBeTruthy()
    const plan = resolveExecutionPlan({
      serverPlacement: 'private',
      operation: mutateOp,
      localTargets,
      cloudTarget,
    })
    expect(plan.targets).toHaveLength(1)
  })

  it('never leaks internal URLs or ports in /v1/health', () => {
    const h = buildHealthResponse({
      placement: 'private',
      hanzodOnline: true,
      engineOnline: false,
      cloudReachable: false,
    })
    expect(h).toEqual({ status: 'ok', api_version: '1', placement: 'private', ready: true })
    expect(JSON.stringify(h)).not.toContain('3690')
    expect(JSON.stringify(h)).not.toContain('127.0.0.1')
  })
})
