// End-to-end check of the Status mod in the real web runner (headless Chromium).
// Run `pnpm dev` at the repo root, then `pnpm --filter @hanzo/example-status-mod e2e`.
// First run: `pnpm --filter @hanzo/example-status-mod exec playwright install chromium`.
// A stub IAM session in localStorage; every /v1 call stubbed at the network and recorded,
// so the check sees which calls carried the session's bearer.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000'
const OUT = process.env.OUT_DIR || new URL('./e2e-output', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
mkdirSync(OUT, { recursive: true })

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const exp = Math.floor(Date.now() / 1000) + 3600
const claims = { sub: 'u-123', name: 'ada', email: 'ada@example.com', owner: 'acme', iss: 'https://hanzo.ai', aud: 'hanzo-app', exp, iat: exp - 3600, orgs: [{ org: 'acme', role: 'owner' }] }
const TOKEN = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.sig`
const BEARER = `Bearer ${TOKEN}`

const fresh = () => new Date().toISOString()
const MACHINES = { targets: [
  { id: 'm-1', label: 'workshop', status: 'online', kind: 'gpu', capacity: '1x GB10', host: 'workshop.local', running: 2, metricsAt: fresh() },
  { id: 'm-2', label: 'laptop', status: 'online', kind: 'laptop', capacity: '8 vCPU / 32G', metricsAt: fresh() },
  { id: 'm-3', label: 'old-box', status: 'offline', kind: 'machine' },
] }
const MODELS = { object: 'list', data: [{ id: 'enso-auto', object: 'model' }, { id: 'zen-4', object: 'model' }] }
const CAPS = { api_version: '1', placement: 'private', capabilities: { chat: { available: true, streaming: true }, agents: { available: true }, storage: { available: false } } }
const USER = { sub: 'u-123', name: 'ada', displayName: 'Ada Lovelace', preferred_username: 'ada', email: 'ada@example.com', owner: 'acme' }

const seen = { targets: [], models: [], caps: [] }
const results = []
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail && !ok ? ` (${detail})` : ''}`)

async function signedIn(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript((t) => {
    localStorage.setItem('hanzo_iam_access_token', t)
    localStorage.setItem('hanzo_iam_id_token', t)
    localStorage.setItem('hanzo_iam_expires_at', String(Date.now() + 3_600_000))
  }, TOKEN)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === BASE && !url.pathname.startsWith('/v1')) return route.continue()
    const auth = req.headers()['authorization'] ?? ''
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname === '/v1/agents/targets') { seen.targets.push(auth); return json(MACHINES) }
    if (url.pathname === '/v1/models') { seen.models.push(auth); return json(MODELS) }
    if (url.pathname === '/v1/platform/capabilities') { seen.caps.push(auth); return json(CAPS) }
    if (url.pathname.endsWith('/oauth/userinfo')) return json(USER)
    if (url.origin !== BASE) return route.fulfill({ status: 204, body: '' })
    return json({})
  })
  return { ctx, page, errors }
}

const browser = await chromium.launch()
try {
  // 1. Siderail entry and route registration: from /chat, the rail's mark moves the app to /status.
  {
    const { ctx, page, errors } = await signedIn(browser)
    await page.goto(`${BASE}/chat`, { waitUntil: 'domcontentloaded' })
    const mark = page.locator('[data-slot="rail-mod-status"]').first()
    await mark.waitFor({ timeout: 60_000 })
    check('rail: mark is drawn on /chat', await mark.isVisible())
    check('rail: mark is named "Cluster Status"', (await mark.getAttribute('aria-label')) === 'Cluster Status')
    check('rail: mark not lit away from the mod', (await mark.getAttribute('aria-current')) !== 'page')
    await page.evaluate(() => { window.__noReload = true })
    await mark.click()
    await page.waitForURL('**/status', { timeout: 15_000 })
    await page.locator('[data-slot="mod"][data-mod="status"]').waitFor({ timeout: 30_000 })
    check('route: mark moves the app to /status', new URL(page.url()).pathname === '/status')
    check('route: client-side move, no document reload', await page.evaluate(() => window.__noReload === true))
    check('rail: mark lit on /status', (await mark.getAttribute('aria-current')) === 'page')
    check('no page errors', errors.length === 0, errors.join(' | '))
    await page.screenshot({ path: `${OUT}/1-rail.png` })
    await ctx.close()
  }

  // 2. Deep link, authenticated /v1 reads, and the top bar's controls.
  {
    const { ctx, page, errors } = await signedIn(browser)
    await page.goto(`${BASE}/status/nodes`, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-slot="mod"][data-mod="status"]').waitFor({ timeout: 60_000 })
    check('route: deep link /status/nodes opens the mod', true)
    const machine = page.locator('[data-slot="status-machine"]')
    await machine.nth(2).waitFor({ timeout: 30_000 })
    const pane = await page.locator('[data-slot="mod-pane"]').innerText()
    check('/v1/agents/targets: 3 machines drawn', (await machine.count()) === 3)
    check('/v1/agents/targets: health read', pane.includes('1 online \u00b7 1 busy \u00b7 0 stale \u00b7 1 offline \u00b7 2 sessions running'), pane)
    check('/v1/models: 2 served', /Served\s+2/.test(pane), pane)
    check('/v1/platform/capabilities: placement and lanes', pane.includes('private') && pane.includes('available, streaming'), pane)
    check('useIam + useOrganizations: person, org, role', pane.includes('Ada Lovelace') && pane.includes('acme') && pane.includes('owner'), pane)
    check('/v1/agents/targets carried the session bearer', seen.targets.includes(BEARER))
    check('/v1/models carried the session bearer', seen.models.includes(BEARER))
    check('/v1/platform/capabilities carried the session bearer', seen.caps.includes(BEARER))
    const bar = page.locator('[data-slot="mod-bar"]')
    const controls = page.locator('[data-slot="mod-controls"]')
    check('top bar: title', (await bar.innerText()).includes('Cluster Status'))
    check('top bar: "Updated" label', (await controls.innerText()).includes('Updated'))
    // Refresh is clicked as a person would: Playwright refuses if anything covers it.
    const before = seen.targets.length
    await controls.getByRole('button', { name: 'Refresh' }).click({ timeout: 10_000 })
    await page.waitForTimeout(1500)
    check('top bar: Refresh is clickable and reads /v1 again', seen.targets.length > before, `${before} -> ${seen.targets.length}`)
    check('no page errors', errors.length === 0, errors.join(' | '))
    await page.screenshot({ path: `${OUT}/2-status.png` })
    await ctx.close()
  }
} catch (e) {
  results.push(`FAIL crashed: ${e.message.split('\n')[0]}`)
} finally {
  await browser.close()
}
console.log(results.join('\n'))
process.exitCode = results.some((r) => r.startsWith('FAIL')) ? 1 : 0
