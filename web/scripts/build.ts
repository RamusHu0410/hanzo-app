import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { bootScript } from '@hanzo/appearance/state'
import { build, context, type BuildOptions, type Plugin } from 'esbuild'

const req = createRequire(import.meta.url)
const webDir = resolve(import.meta.dirname, '..')
const distDir = resolve(webDir, 'dist')

const guiPkgPath = req.resolve('@hanzo/gui/package.json')
const guiReq = createRequire(guiPkgPath)
const guiEntry = `${dirname(guiPkgPath)}/dist/esm/index.js`
const guiCoreEntry = `${dirname(guiReq.resolve('@hanzogui/core/package.json'))}/dist/esm/index.js`
const guiWebEntry = `${dirname(guiReq.resolve('@hanzogui/web/package.json'))}/dist/esm/index.js`
const i18nPkgDir = dirname(req.resolve('@hanzo/i18n/package.json'))
const i18nEntry = `${i18nPkgDir}/dist/index.js`
const i18nReactEntry = `${i18nPkgDir}/dist/react.js`
const rnwEntry = req.resolve('react-native-web')
const reactEntry = req.resolve('react')
const reactDomEntry = req.resolve('react-dom')
const themeShim = resolve(webDir, 'src/theme-shim.ts')
const tabsStub = resolve(webDir, 'src/tabs-stub.tsx')

function resolveOptionalTabs(): string {
  try {
    return req.resolve('@hanzo/tabs')
  } catch {
    return tabsStub
  }
}

export function createOssEsbuildPlugin(): Plugin {
  const tabsEntry = resolveOptionalTabs()
  return {
    name: 'hanzo-oss-resolve',
    setup(b) {
      b.onResolve({ filter: /^react$/ }, () => ({ path: reactEntry }))
      b.onResolve({ filter: /^react-dom$/ }, () => ({ path: reactDomEntry }))
      b.onResolve({ filter: /^@hanzogui\/core$/ }, () => ({ path: guiCoreEntry }))
      b.onResolve({ filter: /^@hanzogui\/web$/ }, () => ({ path: guiWebEntry }))
      b.onResolve({ filter: /^@hanzo\/gui$/ }, () => ({ path: guiEntry }))
      b.onResolve({ filter: /^@hanzo\/i18n$/ }, () => ({ path: i18nEntry }))
      b.onResolve({ filter: /^@hanzo\/i18n\/react$/ }, () => ({ path: i18nReactEntry }))
      b.onResolve({ filter: /^react-native$/ }, () => ({ path: rnwEntry }))
      b.onResolve({ filter: /^react-native-web$/ }, () => ({ path: rnwEntry }))
      b.onResolve({ filter: /^@hanzogui\/next-theme$/ }, () => ({ path: themeShim }))
      b.onResolve({ filter: /^@hanzo\/tabs$/ }, () => ({ path: tabsEntry }))
      b.onResolve(
        { filter: /^react-native\/Libraries\/Utilities\/codegenNativeComponent$/ },
        () => ({ path: 'codegen-shim', namespace: 'hanzo-oss-shim' }),
      )
      b.onLoad({ filter: /^codegen-shim$/, namespace: 'hanzo-oss-shim' }, () => ({
        contents: 'export default function codegenNativeComponent(name) { return name; }\n',
        loader: 'js',
      }))
    },
  }
}

export function copyOssAssets(): void {
  const from = resolve(webDir, '..', 'pkg', 'app', 'assets')
  if (existsSync(from)) {
    cpSync(from, distDir, { recursive: true })
  }
}

export function writeOssRuntimeConfig(): void {
  const raw = (process.env.HANZO_PLACEMENT || process.env.HANZO_MODE || 'private').trim().toLowerCase()
  const placement =
    raw === 'private' || raw === 'sovereign' || raw === 'hybrid' || raw === 'cloud'
      ? raw
      : raw === 'local'
        ? 'private'
        : 'private'
  const cfg = {
    placement,
    apiHost: process.env.HANZO_API_URL || '',
    iamHost: process.env.HANZO_IAM_URL || 'https://hanzo.ai',
    siteHost: process.env.HANZO_SITE_URL || 'https://hanzo.ai',
    clientId: process.env.HANZO_CLIENT_ID || 'hanzo-app',
  }
  writeFileSync(join(distDir, 'config.json'), `${JSON.stringify(cfg, null, 2)}\n`)
}

export function renderHtml(opts: {
  readonly jsEntry: string
  readonly cssEntries: readonly string[]
  readonly devHmr?: boolean
}): string {
  const cssLinks = opts.cssEntries
    .map((href) => `    <link rel="stylesheet" crossorigin href="${href}" />`)
    .join('\n')
  const hmrScript = opts.devHmr
    ? `\n    <script>new EventSource('/__oss_hmr').onmessage = () => location.reload();</script>`
    : ''
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="color-scheme" content="dark light" />
    <title>Hanzo App (OSS)</title>
    <style>html,body,#root{height:100%;margin:0;background:#09090b;color:#fafafa}html.light,html.t_light,html.light body,html.t_light body,html.light #root,html.t_light #root{background:#fafafa;color:#09090b}</style>
    <script>${bootScript({ base: { theme: 'dark' } })}</script>
${cssLinks}
  </head>
  <body>
    <div id="root"></div>
    <script>
      window.process = window.process || { env: { NODE_ENV: ${JSON.stringify(opts.devHmr ? 'development' : 'production')}, GUI_TARGET: 'web', TAMAGUI_TARGET: 'web' } };
      window.global = window.global || window;
      (async () => {
        try {
          const r = await fetch('/config.json', { cache: 'no-store' });
          if (r.ok) window.__HANZO_OSS_CONFIG__ = await r.json();
        } catch {}
        await import(${JSON.stringify(opts.jsEntry)});
      })();
    </script>${hmrScript}
  </body>
</html>
`
}

export function createEsbuildOptions(opts: { readonly dev: boolean }): BuildOptions {
  return {
    entryPoints: { main: resolve(webDir, 'src/main.tsx') },
    bundle: true,
    format: 'esm',
    splitting: true,
    platform: 'browser',
    target: ['es2022'],
    outdir: join(distDir, 'assets'),
    publicPath: '/assets/',
    entryNames: opts.dev ? '[name]' : '[name]-[hash]',
    chunkNames: 'chunks/[name]-[hash]',
    assetNames: 'media/[name]-[hash]',
    minify: !opts.dev,
    sourcemap: opts.dev ? 'inline' : false,
    metafile: true,
    jsx: 'automatic',
    conditions: ['browser', 'module', 'import', 'default'],
    mainFields: ['browser', 'module', 'main'],
    define: {
      'process.env.NODE_ENV': JSON.stringify(opts.dev ? 'development' : 'production'),
      'process.env.GUI_TARGET': JSON.stringify('web'),
      'process.env.TAMAGUI_TARGET': JSON.stringify('web'),
      __DEV__: JSON.stringify(opts.dev),
    },
    loader: {
      '.woff': 'file',
      '.woff2': 'file',
      '.ttf': 'file',
      '.otf': 'file',
      '.png': 'file',
      '.jpg': 'file',
      '.jpeg': 'file',
      '.webp': 'file',
      '.avif': 'file',
      '.gif': 'file',
      '.svg': 'file',
      '.wasm': 'file',
    },
    plugins: [createOssEsbuildPlugin()],
  }
}

export async function runProductionBuild(): Promise<void> {
  const t0 = Date.now()
  rmSync(distDir, { recursive: true, force: true })
  mkdirSync(join(distDir, 'assets'), { recursive: true })
  copyOssAssets()
  writeOssRuntimeConfig()

  const result = await build(createEsbuildOptions({ dev: false }))
  const outputs = Object.entries(result.metafile?.outputs ?? {})
  const entryOut = outputs.find(([, meta]) => meta.entryPoint?.replace(/\\/g, '/').endsWith('src/main.tsx'))
  if (!entryOut) throw new Error('Could not find src/main.tsx entry in esbuild metafile outputs')

  const [entryPath, entryMeta] = entryOut
  const jsEntry = `/${entryPath.slice(entryPath.indexOf('assets/'))}`
  const cssEntries: string[] = []
  if (entryMeta.cssBundle) {
    cssEntries.push(`/${entryMeta.cssBundle.slice(entryMeta.cssBundle.indexOf('assets/'))}`)
  }
  for (const [outPath] of outputs) {
    if (!outPath.endsWith('.css')) continue
    const rel = `/${outPath.slice(outPath.indexOf('assets/'))}`
    if (!rel.startsWith('/assets/chunks/') && !cssEntries.includes(rel)) {
      cssEntries.push(rel)
    }
  }

  writeFileSync(join(distDir, 'index.html'), renderHtml({ jsEntry, cssEntries, devHmr: false }))
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2)
  console.log(`@hanzo/app-web OSS build complete in ${elapsed}s -> ${distDir} (entry=${jsEntry}, css=${cssEntries.length})`)
}

export { context }

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runProductionBuild().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
