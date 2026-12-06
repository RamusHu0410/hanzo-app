import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import {
  context,
  copyOssAssets,
  createEsbuildOptions,
  renderHtml,
  writeOssRuntimeConfig,
} from './build.ts'
import {
  buildCapabilitiesResponse,
  buildHealthResponse,
  isApiNamespace,
  matchRegisteredOperation,
  normalizePlacement,
  resolveExecutionPlan,
  upstreamPathForTarget,
  type ExecutionTarget,
} from './router.ts'

const webDir = resolve(import.meta.dirname, '..')
const distDir = resolve(webDir, 'dist')
const HOST = process.env.HOST || '127.0.0.1'
const PORT = Number(process.env.PORT || 3000)
const SERVE_ONLY = process.argv.includes('--serve')
const SERVER_PLACEMENT = normalizePlacement(process.env.HANZO_PLACEMENT || process.env.HANZO_MODE, 'private')
const LOCK_PLACEMENT = process.env.HANZO_LOCK_PLACEMENT === '1' || SERVER_PLACEMENT === 'sovereign'
const MAX_BODY_BYTES = 16 * 1024 * 1024

// Centralized server-side runtime discovery (never serialized to the browser).
const HANZOD_URL = new URL(process.env.HANZOD_URL || 'http://127.0.0.1:3690')
const ENGINE_URL = new URL(process.env.HANZO_ENGINE_URL || 'http://127.0.0.1:1234')
const CLOUD_API_URL = new URL(process.env.HANZO_API_URL || 'https://api.hanzo.ai')

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}

const clients = new Set<ServerResponse>()

function broadcastReload(): void {
  for (const res of clients) {
    res.write('data: reload\n\n')
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

async function probeEndpoint(url: string, timeoutMs = 800): Promise<boolean> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const r = await fetch(url, { signal: ctrl.signal })
    return r.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

async function probeRuntimeState(): Promise<{
  hanzodOnline: boolean
  engineOnline: boolean
  cloudReachable: boolean
}> {
  const [hanzodHealthz, engineModels] = await Promise.all([
    probeEndpoint(`${HANZOD_URL.origin}/healthz`),
    probeEndpoint(`${ENGINE_URL.origin}/v1/models`),
  ])
  const hanzodOnline = hanzodHealthz || (await probeEndpoint(`${HANZOD_URL.origin}/v1/health`))
  return {
    hanzodOnline,
    engineOnline: engineModels,
    // Avoid unsolicited remote egress when operating under private/sovereign placement.
    cloudReachable:
      SERVER_PLACEMENT === 'cloud' || SERVER_PLACEMENT === 'hybrid'
        ? await probeEndpoint(`${CLOUD_API_URL.origin}/healthz`, 1200)
        : false,
  }
}

function readRequestBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = []
    let total = 0
    req.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > maxBytes) {
        req.destroy()
        rejectBody(Object.assign(new Error('Request body too large'), { status: 413 }))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks)))
    req.on('error', rejectBody)
  })
}

function dispatchSingleTarget(opts: {
  method: string
  rawUrl: string
  headers: IncomingMessage['headers']
  body: Buffer
  target: ExecutionTarget
  res: ServerResponse
}): Promise<'sent' | 'connect_error'> {
  return new Promise((resolveAttempt) => {
    const upstream = opts.target.origin.protocol === 'https:' ? httpsRequest : httpRequest
    const headers: Record<string, string | string[] | undefined> = {
      ...opts.headers,
      host: opts.target.origin.host,
    }
    delete headers.origin
    delete headers.referer
    delete headers['x-hanzo-placement']
    if (opts.body.length > 0) {
      headers['content-length'] = String(opts.body.length)
    }

    let settled = false
    const finish = (result: 'sent' | 'connect_error') => {
      if (!settled) {
        settled = true
        resolveAttempt(result)
      }
    }

    const proxyReq = upstream(
      {
        hostname: opts.target.origin.hostname,
        port: opts.target.origin.port || (opts.target.origin.protocol === 'https:' ? 443 : 80),
        path: upstreamPathForTarget(opts.target, opts.rawUrl),
        method: opts.method,
        headers,
      },
      (proxyRes) => {
        const status = proxyRes.statusCode ?? 502
        const outHeaders: Record<string, string | string[] | undefined> = {
          ...proxyRes.headers,
          'cache-control': proxyRes.headers['cache-control'] ?? 'no-store',
        }
        opts.res.writeHead(status, outHeaders)
        // Flush immediately so SSE streaming chunks arrive without buffering.
        opts.res.flushHeaders()
        proxyRes.pipe(opts.res)
        proxyRes.on('end', () => finish('sent'))
        proxyRes.on('error', () => finish('sent'))
      },
    )

    proxyReq.on('error', () => {
      if (opts.res.headersSent) {
        opts.res.end()
        finish('sent')
      } else {
        finish('connect_error')
      }
    })

    if (opts.body.length > 0) {
      proxyReq.write(opts.body)
    }
    proxyReq.end()
  })
}

async function handleApiRequest(req: IncomingMessage, res: ServerResponse, rawUrl: string, urlPath: string): Promise<void> {
  const method = (req.method || 'GET').toUpperCase()
  const op = matchRegisteredOperation(method, urlPath)
  if (!op) {
    sendJson(res, 404, {
      error: {
        code: 'operation_not_found',
        message: `Unregistered API operation: ${method} ${urlPath}`,
      },
    })
    return
  }

  const reqPlacementHeader = typeof req.headers['x-hanzo-placement'] === 'string'
    ? req.headers['x-hanzo-placement']
    : null

  if (op.kind === 'native') {
    const state = await probeRuntimeState()
    const effective = LOCK_PLACEMENT
      ? SERVER_PLACEMENT
      : normalizePlacement(reqPlacementHeader, SERVER_PLACEMENT)
    if (urlPath === '/v1/platform/capabilities') {
      sendJson(res, 200, buildCapabilitiesResponse({ placement: effective, ...state }))
      return
    }
    if (urlPath === '/v1/platform/health') {
      sendJson(res, 200, buildHealthResponse({ placement: effective, ...state }))
      return
    }
  }

  const localTargets: ExecutionTarget[] = op.kind === 'inference'
    ? [
        { kind: 'local', name: 'engine', origin: ENGINE_URL, openaiAdapter: true },
        { kind: 'local', name: 'hanzod', origin: HANZOD_URL, openaiAdapter: true },
      ]
    : [{ kind: 'local', name: 'hanzod', origin: HANZOD_URL }]

  const cloudTarget: ExecutionTarget = { kind: 'cloud', name: 'cloud', origin: CLOUD_API_URL, openaiAdapter: true }

  const plan = resolveExecutionPlan({
    serverPlacement: SERVER_PLACEMENT,
    lockPlacement: LOCK_PLACEMENT,
    requestedPlacement: reqPlacementHeader,
    operation: op,
    localTargets,
    cloudTarget,
  })

  if (!plan.allowed) {
    sendJson(res, plan.denyStatus ?? 403, {
      error: {
        code: plan.denyCode ?? 'placement_denied',
        placement: plan.placement,
        message: plan.denyMessage ?? 'Execution denied by placement policy.',
      },
    })
    return
  }

  // Buffer request body once before dispatch so streams are never piped twice.
  let body: Buffer
  try {
    body = method === 'GET' || method === 'HEAD' ? Buffer.alloc(0) : await readRequestBody(req, MAX_BODY_BYTES)
  } catch (err) {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400
    sendJson(res, status, {
      error: {
        code: status === 413 ? 'payload_too_large' : 'invalid_request_body',
        message: err instanceof Error ? err.message : 'Unable to read request body.',
      },
    })
    return
  }

  for (const target of plan.targets) {
    const outcome = await dispatchSingleTarget({
      method,
      rawUrl,
      headers: req.headers,
      body,
      target,
      res,
    })
    if (outcome === 'sent') return
  }

  sendJson(res, 503, {
    error: {
      code: plan.placement === 'cloud' ? 'upstream_unavailable' : 'local_runtime_unavailable',
      placement: plan.placement,
      message:
        plan.placement === 'cloud'
          ? 'Configured cloud endpoint is unreachable.'
          : 'No local runtime responded under current placement policy; remote fallback is disabled.',
    },
  })
}

async function main(): Promise<void> {
  mkdirSync(join(distDir, 'assets'), { recursive: true })
  if (!SERVE_ONLY) {
    copyOssAssets()
    writeOssRuntimeConfig()

    const opts = createEsbuildOptions({ dev: true })
    opts.plugins = [
      ...(opts.plugins ?? []),
      {
        name: 'hanzo-oss-hmr-notify',
        setup(b) {
          b.onEnd((result) => {
            if (result.errors.length > 0) return
            const outputs = Object.entries(result.metafile?.outputs ?? {})
            const entryOut = outputs.find(([, meta]) => meta.entryPoint?.replace(/\\/g, '/').endsWith('src/main.tsx'))
            const cssEntries: string[] = []
            if (entryOut?.[1]?.cssBundle) {
              const cb = entryOut[1].cssBundle
              cssEntries.push(`/${cb.slice(cb.indexOf('assets/'))}`)
            }
            for (const [p] of outputs) {
              if (!p.endsWith('.css')) continue
              const rel = `/${p.slice(p.indexOf('assets/'))}`
              if (!rel.startsWith('/assets/chunks/') && !cssEntries.includes(rel)) {
                cssEntries.push(rel)
              }
            }
            writeFileSync(
              join(distDir, 'index.html'),
              renderHtml({ jsEntry: '/assets/main.js', cssEntries, devHmr: true }),
            )
            broadcastReload()
          })
        },
      },
    ]

    const ctx = await context(opts)
    await ctx.watch()
  } else if (!existsSync(join(distDir, 'index.html'))) {
    throw new Error('dist/index.html not found — run `npm run build` before `npm start`.')
  }

  const server = createServer((req, res) => {
    const rawUrl = req.url || '/'
    const urlPath = rawUrl.split('?')[0] || '/'

    if (urlPath === '/__oss_hmr' && !SERVE_ONLY) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      })
      res.write(':\n\n')
      clients.add(res)
      req.on('close', () => clients.delete(res))
      return
    }

    if (urlPath === '/healthz') {
      sendJson(res, 200, { ok: true })
      return
    }

    if (isApiNamespace(urlPath)) {
      void handleApiRequest(req, res, rawUrl, urlPath)
      return
    }

    const requested = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
    let filePath = resolve(distDir, requested)
    if (!filePath.startsWith(distDir) || !existsSync(filePath) || statSync(filePath).isDirectory()) {
      filePath = join(distDir, 'index.html')
    }
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    createReadStream(filePath).pipe(res)
  })

  server.listen(PORT, HOST, () => {
    console.log(`Hanzo App (OSS${SERVE_ONLY ? ' · static' : ''}) running at http://${HOST}:${PORT}`)
    console.log(`  Placement: ${SERVER_PLACEMENT}${LOCK_PLACEMENT ? ' (locked)' : ''} (HANZO_PLACEMENT=private|sovereign|hybrid|cloud)`)
    console.log(`  API:       /v1/platform/capabilities · /v1/platform/health · /v1/ai/chat/completions`)
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
