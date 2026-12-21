'use client'

/**
 * Native "Publish with Hanzo" Universal Deployment Policy Drawer.
 *
 * Accessible from every one of the 99 Hanzo apps (app workspace shell, /beta
 * catalog cards & spotlight, and /science/evolution). Defaults to `Local only`
 * (runs privately on your devices) and lets the user choose across 5 deployment
 * policies (`local-only`, `private-mesh`, `community-mesh`,
 * `public-decentralized`, `hybrid-cloud`) with configurable replication
 * (`3`, `5`, `9` nodes for distributed/mesh modes; `minimum: 1` for
 * `local-only`), an explicit 4-permission data-safety boundary, and a live
 * Universal Decentralized Application Manifest YAML with honest disclosure:
 * it prepares a declarative deployment policy manifest and NEVER publishes or
 * exposes local data automatically.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  Cloud,
  Copy,
  Globe,
  Laptop,
  Lock,
  Network,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useI18n } from '@hanzo/i18n/react'
import { Button, Dialog, DialogContent, DialogTitle, Text, XStack, YStack } from '@hanzo/ui'
import { CatalogAppIcon } from './CatalogAppIcon'
import { CATALOG_SUITE_HEADING, type CatalogApp } from './lib/catalog'

export const DEPLOYMENT_MODES = [
  'local-only',
  'private-mesh',
  'community-mesh',
  'public-decentralized',
  'hybrid-cloud',
] as const
export type DeploymentMode = (typeof DEPLOYMENT_MODES)[number]

export const REPLICA_OPTIONS = [3, 5, 9] as const
export type ReplicaCount = (typeof REPLICA_OPTIONS)[number]

export interface DeploymentPolicyMeta {
  id: DeploymentMode
  label: string
  detail: string
  placement: readonly string[]
  distributed: boolean
  executionMode: string
  publicArtifacts: string
  discovery: string
}

export const DEPLOYMENT_POLICY_META: readonly DeploymentPolicyMeta[] = [
  {
    id: 'local-only',
    label: 'Local only',
    detail: 'Runs privately on your devices. Nothing is published or replicated outside your machine.',
    placement: ['local-device'],
    distributed: false,
    executionMode: 'local-first',
    publicArtifacts: 'disabled',
    discovery: 'private',
  },
  {
    id: 'private-mesh',
    label: 'Private mesh',
    detail: 'Replicates across your encrypted personal or organization hanzod nodes over a private mesh.',
    placement: ['private-mesh'],
    distributed: true,
    executionMode: 'private-mesh-replicated',
    publicArtifacts: 'org-members-only',
    discovery: 'org-mesh',
  },
  {
    id: 'community-mesh',
    label: 'Community mesh',
    detail: 'Serves signed public artifacts across opt-in community hanzod peers while private data stays local.',
    placement: ['community-mesh'],
    distributed: true,
    executionMode: 'community-mesh-replicated',
    publicArtifacts: 'content-addressed-public',
    discovery: 'community-dht',
  },
  {
    id: 'public-decentralized',
    label: 'Public decentralized',
    detail: 'Publishes verifiable public builds across the community mesh with Hanzo Cloud edge fallback.',
    placement: ['community-mesh', 'hanzo-cloud'],
    distributed: true,
    executionMode: 'decentralized-multi-region',
    publicArtifacts: 'content-addressed-public',
    discovery: 'public-catalog',
  },
  {
    id: 'hybrid-cloud',
    label: 'Hybrid cloud',
    detail: 'Combines low-latency Hanzo Cloud serving with your local devices and private mesh execution nodes.',
    placement: ['local-device', 'private-mesh', 'hanzo-cloud'],
    distributed: true,
    executionMode: 'hybrid-edge-cloud',
    publicArtifacts: 'edge-cached-public',
    discovery: 'managed-dns',
  },
]

const POLICY_BY_ID: Readonly<Record<DeploymentMode, DeploymentPolicyMeta>> = {
  'local-only': DEPLOYMENT_POLICY_META[0]!,
  'private-mesh': DEPLOYMENT_POLICY_META[1]!,
  'community-mesh': DEPLOYMENT_POLICY_META[2]!,
  'public-decentralized': DEPLOYMENT_POLICY_META[3]!,
  'hybrid-cloud': DEPLOYMENT_POLICY_META[4]!,
}

export interface DataSafetyPermission {
  key: 'public_artifacts' | 'private_records' | 'customer_data' | 'credentials'
  value: string
  summary: string
}

export function getDataSafetyPermissions(mode: DeploymentMode): readonly DataSafetyPermission[] {
  const policy = POLICY_BY_ID[mode]
  return [
    {
      key: 'public_artifacts',
      value: policy.publicArtifacts,
      summary: 'Signed UI bundles, public schemas, and immutable manifests only.',
    },
    {
      key: 'private_records',
      value: 'authorized-nodes-only',
      summary: 'Encrypted workspace records stay strictly on authorized owner nodes.',
    },
    {
      key: 'customer_data',
      value: 'owner-isolated-local-or-iam',
      summary: 'Customer databases stay isolated behind local storage or Hanzo IAM tenancy.',
    },
    {
      key: 'credentials',
      value: 'never-replicate',
      summary: 'API keys, tokens, signing keys, and KMS secrets never leave your device or vault.',
    },
  ]
}

function yamlScalar(value: string): string {
  if (/^[A-Za-z0-9._/@:-]+$/.test(value)) return value
  return JSON.stringify(value)
}

/**
 * Build the Universal Decentralized Application Manifest YAML for any of the 99
 * Hanzo apps. Pure and side-effect-free: prepares declarative policy text for
 * inspection and copying without publishing or exposing any local data.
 */
export function buildDeploymentManifestYaml(
  app: CatalogApp,
  mode: DeploymentMode = 'local-only',
  replicas: ReplicaCount = 3,
): string {
  const policy = POLICY_BY_ID[mode]
  const effectiveMinReplicas = policy.distributed ? replicas : 1
  const sourceList = app.source.length > 0 ? `[${app.source.map(yamlScalar).join(', ')}]` : '[]'
  const placementList = `[${policy.placement.join(', ')}]`

  const lines = [
    'application:',
    `  id: ${yamlScalar(app.id)}`,
    `  number: ${app.number}`,
    `  name: ${yamlScalar(app.name)}`,
    `  suite: ${yamlScalar(app.suite)}`,
    `  status: ${app.status}`,
    `  url: ${yamlScalar(app.appUrl)}`,
    `  site: ${yamlScalar(app.siteUrl)}`,
    'specification:',
    `  hip: ${yamlScalar(app.hip)}`,
    `  url: ${yamlScalar(app.hipUrl)}`,
    `  license: ${yamlScalar(app.license)}`,
    `  source: ${sourceList}`,
    'deployment:',
    `  policy: ${policy.id}`,
    `  placement: ${placementList}`,
    '  replicas:',
    `    minimum: ${effectiveMinReplicas}`,
    `  discovery: ${policy.discovery}`,
    'execution:',
    '  runtime: hanzod',
    `  mode: ${policy.executionMode}`,
    '  sandbox: deterministic-wasm-or-oci',
    '  health_check: /v1/health',
    'data:',
    `  public_artifacts: ${policy.publicArtifacts}`,
    '  private_records: authorized-nodes-only',
    '  customer_data: owner-isolated-local-or-iam',
    '  credentials: never-replicate',
    'intelligence:',
    '  router: https://api.hanzo.ai/v1',
    '  local_fallback: true',
    '  telemetry: opt-in-only',
    'governance:',
    '  owner_iam: hanzo.id',
    '  approval: explicit-owner-signature',
    '  audit_log: verifiable-append-only',
    'contributions:',
    '  co_scientist: true',
    `  evolution_lineage: https://hanzo.app/science/evolution/${app.id}`,
    `  tracking_issue: ${yamlScalar(app.issueUrl)}`,
    '  auto_enroll_nodes: false',
  ]
  return lines.join('\n')
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
  return false
}

function ModeIcon({ mode }: { mode: DeploymentMode }) {
  if (mode === 'local-only') return <Laptop size={14} aria-hidden />
  if (mode === 'private-mesh') return <Lock size={14} aria-hidden />
  if (mode === 'community-mesh') return <Users size={14} aria-hidden />
  if (mode === 'public-decentralized') return <Globe size={14} aria-hidden />
  return <Cloud size={14} aria-hidden />
}

export function PublishWithHanzoDialog({
  open,
  onOpenChange,
  app,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  app: CatalogApp | null
}) {
  const { t } = useI18n()
  const [mode, setMode] = useState<DeploymentMode>('local-only')
  const [replicas, setReplicas] = useState<ReplicaCount>(3)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) {
      setCopied(false)
      return
    }
    setMode('local-only')
    setReplicas(3)
    setCopied(false)
  }, [open, app?.id])

  const activePolicy = POLICY_BY_ID[mode]
  const permissions = useMemo(() => getDataSafetyPermissions(mode), [mode])
  const manifestYaml = useMemo(
    () => (app ? buildDeploymentManifestYaml(app, mode, replicas) : ''),
    [app, mode, replicas],
  )

  const handleCopy = useCallback(async () => {
    if (!manifestYaml) return
    const ok = await copyText(manifestYaml)
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    }
  }, [manifestYaml])

  if (!app) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        maxW={680}
        width="calc(100vw - 24px)"
        maxH="calc(100dvh - 32px)"
        overflowY="auto"
        overflowX="hidden"
        rounded="$6"
        gap="$4"
        data-slot="publish-dialog"
        data-publish-app={app.id}
        data-publish-mode={mode}
      >
        {/* Header */}
        <YStack gap="$2" minW={0}>
          <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
            <XStack items="center" gap="$2">
              <Network size={16} color="var(--foreground)" aria-hidden />
              <Text fontSize="$2" fontWeight="500" color="$soft">
                {t('Universal Deployment Policy')}
              </Text>
            </XStack>
            <XStack items="center" gap="$1.5" flexWrap="wrap">
              <Text fontFamily="$mono" fontSize="$1" color="$aside">
                #{app.number}
              </Text>
              <XStack
                px="$2"
                py="$0.5"
                rounded={999}
                bg={app.status === 'live' ? '$raised' : '$sunken'}
                borderWidth={1}
                borderColor="$edge"
                data-slot="publish-status"
              >
                <Text fontSize="$1" fontWeight="500" color={app.status === 'live' ? '$ink' : '$soft'}>
                  {app.status === 'live' ? t('Live') : t('Beta')}
                </Text>
              </XStack>
              <XStack
                px="$2"
                py="$0.5"
                rounded={999}
                bg="$raised"
                borderWidth={1}
                borderColor="$edge"
                data-slot="publish-hip"
              >
                <Text fontFamily="$mono" fontSize="$1" color="$ink">
                  {app.hip}
                </Text>
              </XStack>
            </XStack>
          </XStack>

          <XStack items="center" gap="$3" pt="$1" minW={0}>
            <CatalogAppIcon id={app.id} size={40} framed decorative />
            <YStack gap="$0.5" flex={1} minW={0}>
              <DialogTitle data-slot="publish-headline">
                {t('Publish with Hanzo')}
              </DialogTitle>
              <Text fontSize="$2" color="$soft" lineHeight="$3">
                {app.name} · {t(CATALOG_SUITE_HEADING[app.suite])} — {t(app.summary)}
              </Text>
            </YStack>
          </XStack>

          <XStack items="center" gap="$2" flexWrap="wrap" pt="$1">
            <Button
              size="xs"
              variant="outline"
              rounded="$3"
              borderColor="var(--border-strong)"
              onPress={() => window.open(app.hipUrl, '_blank', 'noopener,noreferrer')}
              data-slot="publish-explore-hip"
            >
              <XStack items="center" gap="$1">
                <Text fontSize="$1" color="$ink">
                  {t('Explore HIP')} ({app.hip})
                </Text>
                <ArrowUpRight size={12} aria-hidden />
              </XStack>
            </Button>
          </XStack>
        </YStack>

        {/* 5 Selectable Deployment Policies */}
        <YStack gap="$2" minW={0} data-slot="publish-modes">
          <Text fontSize="$2" fontWeight="600" color="$ink">
            {t('Deployment policy')}
          </Text>
          <XStack
            display="grid"
            gridTemplateColumns="repeat(2, minmax(0, 1fr))"
            $max-sm={{ gridTemplateColumns: 'minmax(0, 1fr)' }}
            gap="$2"
            minW={0}
          >
            {DEPLOYMENT_POLICY_META.map((item) => {
              const active = mode === item.id
              return (
                <YStack
                  key={item.id}
                  render="button"
                  aria-pressed={active}
                  data-slot={`publish-mode-${item.id}`}
                  data-selected={active ? 'true' : 'false'}
                  p="$3"
                  rounded="$4"
                  bg={active ? '$raised' : '$panel'}
                  borderWidth={1}
                  borderColor={active ? 'var(--foreground)' : '$edge'}
                  gap="$1"
                  cursor="pointer"
                  items="flex-start"
                  minW={0}
                  hoverStyle={{ bg: '$hover', borderColor: 'var(--border-strong)' }}
                  onClick={() => setMode(item.id)}
                >
                  <XStack items="center" justify="space-between" width="100%" gap="$2">
                    <XStack items="center" gap="$1.5" minW={0}>
                      <ModeIcon mode={item.id} />
                      <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                        {t(item.label)}
                      </Text>
                    </XStack>
                    {item.id === 'local-only' ? (
                      <XStack px="$1.5" py={1} rounded={999} bg="$sunken" borderWidth={1} borderColor="$edge">
                        <Text fontSize="$1" color="$aside">
                          {t('Default')}
                        </Text>
                      </XStack>
                    ) : null}
                  </XStack>
                  <Text fontSize="$1" color="$soft" lineHeight="$2" text="left">
                    {t(item.detail)}
                  </Text>
                </YStack>
              )
            })}
          </XStack>
        </YStack>

        {/* Replication Selector */}
        <YStack
          p="$3"
          rounded="$4"
          bg="$panel"
          borderWidth={1}
          borderColor="$edge"
          gap="$2"
          minW={0}
          data-slot="publish-replicas"
        >
          <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
            <Text fontSize="$2" fontWeight="600" color="$ink">
              {t('Replication')}
            </Text>
            <Text fontFamily="$mono" fontSize="$1" color="$aside" data-slot="publish-replicas-minimum">
              minimum: {activePolicy.distributed ? replicas : 1}
            </Text>
          </XStack>
          {activePolicy.distributed ? (
            <XStack items="center" gap="$2" flexWrap="wrap">
              {REPLICA_OPTIONS.map((count) => {
                const active = replicas === count
                return (
                  <Button
                    key={count}
                    size="xs"
                    variant={active ? 'secondary' : 'outline'}
                    rounded="$3"
                    borderColor={active ? 'var(--foreground)' : '$edge'}
                    aria-pressed={active}
                    data-slot={`publish-replicas-${count}`}
                    data-selected={active ? 'true' : 'false'}
                    onPress={() => setReplicas(count)}
                  >
                    <Text fontSize="$1" fontWeight={active ? '600' : '500'} color="$ink">
                      {t('{count} nodes', { count })}
                    </Text>
                  </Button>
                )
              })}
            </XStack>
          ) : (
            <Text fontSize="$1" color="$soft" lineHeight="$2" data-slot="publish-replicas-local-note">
              {t('Local only runs on a single device (minimum: 1). Select a mesh or cloud policy to replicate across 3, 5, or 9 nodes.')}
            </Text>
          )}
        </YStack>

        {/* Explicit 4-Permission Data-Safety Boundary */}
        <YStack
          p="$3.5"
          rounded="$4"
          bg="$panel"
          borderWidth={1}
          borderColor="$edge"
          gap="$2"
          minW={0}
          data-slot="publish-data-boundary"
        >
          <XStack items="center" gap="$1.5">
            <ShieldCheck size={15} color="var(--foreground)" aria-hidden />
            <Text fontSize="$2" fontWeight="600" color="$ink">
              {t('Data safety boundary (4 permissions)')}
            </Text>
          </XStack>
          <Text fontSize="$2" color="$ink" lineHeight="$3" data-slot="publish-safety-guarantee">
            {t('Publishing an application never publishes its private database, credentials, or customer information.')}
          </Text>
          <YStack gap="$1.5" pt="$1" minW={0}>
            {permissions.map((perm) => (
              <XStack
                key={perm.key}
                items="center"
                justify="space-between"
                gap="$2"
                flexWrap="wrap"
                px="$2.5"
                py="$1.5"
                rounded="$3"
                bg="$sunken"
                borderWidth={1}
                borderColor="$edge"
                data-slot={`publish-perm-${perm.key}`}
              >
                <Text fontFamily="$mono" fontSize="$1" fontWeight="600" color="$ink">
                  {perm.key}
                </Text>
                <Text fontFamily="$mono" fontSize="$1" color="$soft">
                  {perm.value}
                </Text>
              </XStack>
            ))}
          </YStack>
        </YStack>

        {/* Live Universal Decentralized Application Manifest YAML */}
        <YStack gap="$1.5" minW={0}>
          <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
            <Text fontSize="$2" fontWeight="600" color="$ink">
              {t('Universal Decentralized Application Manifest')}
            </Text>
            <Text fontFamily="$mono" fontSize="$1" color="$aside">
              hanzo.deploy.yaml
            </Text>
          </XStack>
          <YStack
            p="$3"
            rounded="$4"
            bg="$sunken"
            borderWidth={1}
            borderColor="$edge"
            maxH={240}
            overflowY="auto"
            overflowX="auto"
            minW={0}
          >
            <Text
              render="pre"
              m={0}
              fontFamily="$mono"
              fontSize="$1"
              lineHeight="$2"
              color="$ink"
              whiteSpace="pre-wrap"
              data-slot="publish-manifest-yaml"
            >
              {manifestYaml}
            </Text>
          </YStack>
        </YStack>

        {/* Copy Deployment Policy Action + Honest Disclosure */}
        <YStack gap="$2" pt="$2" borderTopWidth={1} borderColor="$edge" minW={0}>
          <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
            <Button
              size="sm"
              variant="primary"
              rounded="$3"
              onPress={() => void handleCopy()}
              data-slot="publish-copy-policy"
            >
              <XStack items="center" gap="$1.5">
                {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                <Text fontSize="$2" fontWeight="500">
                  {copied ? t('Copied deployment policy') : t('Copy deployment policy')}
                </Text>
              </XStack>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              rounded="$3"
              onPress={() => onOpenChange(false)}
              data-slot="publish-close"
            >
              {t('Done')}
            </Button>
          </XStack>
          <Text fontSize="$1" color="$aside" lineHeight="$2" data-slot="publish-disclosure">
            {t('Prepares a declarative deployment policy manifest; does not publish or expose local data automatically.')}
          </Text>
        </YStack>
      </DialogContent>
    </Dialog>
  )
}
