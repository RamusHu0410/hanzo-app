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
  upstreamPathForTarget,
  type ExecutionTarget,
} from '../scripts/router.ts'

describe('HIP-0119 / HIP-0128 /v1/<svc> converged web runtime', () => {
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

  it('discovers capabilities via canonical /v1/platform/capabilities with zero internal URLs or ports', async () => {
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
    expect(seen).toEqual(['http://127.0.0.1:3000/v1/platform/capabilities'])
    expect(snap.api_version).toBe('1')
    expect(snap.placement).toBe('private')
    expect(snap.capabilities.chat).toEqual({ available: true, streaming: true })
    expect(snap.capabilities.billing).toEqual({ available: false, reason: 'offline' })
    const serialized = JSON.stringify(snap)
    expect(serialized).not.toContain('3690')
    expect(serialized).not.toContain('1234')
    expect(serialized).not.toContain('127.0.0.1')
  })

  it('submits one single request to /v1/ai/chat/completions with zen7 default and never constructs backend-specific URLs', async () => {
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
          JSON.stringify({ choices: [{ message: { content: 'Hello from unified /v1/ai' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      },
    })
    expect(seen).toEqual(['http://127.0.0.1:3000/v1/ai/chat/completions'])
    expect(capturedBody.model).toBe(DEFAULT_LOCAL_MODEL)
    expect(capturedPlacement).toBe('private')
    expect(reply).toBe('Hello from unified /v1/ai')
  })

  it('supports SSE streaming on /v1/ai/chat/completions identically across local and remote execution', async () => {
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

describe('P0 runtime router /v1/<svc> registry & placement invariants', () => {
  const localTargets: ExecutionTarget[] = [
    { kind: 'local', name: 'engine', origin: new URL('http://127.0.0.1:1234'), openaiAdapter: true },
    { kind: 'local', name: 'hanzod', origin: new URL('http://127.0.0.1:3690'), openaiAdapter: true },
  ]
  const cloudTarget: ExecutionTarget = {
    kind: 'cloud',
    name: 'cloud',
    origin: new URL('https://api.hanzo.ai'),
    openaiAdapter: true,
  }

  it('never falls back to cloud under private or sovereign placement', () => {
    const chatOp = matchRegisteredOperation('POST', '/v1/ai/chat/completions')!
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

  it('enforces /v1/<svc> and rejects all flat, alias, /__local/*, /__cloud/*, and /api/* routes', () => {
    expect(matchRegisteredOperation('GET', '/v1/platform/health')).toBeTruthy()
    expect(matchRegisteredOperation('GET', '/v1/platform/capabilities')).toBeTruthy()
    expect(matchRegisteredOperation('GET', '/v1/ai/models')).toBeTruthy()
    expect(matchRegisteredOperation('POST', '/v1/ai/chat/completions')).toBeTruthy()
    expect(matchRegisteredOperation('POST', '/v1/ai/embeddings')).toBeTruthy()
    expect(matchRegisteredOperation('POST', '/v1/ai/decisions')).toBeTruthy()
    expect(matchRegisteredOperation('GET', '/v1/node/status')).toBeTruthy()
    expect(matchRegisteredOperation('GET', '/v1/iam/whoami')).toBeTruthy()
    expect(matchRegisteredOperation('GET', '/v1/kms/keys')).toBeTruthy()
    expect(matchRegisteredOperation('GET', '/v1/bridge/quote')).toBeTruthy()

    const forbidden: Array<[string, string]> = [
      ['GET', '/__local/health'],
      ['POST', '/__local/engine/v1/chat/completions'],
      ['GET', '/__local/hanzod/v1/health'],
      ['GET', '/__cloud/v1/models'],
      ['GET', '/api/quote'],
      ['GET', '/v1/health'],
      ['GET', '/v1/capabilities'],
      ['GET', '/v1/models'],
      ['POST', '/v1/chat/completions'],
      ['POST', '/v1/embeddings'],
      ['POST', '/v1/decisions'],
      ['GET', '/v1/identity/me'],
      ['GET', '/v1/secrets/foo'],
      ['GET', '/v1/arbitrary/secret'],
    ]
    for (const [m, p] of forbidden) {
      expect(matchRegisteredOperation(m, p)).toBeNull()
      expect(isApiNamespace(p)).toBe(true)
    }
  })

  it('translates /v1/ai/* only across explicit external OpenAI protocol adapter boundaries', () => {
    expect(upstreamPathForTarget(localTargets[0], '/v1/ai/chat/completions')).toBe('/v1/chat/completions')
    expect(upstreamPathForTarget(localTargets[0], '/v1/ai/models?limit=10')).toBe('/v1/models?limit=10')
    expect(upstreamPathForTarget(localTargets[0], '/v1/ai/decisions')).toBe('/v1/ai/decisions')
    const nativeTarget: ExecutionTarget = { kind: 'local', name: 'hanzod', origin: new URL('http://127.0.0.1:3690') }
    expect(upstreamPathForTarget(nativeTarget, '/v1/ai/chat/completions')).toBe('/v1/ai/chat/completions')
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

  it('never leaks internal URLs or ports in /v1/platform/health', () => {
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
