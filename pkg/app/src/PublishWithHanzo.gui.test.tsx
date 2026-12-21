// @vitest-environment happy-dom
// @vitest-environment-options {"url":"https://hanzo.app/beta"}
// Real-kit GUI test for the native Publish with Hanzo Universal Deployment Policy Drawer.
import { createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, tap, type Mounted } from '../vitest.real'
import { catalogApp } from './lib/catalog'
import { PublishWithHanzoDialog } from './PublishWithHanzo'

let at: Mounted | null = null

afterEach(async () => {
  if (at) {
    await at.done()
    at = null
  }
  vi.restoreAllMocks()
})

const slot = (name: string) => document.querySelector(`[data-slot="${name}"]`) as HTMLElement | null

describe('PublishWithHanzoDialog real-kit GUI flows', () => {
  test('defaults to Local only (minimum: 1), enforces 4-permission data boundary, switches all 5 policies + 3/5/9 replicas, and copies YAML', async () => {
    const science = catalogApp('science')!
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const onOpenChange = vi.fn()
    at = await mount()
    await at.draw(
      createElement(PublishWithHanzoDialog, {
        open: true,
        onOpenChange,
        app: science,
      }),
    )

    const dlg = slot('publish-dialog')
    expect(dlg).not.toBeNull()
    expect(dlg?.getAttribute('data-publish-app')).toBe('science')
    expect(dlg?.getAttribute('data-publish-mode')).toBe('local-only')
    expect(dlg?.querySelector('svg[data-hanzo-app-icon="science"]')).not.toBeNull()
    expect(slot('publish-headline')?.textContent).toContain('Publish with Hanzo')
    expect(slot('publish-status')?.textContent).toContain('Live')
    expect(slot('publish-hip')?.textContent).toContain(science.hip)

    // Local only hides distributed replica buttons and enforces minimum: 1
    expect(slot('publish-mode-local-only')?.getAttribute('data-selected')).toBe('true')
    expect(slot('publish-replicas-3')).toBeNull()
    expect(slot('publish-replicas-local-note')?.textContent).toContain('minimum: 1')
    expect(slot('publish-manifest-yaml')?.textContent).toContain('policy: local-only')
    expect(slot('publish-manifest-yaml')?.textContent).toContain('minimum: 1')

    // 4-permission data-safety boundary + honest guarantee & disclosure
    expect(slot('publish-safety-guarantee')?.textContent).toContain(
      'Publishing an application never publishes its private database, credentials, or customer information.',
    )
    expect(slot('publish-perm-public_artifacts')?.textContent).toContain('disabled')
    expect(slot('publish-perm-private_records')?.textContent).toContain('authorized-nodes-only')
    expect(slot('publish-perm-customer_data')?.textContent).toContain('owner-isolated-local-or-iam')
    expect(slot('publish-perm-credentials')?.textContent).toContain('never-replicate')
    expect(slot('publish-disclosure')?.textContent).toContain(
      'Prepares a declarative deployment policy manifest; does not publish or expose local data automatically.',
    )

    // Switch through Private mesh -> Community mesh -> Hybrid cloud -> Public decentralized
    await tap(slot('publish-mode-private-mesh')!)
    expect(slot('publish-manifest-yaml')?.textContent).toContain('policy: private-mesh')
    expect(slot('publish-manifest-yaml')?.textContent).toContain('placement: [private-mesh]')
    expect(slot('publish-replicas-3')).not.toBeNull()

    await tap(slot('publish-mode-community-mesh')!)
    expect(slot('publish-manifest-yaml')?.textContent).toContain('policy: community-mesh')
    expect(slot('publish-manifest-yaml')?.textContent).toContain('placement: [community-mesh]')

    await tap(slot('publish-mode-hybrid-cloud')!)
    expect(slot('publish-manifest-yaml')?.textContent).toContain('policy: hybrid-cloud')
    expect(slot('publish-manifest-yaml')?.textContent).toContain(
      'placement: [local-device, private-mesh, hanzo-cloud]',
    )

    await tap(slot('publish-mode-public-decentralized')!)
    expect(slot('publish-manifest-yaml')?.textContent).toContain('policy: public-decentralized')
    expect(slot('publish-manifest-yaml')?.textContent).toContain('placement: [community-mesh, hanzo-cloud]')
    expect(slot('publish-manifest-yaml')?.textContent).toContain('minimum: 3')

    // Switch replicas 3 -> 5 -> 9
    await tap(slot('publish-replicas-5')!)
    expect(slot('publish-replicas-5')?.getAttribute('data-selected')).toBe('true')
    expect(slot('publish-manifest-yaml')?.textContent).toContain('minimum: 5')
    expect(slot('publish-manifest-yaml')?.textContent).toContain('credentials: never-replicate')

    await tap(slot('publish-replicas-9')!)
    expect(slot('publish-replicas-9')?.getAttribute('data-selected')).toBe('true')
    expect(slot('publish-manifest-yaml')?.textContent).toContain('minimum: 9')

    // Copy deployment policy copies the exact YAML manifest
    await tap(slot('publish-copy-policy')!)
    expect(writeText).toHaveBeenCalledTimes(1)
    const copiedText = (writeText.mock.calls[0] as unknown as [string])[0]
    expect(copiedText).toContain('policy: public-decentralized')
    expect(copiedText).toContain('placement: [community-mesh, hanzo-cloud]')
    expect(copiedText).toContain('minimum: 9')
    expect(copiedText).toContain('credentials: never-replicate')
  }, 60_000)
})
