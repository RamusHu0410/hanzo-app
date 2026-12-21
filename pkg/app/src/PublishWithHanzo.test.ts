import { describe, expect, test, vi } from 'vitest'
import { CATALOG, catalogApp } from './lib/catalog'

vi.mock('@hanzo/ui', () => ({
  Button: () => null,
  Dialog: () => null,
  DialogContent: () => null,
  DialogTitle: () => null,
  Text: () => null,
  XStack: () => null,
  YStack: () => null,
}))
vi.mock('@hanzo/i18n/react', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('lucide-react', () => ({
  AppWindow: () => null,
  ArrowUpRight: () => null,
  Check: () => null,
  Cloud: () => null,
  Copy: () => null,
  Globe: () => null,
  Laptop: () => null,
  Lock: () => null,
  Network: () => null,
  ShieldCheck: () => null,
  Users: () => null,
}))

import {
  DEPLOYMENT_MODES,
  DEPLOYMENT_POLICY_META,
  REPLICA_OPTIONS,
  buildDeploymentManifestYaml,
  getDataSafetyPermissions,
  type DeploymentMode,
} from './PublishWithHanzo'

const REQUIRED_YAML_SECTIONS = [
  'application:',
  'specification:',
  'deployment:',
  'execution:',
  'data:',
  'intelligence:',
  'governance:',
  'contributions:',
] as const

describe('PublishWithHanzo deployment policy & manifest YAML', () => {
  test('exposes all 5 canonical deployment modes with Local only first as default', () => {
    expect(DEPLOYMENT_MODES).toEqual([
      'local-only',
      'private-mesh',
      'community-mesh',
      'public-decentralized',
      'hybrid-cloud',
    ])
    expect(DEPLOYMENT_POLICY_META.map((m) => m.label)).toEqual([
      'Local only',
      'Private mesh',
      'Community mesh',
      'Public decentralized',
      'Hybrid cloud',
    ])
    expect(DEPLOYMENT_POLICY_META[0]?.distributed).toBe(false)
    for (const meta of DEPLOYMENT_POLICY_META.slice(1)) {
      expect(meta.distributed).toBe(true)
    }
    expect(REPLICA_OPTIONS).toEqual([3, 5, 9])
  })

  test('Local only defaults to minimum: 1 and disables public artifacts regardless of replica argument', () => {
    const science = catalogApp('science')!
    const yaml = buildDeploymentManifestYaml(science, 'local-only', 9)
    for (const section of REQUIRED_YAML_SECTIONS) {
      expect(yaml).toContain(section)
    }
    expect(yaml).toContain('policy: local-only')
    expect(yaml).toContain('placement: [local-device]')
    expect(yaml).toContain('minimum: 1')
    expect(yaml).toContain('public_artifacts: disabled')
    expect(yaml).toContain('private_records: authorized-nodes-only')
    expect(yaml).toContain('customer_data: owner-isolated-local-or-iam')
    expect(yaml).toContain('credentials: never-replicate')
  })

  test('Public decentralized with 3, 5, and 9 replicas emits placement [community-mesh, hanzo-cloud] and exact minimum', () => {
    const science = catalogApp('science')!
    for (const count of REPLICA_OPTIONS) {
      const yaml = buildDeploymentManifestYaml(science, 'public-decentralized', count)
      expect(yaml).toContain('id: science')
      expect(yaml).toContain(`hip: ${science.hip}`)
      expect(yaml).toContain('policy: public-decentralized')
      expect(yaml).toContain('placement: [community-mesh, hanzo-cloud]')
      expect(yaml).toContain(`minimum: ${count}`)
      expect(yaml).toContain('public_artifacts: content-addressed-public')
      expect(yaml).toContain('private_records: authorized-nodes-only')
      expect(yaml).toContain('credentials: never-replicate')
    }
  })

  test('all 5 deployment modes enforce the 4-permission data boundary and never-replicate credentials', () => {
    const docs = catalogApp('docs')!
    const expectedPlacement: Record<DeploymentMode, string> = {
      'local-only': '[local-device]',
      'private-mesh': '[private-mesh]',
      'community-mesh': '[community-mesh]',
      'public-decentralized': '[community-mesh, hanzo-cloud]',
      'hybrid-cloud': '[local-device, private-mesh, hanzo-cloud]',
    }

    for (const mode of DEPLOYMENT_MODES) {
      const perms = getDataSafetyPermissions(mode)
      expect(perms.length).toBe(4)
      expect(perms.map((p) => p.key)).toEqual([
        'public_artifacts',
        'private_records',
        'customer_data',
        'credentials',
      ])
      expect(perms.find((p) => p.key === 'private_records')?.value).toBe('authorized-nodes-only')
      expect(perms.find((p) => p.key === 'credentials')?.value).toBe('never-replicate')

      const yaml = buildDeploymentManifestYaml(docs, mode, 5)
      for (const section of REQUIRED_YAML_SECTIONS) {
        expect(yaml).toContain(section)
      }
      expect(yaml).toContain(`policy: ${mode}`)
      expect(yaml).toContain(`placement: ${expectedPlacement[mode]}`)
      expect(yaml).toContain(`minimum: ${mode === 'local-only' ? 1 : 5}`)
      expect(yaml).toContain('private_records: authorized-nodes-only')
      expect(yaml).toContain('credentials: never-replicate')
    }
  })

  test('generates valid manifest YAML for all catalog apps with canonical HIP and honest status', () => {
    expect(CATALOG.length).toBeGreaterThan(0)
    for (const app of CATALOG) {
      const yaml = buildDeploymentManifestYaml(app, 'local-only', 3)
      expect(yaml).toContain(`id: ${app.id}`)
      expect(yaml).toContain(`hip: ${app.hip}`)
      expect(yaml).toContain(`status: ${app.status}`)
      expect(yaml).toContain('credentials: never-replicate')
    }
  })
})
