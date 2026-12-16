'use client'

/**
 * Consolidated Agentic Team & Infrastructure Overview panel for Home (Pulse).
 *
 * Calm by default: monochrome Zen surfaces when healthy; highlights ONLY what is
 * actively working, waiting on a decision, degraded, or alerting. Each slice reports
 * its own `loading | ready | error | unavailable | unauthenticated` state so a partial
 * API failure never hides healthy slices or fabricates `0`.
 */

import { useState, type ReactNode } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { Box, Text, View, XStack, YStack } from '@hanzo/ui'
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Hammer,
  RefreshCw,
  Server,
  ShieldAlert,
} from 'lucide-react'
import { CHOSEN, INK, Quiet, SOFT } from '../card'
import { go } from '../lib/host'
import { BAD } from '../lib/mix'
import {
  formatElapsed,
  useFleetOverview,
  type AgentRunStatus,
  type AgentSessionRun,
  type DeployStatus,
  type FleetOverviewHook,
  type SliceStatus,
} from '../lib/fleetOverview'

export interface FleetInfraPanelProps {
  onNavigate?: (href: string) => void
  /** Optional injected hook state for deterministic tests. */
  overview?: FleetOverviewHook
}

function formatUpdatedAt(ms: number | null, locale: string): string {
  if (!ms) return ''
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', second: '2-digit' })
}

function runStatusLabel(status: AgentRunStatus, t: (s: string) => string): string {
  switch (status) {
    case 'waiting_decision':
      return t('Waiting decision')
    case 'failed':
      return t('Failed')
    case 'working':
      return t('Working')
    default:
      return t('Idle')
  }
}

function deployStatusLabel(status: DeployStatus, t: (s: string) => string): string {
  switch (status) {
    case 'live':
      return t('Live')
    case 'building':
      return t('Building')
    case 'failed':
      return t('Failed')
    default:
      return t('Unknown')
  }
}

function SliceCard({
  slot,
  status,
  icon,
  title,
  meta,
  children,
}: {
  slot: string
  status: SliceStatus
  icon: ReactNode
  title: string
  meta?: ReactNode
  children: ReactNode
}) {
  return (
    <YStack
      data-slot={slot}
      data-slice-status={status}
      gap="$3"
      p="$4"
      rounded="$4"
      borderWidth={1}
      borderColor="$edge"
      bg="var(--surface-card)"
      minW={0}
      transition="quickest"
      hoverStyle={{ borderColor: 'var(--border-strong)' }}
    >
      <XStack items="center" justify="space-between" gap="$2">
        <XStack items="center" gap="$2" minW={0} flex={1}>
          <View
            width={24}
            height={24}
            rounded="$2"
            bg="$raised"
            display="flex"
            items="center"
            justify="center"
            shrink={0}
          >
            <Text display="flex" items="center" justify="center" color="var(--foreground)">
              {icon}
            </Text>
          </View>
          <Text fontSize="$3" fontWeight="600" color={INK} numberOfLines={1} flex={1} minW={0}>
            {title}
          </Text>
        </XStack>
        {meta}
      </XStack>
      {children}
    </YStack>
  )
}

function SliceError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  const { t } = useI18n()
  return (
    <YStack data-slot="fleet-slice-error" gap="$2">
      <Text fontSize="$2" color={BAD}>
        {message}
      </Text>
      <Box
        render={<button type="button" />}
        onClick={onRetry}
        display="inline-flex"
        items="center"
        self="flex-start"
        gap="$1.5"
        px="$2.5"
        py="$1"
        rounded="$2"
        borderWidth={1}
        borderColor="var(--border-strong)"
        bg="transparent"
        cursor="pointer"
        hoverStyle={{ bg: '$hover' }}
        focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
      >
        <RefreshCw size={11} aria-hidden />
        <Text fontSize="$1" fontWeight="500" color={INK}>
          {t('Retry')}
        </Text>
      </Box>
    </YStack>
  )
}

export function FleetInfraPanel({ onNavigate, overview }: FleetInfraPanelProps) {
  const { t, locale } = useI18n()
  const live = useFleetOverview()
  const state = overview ?? live
  const [drawerOpen, setDrawerOpen] = useState(false)

  const openHref = (href: string) => {
    if (/^https?:\/\//.test(href)) {
      if (typeof window !== 'undefined') window.open(href, '_blank', 'noopener,noreferrer')
      return
    }
    if (onNavigate) onNavigate(href)
    else go(href)
  }

  const { agenticTeam, infrastructure, surfaces, updatedAt } = state.snapshot
  const allUnauthenticated =
    agenticTeam.status === 'unauthenticated' &&
    infrastructure.status === 'unauthenticated' &&
    surfaces.status === 'unauthenticated'

  const updatedLabel = formatUpdatedAt(updatedAt, locale)

  const renderRunRow = (run: AgentSessionRun) => {
    const isFailed = run.status === 'failed'
    const isWaiting = run.status === 'waiting_decision'
    return (
      <Box
        key={`${run.source}:${run.id}`}
        render={<button type="button" />}
        data-slot="fleet-agent-run"
        data-run-status={run.status}
        aria-label={`${run.agentName}: ${run.summary}`}
        onClick={() => openHref(run.href)}
        display="flex"
        flexDirection="column"
        gap="$1"
        p="$2.5"
        rounded="$3"
        borderWidth={1}
        borderColor={isWaiting ? 'var(--border-strong)' : '$edge'}
        bg="$panel"
        cursor="pointer"
        width="100%"
        minW={0}
        transition="quickest"
        hoverStyle={{ bg: '$hover', borderColor: 'var(--border-strong)' }}
        focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
      >
        <XStack items="center" justify="space-between" gap="$2" width="100%" minW={0}>
          <XStack items="center" gap="$1.5" minW={0} flex={1}>
            <Text fontSize="$2" fontWeight="600" color={INK} numberOfLines={1}>
              {run.agentName}
            </Text>
            {run.org ? (
              <Text fontSize="$1" color={SOFT} numberOfLines={1}>
                {run.org}
              </Text>
            ) : null}
          </XStack>
          <XStack items="center" gap="$1.5" shrink={0}>
            <Text
              fontSize="$1"
              fontWeight={isWaiting || isFailed ? '600' : '500'}
              color={isFailed ? BAD : isWaiting ? INK : SOFT}
            >
              {runStatusLabel(run.status, t)}
            </Text>
            {run.startedAt ? (
              <Text fontSize="$1" color={SOFT}>
                {formatElapsed(run.startedAt)}
              </Text>
            ) : null}
          </XStack>
        </XStack>
        <Text fontSize="$2" color={SOFT} numberOfLines={1} text="start" width="100%">
          {run.summary}
        </Text>
      </Box>
    )
  }

  return (
    <YStack data-slot="fleet-infra-panel" gap="$3">
      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <XStack items="center" gap="$2">
          <Server size={15} color="var(--foreground)" aria-hidden />
          <Text fontSize="$4" fontWeight="600" color={INK}>
            {t('Agentic Team & Infrastructure')}
          </Text>
          {updatedLabel ? (
            <Text data-slot="fleet-updated-at" fontSize="$1" color={SOFT}>
              {t('Updated {time}', { time: updatedLabel })}
            </Text>
          ) : null}
        </XStack>

        <XStack items="center" gap="$2" flexWrap="wrap">
          <XStack
            items="center"
            gap="$1"
            p={2}
            rounded="$10"
            bg="var(--surface-card)"
            borderWidth={1}
            borderColor="$edge"
          >
            <Box
              render={<button type="button" />}
              data-slot="fleet-scope-all"
              aria-pressed={state.scope === 'all'}
              onClick={() => state.setScope('all')}
              display="inline-flex"
              items="center"
              justify="center"
              px="$2.5"
              py="$1"
              rounded="$10"
              borderWidth={0}
              bg={state.scope === 'all' ? CHOSEN : 'transparent'}
              cursor="pointer"
              hoverStyle={{ bg: state.scope === 'all' ? CHOSEN : '$hover' }}
              focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
            >
              <Text fontSize="$1" fontWeight={state.scope === 'all' ? '600' : '500'} color={state.scope === 'all' ? INK : SOFT}>
                {t('All orgs')}
              </Text>
            </Box>
            <Box
              render={<button type="button" />}
              data-slot="fleet-scope-org"
              aria-pressed={state.scope === 'org'}
              onClick={() => state.setScope('org')}
              display="inline-flex"
              items="center"
              justify="center"
              px="$2.5"
              py="$1"
              rounded="$10"
              borderWidth={0}
              bg={state.scope === 'org' ? CHOSEN : 'transparent'}
              cursor="pointer"
              hoverStyle={{ bg: state.scope === 'org' ? CHOSEN : '$hover' }}
              focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
            >
              <Text fontSize="$1" fontWeight={state.scope === 'org' ? '600' : '500'} color={state.scope === 'org' ? INK : SOFT}>
                {state.activeOrg || t('Current org')}
              </Text>
            </Box>
          </XStack>

          <Box
            render={<button type="button" disabled={state.refreshing} />}
            data-slot="fleet-refresh"
            aria-label={t('Refresh fleet overview')}
            onClick={state.refresh}
            display="inline-flex"
            items="center"
            gap="$1.5"
            px="$2.5"
            py="$1.5"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="var(--surface-card)"
            opacity={state.refreshing ? 0.6 : 1}
            cursor={state.refreshing ? 'default' : 'pointer'}
            hoverStyle={state.refreshing ? undefined : { bg: '$hover', borderColor: 'var(--border-strong)' }}
            focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
          >
            <RefreshCw size={12} aria-hidden />
            <Text fontSize="$1" fontWeight="500" color={INK}>
              {state.refreshing ? t('Refreshing…') : t('Refresh')}
            </Text>
          </Box>
        </XStack>
      </XStack>

      {allUnauthenticated ? (
        <YStack
          data-slot="fleet-unauthenticated"
          p="$4"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          bg="var(--surface-card)"
        >
          <Quiet>{t('Sign in to view your agentic team, cluster fleet, and live surfaces.')}</Quiet>
        </YStack>
      ) : (
        <View
          data-slot="fleet-slices-grid"
          display="grid"
          gridTemplateColumns="repeat(3, minmax(0, 1fr))"
          gap={12}
          $max-lg={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
          $max-sm={{ gridTemplateColumns: 'minmax(0, 1fr)' }}
        >
          {/* 1. Agentic Team */}
          <SliceCard
            slot="fleet-slice-agents"
            status={agenticTeam.status}
            icon={<Bot size={13} aria-hidden />}
            title={t('Agentic Team')}
            meta={
              agenticTeam.status === 'ready' && agenticTeam.data?.activeAgentsCount !== null && agenticTeam.data ? (
                <Text data-slot="fleet-active-agents-count" fontSize="$2" fontWeight="600" color={INK}>
                  {t('{count} active', { count: agenticTeam.data.activeAgentsCount })}
                </Text>
              ) : null
            }
          >
            {agenticTeam.status === 'loading' ? (
              <Quiet>{t('Loading agents and active runs…')}</Quiet>
            ) : agenticTeam.status === 'error' ? (
              <SliceError message={agenticTeam.error || t('Unable to load agentic team.')} onRetry={state.refresh} />
            ) : agenticTeam.status === 'unauthenticated' ? (
              <Quiet>{t('Sign in to view active agents.')}</Quiet>
            ) : agenticTeam.status === 'unavailable' || !agenticTeam.data ? (
              <Quiet>{t('Agent telemetry unavailable.')}</Quiet>
            ) : (
              <YStack gap="$2">
                <XStack items="center" justify="space-between" gap="$2">
                  <Text fontSize="$2" color={SOFT}>
                    {agenticTeam.data.totalAgentsCount !== null
                      ? t('{active} of {total} provisioned', {
                          active: agenticTeam.data.activeAgentsCount ?? 0,
                          total: agenticTeam.data.totalAgentsCount,
                        })
                      : t('Agents unavailable')}
                  </Text>
                  <Text fontSize="$2" color={agenticTeam.data.activeRuns.length > 0 ? INK : SOFT}>
                    {t('{count} running', { count: agenticTeam.data.activeRuns.length })}
                  </Text>
                </XStack>

                {agenticTeam.partialError ? (
                  <Text fontSize="$1" color={BAD}>
                    {agenticTeam.partialError}
                  </Text>
                ) : null}

                {agenticTeam.data.activeRuns.length === 0 ? (
                  <Quiet>{t('All quiet — no active agent sessions right now.')}</Quiet>
                ) : (
                  <YStack gap="$1.5">
                    {agenticTeam.data.activeRuns.slice(0, 4).map(renderRunRow)}
                  </YStack>
                )}
              </YStack>
            )}
          </SliceCard>

          {/* 2. Infrastructure & Cluster Fleet */}
          <SliceCard
            slot="fleet-slice-infra"
            status={infrastructure.status}
            icon={<Server size={13} aria-hidden />}
            title={t('Cluster Fleet')}
            meta={
              infrastructure.status === 'ready' && infrastructure.data && infrastructure.data.totalUnits > 0 ? (
                <Text
                  data-slot="fleet-infra-ratio"
                  fontSize="$2"
                  fontWeight="600"
                  color={infrastructure.data.allHealthy ? SOFT : BAD}
                >
                  {`${infrastructure.data.healthyTotal}/${infrastructure.data.totalUnits}`}
                </Text>
              ) : null
            }
          >
            {infrastructure.status === 'loading' ? (
              <Quiet>{t('Checking cluster nodes and core services…')}</Quiet>
            ) : infrastructure.status === 'error' ? (
              <SliceError
                message={infrastructure.error || t('Unable to read platform health.')}
                onRetry={state.refresh}
              />
            ) : infrastructure.status === 'unauthenticated' ? (
              <Quiet>{t('Sign in to view cluster fleet health.')}</Quiet>
            ) : infrastructure.status === 'unavailable' || !infrastructure.data ? (
              <Quiet>{t('Cluster health telemetry unavailable.')}</Quiet>
            ) : (
              <YStack gap="$2">
                {infrastructure.data.totalUnits > 0 ? (
                  <XStack items="center" gap="$2.5" flexWrap="wrap">
                    {infrastructure.data.totalNodes > 0 ? (
                      <Text fontSize="$2" color={SOFT}>
                        {t('{healthy}/{total} nodes', {
                          healthy: infrastructure.data.healthyNodes,
                          total: infrastructure.data.totalNodes,
                        })}
                      </Text>
                    ) : null}
                    {infrastructure.data.totalServices > 0 ? (
                      <Text fontSize="$2" color={SOFT}>
                        {t('{healthy}/{total} services', {
                          healthy: infrastructure.data.healthyServices,
                          total: infrastructure.data.totalServices,
                        })}
                      </Text>
                    ) : null}
                  </XStack>
                ) : null}

                {infrastructure.partialError ? (
                  <Text fontSize="$1" color={BAD}>
                    {infrastructure.partialError}
                  </Text>
                ) : null}

                {infrastructure.data.allHealthy ? (
                  <YStack data-slot="fleet-infra-healthy" gap="$1">
                    {infrastructure.data.totalUnits === 0 && infrastructure.data.builds.length === 0 ? (
                      <Quiet>{t('No cluster nodes or builds reported.')}</Quiet>
                    ) : (
                      <Quiet>{t('All nodes and core services nominal.')}</Quiet>
                    )}
                    {infrastructure.data.runningBuilds.length > 0 ? (
                      <Text fontSize="$1" color={SOFT}>
                        {t('{count} Factory build(s) running', { count: infrastructure.data.runningBuilds.length })}
                      </Text>
                    ) : null}
                  </YStack>
                ) : (
                  <YStack data-slot="fleet-infra-degraded" gap="$1.5">
                    {infrastructure.data.degradedNodes.map((node) => (
                      <XStack
                        key={`node:${node.id}`}
                        data-slot="fleet-degraded-node"
                        items="center"
                        justify="space-between"
                        gap="$2"
                        px="$2.5"
                        py="$1.5"
                        rounded="$2"
                        borderWidth={1}
                        borderColor="var(--border-strong)"
                        bg="$panel"
                      >
                        <XStack items="center" gap="$1.5" minW={0} flex={1}>
                          <AlertTriangle size={12} color="var(--destructive)" aria-hidden />
                          <Text fontSize="$2" fontWeight="600" color={INK} numberOfLines={1}>
                            {node.name}
                          </Text>
                          {node.detail ? (
                            <Text fontSize="$1" color={SOFT} numberOfLines={1}>
                              {node.detail}
                            </Text>
                          ) : null}
                        </XStack>
                        <Text fontSize="$1" fontWeight="600" color={BAD}>
                          {node.health}
                        </Text>
                      </XStack>
                    ))}

                    {infrastructure.data.degradedServices.map((svc) => (
                      <XStack
                        key={`svc:${svc.id}`}
                        data-slot="fleet-degraded-service"
                        items="center"
                        justify="space-between"
                        gap="$2"
                        px="$2.5"
                        py="$1.5"
                        rounded="$2"
                        borderWidth={1}
                        borderColor="var(--border-strong)"
                        bg="$panel"
                      >
                        <XStack items="center" gap="$1.5" minW={0} flex={1}>
                          <AlertTriangle size={12} color="var(--destructive)" aria-hidden />
                          <Text fontSize="$2" fontWeight="600" color={INK} numberOfLines={1}>
                            {svc.name}
                          </Text>
                          {svc.detail ? (
                            <Text fontSize="$1" color={SOFT} numberOfLines={1}>
                              {svc.detail}
                            </Text>
                          ) : null}
                        </XStack>
                        <Text fontSize="$1" fontWeight="600" color={BAD}>
                          {svc.health}
                        </Text>
                      </XStack>
                    ))}

                    {[...infrastructure.data.failedBuilds, ...infrastructure.data.queuedBuilds]
                      .slice(0, 3)
                      .map((build) => (
                        <Box
                          key={`build:${build.id}`}
                          render={<button type="button" />}
                          data-slot="fleet-attention-build"
                          onClick={() => openHref(build.href)}
                          display="flex"
                          items="center"
                          justify="space-between"
                          gap="$2"
                          px="$2.5"
                          py="$1.5"
                          rounded="$2"
                          borderWidth={1}
                          borderColor="$edge"
                          bg="$panel"
                          cursor="pointer"
                          width="100%"
                          hoverStyle={{ bg: '$hover', borderColor: 'var(--border-strong)' }}
                        >
                          <XStack items="center" gap="$1.5" minW={0} flex={1}>
                            <Hammer size={12} color="var(--foreground)" aria-hidden />
                            <Text fontSize="$2" fontWeight="500" color={INK} numberOfLines={1}>
                              {build.name}
                            </Text>
                          </XStack>
                          <Text
                            fontSize="$1"
                            fontWeight="600"
                            color={build.status === 'failed' ? BAD : SOFT}
                          >
                            {build.status === 'failed' ? t('Build failed') : t('Queued')}
                          </Text>
                        </Box>
                      ))}
                  </YStack>
                )}
              </YStack>
            )}
          </SliceCard>

          {/* 3. Live Surfaces & Alerts */}
          <SliceCard
            slot="fleet-slice-surfaces"
            status={surfaces.status}
            icon={<Globe size={13} aria-hidden />}
            title={t('Surfaces & Alerts')}
            meta={
              surfaces.status === 'ready' && surfaces.data ? (
                <Box
                  render={<button type="button" />}
                  data-slot="fleet-surfaces-toggle"
                  aria-expanded={drawerOpen}
                  aria-label={drawerOpen ? t('Collapse surfaces and alerts') : t('Expand surfaces and alerts')}
                  onClick={() => setDrawerOpen((v) => !v)}
                  display="inline-flex"
                  items="center"
                  gap="$1"
                  px="$2"
                  py="$1"
                  rounded="$2"
                  borderWidth={0}
                  bg="transparent"
                  cursor="pointer"
                  hoverStyle={{ bg: '$hover' }}
                  focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
                >
                  <Text fontSize="$1" color={SOFT}>
                    {drawerOpen ? t('Hide') : t('Inspect')}
                  </Text>
                  {drawerOpen ? <ChevronUp size={12} aria-hidden /> : <ChevronDown size={12} aria-hidden />}
                </Box>
              ) : null
            }
          >
            {surfaces.status === 'loading' ? (
              <Quiet>{t('Checking deployed apps and Sentinel alerts…')}</Quiet>
            ) : surfaces.status === 'error' ? (
              <SliceError
                message={surfaces.error || t('Unable to load live surfaces and alerts.')}
                onRetry={state.refresh}
              />
            ) : surfaces.status === 'unauthenticated' ? (
              <Quiet>{t('Sign in to view deployed surfaces and alerts.')}</Quiet>
            ) : surfaces.status === 'unavailable' || !surfaces.data ? (
              <Quiet>{t('Sites and Sentinel telemetry unavailable.')}</Quiet>
            ) : (
              <YStack gap="$2">
                <XStack gap="$2">
                  <Box
                    render={<button type="button" />}
                    data-slot="fleet-sites-summary"
                    onClick={() => setDrawerOpen((v) => !v)}
                    display="flex"
                    flexDirection="column"
                    items="flex-start"
                    gap="$0.5"
                    flex={1}
                    minW={0}
                    p="$2.5"
                    rounded="$3"
                    borderWidth={1}
                    borderColor="$edge"
                    bg="$panel"
                    cursor="pointer"
                    hoverStyle={{ bg: '$hover', borderColor: 'var(--border-strong)' }}
                  >
                    <Text fontSize="$1" color={SOFT}>
                      {t('Deployed sites')}
                    </Text>
                    <Text fontSize="$5" fontWeight="600" color={INK}>
                      {surfaces.data.sitesCount === null ? t('—') : String(surfaces.data.sitesCount)}
                    </Text>
                    <Text fontSize="$1" color={SOFT} numberOfLines={1}>
                      {surfaces.data.sites[0]
                        ? `${surfaces.data.sites[0].name} · ${deployStatusLabel(surfaces.data.sites[0].deployStatus, t)}`
                        : surfaces.data.sitesCount === null
                          ? t('Unavailable')
                          : t('None deployed')}
                    </Text>
                  </Box>

                  <Box
                    render={<button type="button" />}
                    data-slot="fleet-alerts-summary"
                    onClick={() => setDrawerOpen((v) => !v)}
                    display="flex"
                    flexDirection="column"
                    items="flex-start"
                    gap="$0.5"
                    flex={1}
                    minW={0}
                    p="$2.5"
                    rounded="$3"
                    borderWidth={1}
                    borderColor={
                      surfaces.data.openAlertsCount && surfaces.data.openAlertsCount > 0
                        ? 'var(--border-strong)'
                        : '$edge'
                    }
                    bg="$panel"
                    cursor="pointer"
                    hoverStyle={{ bg: '$hover', borderColor: 'var(--border-strong)' }}
                  >
                    <XStack items="center" gap="$1">
                      <ShieldAlert size={11} color="var(--foreground)" aria-hidden />
                      <Text fontSize="$1" color={SOFT}>
                        {t('Sentinel alerts')}
                      </Text>
                    </XStack>
                    <Text
                      fontSize="$5"
                      fontWeight="600"
                      color={
                        surfaces.data.openAlertsCount && surfaces.data.openAlertsCount > 0 ? BAD : INK
                      }
                    >
                      {surfaces.data.openAlertsCount === null ? t('—') : String(surfaces.data.openAlertsCount)}
                    </Text>
                    <Text fontSize="$1" color={SOFT} numberOfLines={1}>
                      {surfaces.data.openAlertsCount === null
                        ? t('Unavailable')
                        : surfaces.data.openAlertsCount === 0
                          ? t('No open errors')
                          : t('Click to inspect')}
                    </Text>
                  </Box>
                </XStack>

                {surfaces.partialError ? (
                  <Text fontSize="$1" color={BAD}>
                    {surfaces.partialError}
                  </Text>
                ) : null}

                {drawerOpen ? (
                  <YStack
                    data-slot="fleet-surfaces-drawer"
                    gap="$2"
                    pt="$2"
                    borderTopWidth={1}
                    borderColor="$edge"
                  >
                    {surfaces.data.sites.length > 0 ? (
                      <YStack gap="$1">
                        <Text fontSize="$1" fontWeight="600" color={SOFT}>
                          {t('Live deployments')}
                        </Text>
                        {surfaces.data.sites.slice(0, 5).map((siteItem) => (
                          <Box
                            key={siteItem.id}
                            render={<button type="button" />}
                            data-slot="fleet-site-item"
                            onClick={() => openHref(siteItem.href)}
                            display="flex"
                            items="center"
                            justify="space-between"
                            gap="$2"
                            px="$2"
                            py="$1.5"
                            rounded="$2"
                            borderWidth={0}
                            bg="transparent"
                            cursor="pointer"
                            width="100%"
                            hoverStyle={{ bg: '$hover' }}
                          >
                            <Text fontSize="$2" color={INK} numberOfLines={1} flex={1} text="start">
                              {siteItem.name}
                            </Text>
                            <XStack items="center" gap="$1" shrink={0}>
                              <Text
                                fontSize="$1"
                                color={siteItem.deployStatus === 'failed' ? BAD : SOFT}
                              >
                                {deployStatusLabel(siteItem.deployStatus, t)}
                              </Text>
                              <ExternalLink size={11} aria-hidden />
                            </XStack>
                          </Box>
                        ))}
                      </YStack>
                    ) : null}

                    {surfaces.data.sentinelProjects.length > 0 ? (
                      <YStack gap="$1">
                        <Text fontSize="$1" fontWeight="600" color={SOFT}>
                          {t('Sentinel projects')}
                        </Text>
                        {surfaces.data.sentinelProjects.slice(0, 5).map((proj) => (
                          <Box
                            key={proj.id}
                            render={<button type="button" />}
                            data-slot="fleet-sentinel-item"
                            onClick={() => openHref(proj.href)}
                            display="flex"
                            items="center"
                            justify="space-between"
                            gap="$2"
                            px="$2"
                            py="$1.5"
                            rounded="$2"
                            borderWidth={0}
                            bg="transparent"
                            cursor="pointer"
                            width="100%"
                            hoverStyle={{ bg: '$hover' }}
                          >
                            <Text fontSize="$2" color={INK} numberOfLines={1} flex={1} text="start">
                              {proj.name}
                            </Text>
                            <Text
                              fontSize="$1"
                              fontWeight={proj.openAlerts > 0 ? '600' : '400'}
                              color={proj.openAlerts > 0 ? BAD : SOFT}
                            >
                              {t('{count} open', { count: proj.openAlerts })}
                            </Text>
                          </Box>
                        ))}
                      </YStack>
                    ) : null}

                    {surfaces.data.sites.length === 0 && surfaces.data.sentinelProjects.length === 0 ? (
                      <Quiet>{t('No deployed sites or Sentinel projects found.')}</Quiet>
                    ) : null}
                  </YStack>
                ) : null}
              </YStack>
            )}
          </SliceCard>
        </View>
      )}
    </YStack>
  )
}
