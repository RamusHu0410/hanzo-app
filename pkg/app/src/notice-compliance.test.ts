import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))
const REQUIRED_ROOT_FILES = ['LICENSE', 'LICENSE-APACHE', 'LICENSE-MIT', 'NOTICE', 'THIRD_PARTY_NOTICES.md'] as const
const BANNED_AGPL_DEPS = ['papermark', 'documenso', 'captable'] as const

function workspacePackageJsonPaths(): string[] {
  const paths = [join(ROOT, 'package.json')]
  const pkgRoot = join(ROOT, 'pkg')
  if (existsSync(pkgRoot)) {
    for (const entry of readdirSync(pkgRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const candidate = join(pkgRoot, entry.name, 'package.json')
      if (existsSync(candidate)) paths.push(candidate)
    }
  }
  const webPkg = join(ROOT, 'web', 'package.json')
  if (existsSync(webPkg)) paths.push(webPkg)
  return paths
}

describe('LICENSE, NOTICE, and third-party compliance', () => {
  test('ships non-empty root LICENSE, LICENSE-APACHE, LICENSE-MIT, NOTICE, and THIRD_PARTY_NOTICES.md', () => {
    for (const file of REQUIRED_ROOT_FILES) {
      const fullPath = join(ROOT, file)
      expect(existsSync(fullPath), `${file} must exist at repo root`).toBe(true)
      const content = readFileSync(fullPath, 'utf8').trim()
      expect(content.length, `${file} must be non-empty`).toBeGreaterThan(0)
    }

    const license = readFileSync(join(ROOT, 'LICENSE'), 'utf8')
    expect(license).toContain('Apache License, Version 2.0')
    expect(license).toContain('MIT')

    const notice = readFileSync(join(ROOT, 'NOTICE'), 'utf8')
    expect(notice).toContain('Hanzo App (@hanzo/app)')
    expect(notice).toContain('Dataroom')
    expect(notice).toContain('Esign')
    expect(notice).toContain('CapTable')
  })

  test('workspace package.json manifests declare Apache-2.0 / MIT and zero banned AGPL dependencies', () => {
    const manifestPaths = workspacePackageJsonPaths()
    expect(manifestPaths.length).toBeGreaterThanOrEqual(5)

    for (const manifestPath of manifestPaths) {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        name?: string
        license?: string
        dependencies?: Record<string, string>
        devDependencies?: Record<string, string>
        peerDependencies?: Record<string, string>
        optionalDependencies?: Record<string, string>
      }

      expect(
        manifest.license,
        `${manifestPath} must declare an Apache-2.0 or MIT license`,
      ).toMatch(/^(Apache-2\.0 OR MIT|MIT OR Apache-2\.0|Apache-2\.0|MIT)$/)

      const allDeps = Object.keys({
        ...manifest.dependencies,
        ...manifest.devDependencies,
        ...manifest.peerDependencies,
        ...manifest.optionalDependencies,
      })

      for (const dep of allDeps) {
        const lower = dep.toLowerCase()
        for (const banned of BANNED_AGPL_DEPS) {
          expect(lower, `${manifestPath} must not depend on AGPL package "${dep}"`).not.toContain(banned)
        }
      }
    }
  })
})
