'use client'

import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Input, Separator, Spinner, Text } from '@hanzo/ui'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Layers,
  Pin,
  PinOff,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react'
import { dispatchResearchActivities } from './api'
import {
  buildComparisonRows,
  buildDatasetCoverage,
  buildModelZoo,
  buildToolingPareto,
  buildWeightSyncMatrix,
  collectAxes,
  compatibleMachinesForFormat,
  discoverLiveFacets,
  discoverSubDomains,
  DOMAIN_GROUPS,
  formatCompactRows,
  formatCompactTokens,
  formatSchemaBytes,
  formatWallSeconds,
  MAX_AXES_PER_PAGE,
  MAX_PINNED_OVERLAYS,
  MODEL_FAMILY_LABELS,
  placeParetoLabels,
  TRUTH_TIER_LABELS,
  type ComparisonAxisRow,
  type DomainGroupId,
  type ModelFamilyFilter,
  type ModelZooEntry,
  type ParetoCostMetric,
  type ToolingParetoPoint,
  type ToolingParetoResult,
  type TruthFilter,
  type TruthTier,
  type WeightFormat,
  type WeightSyncCell,
  type WeightSyncRow,
} from './modelZoo'
import type { LinkedMachine, RunRecord, ServedModelInventoryItem, WorkflowActivity } from './types'

const SERIES_COLORS = [
  'var(--art-tide)',
  'var(--art-ember)',
  'var(--state-success)',
  'var(--state-warning)',
] as const

const SERIES_DASHES = ['', '5 3', '2 2', '8 3 2 3'] as const

const RADAR_RINGS = [20, 40, 60, 80, 100] as const

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  return `${Number.isInteger(v) ? String(v) : v.toFixed(1)}%`
}

function fmtDelta(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  const sign = v > 0 ? '+' : ''
  return `${sign}${v.toFixed(1)} pp`
}

function truthBadgeColor(tier: TruthTier): 'var(--state-success)' | 'var(--art-tide)' | 'var(--state-warning)' {
  if (tier === 'qualified_verified') return 'var(--state-success)'
  if (tier === 'candidate_consistent') return 'var(--art-tide)'
  return 'var(--state-warning)'
}

function syncStatusDotColor(
  status: WeightSyncCell['status'],
): 'var(--state-success)' | 'var(--state-warning)' | 'var(--state-error)' | 'var(--art-ash)' {
  switch (status) {
    case 'synced_evaluated':
      return 'var(--state-success)'
    case 'served_pending_eval':
      return 'var(--state-warning)'
    case 'quant_pending_stale':
      return 'var(--state-error)'
    case 'not_built':
      return 'var(--art-ash)'
  }
}

function RadarChart({
  rows,
  overlays,
  hiddenKeys,
  ariaLabel,
}: {
  rows: readonly ComparisonAxisRow[]
  overlays: readonly ModelZooEntry[]
  hiddenKeys: ReadonlySet<string>
  ariaLabel: string
}) {
  const cx = 230
  const cy = 180
  const maxR = 114
  const n = rows.length

  const point = (index: number, pct: number): [number, number] => {
    const angle = (Math.PI * 2 * index) / n - Math.PI / 2
    const r = (maxR * Math.max(0, Math.min(100, pct))) / 100
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)]
  }

  const labelPoint = (index: number, offset: number): [number, number] => {
    const angle = (Math.PI * 2 * index) / n - Math.PI / 2
    const r = maxR + offset
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)]
  }

  const anchorFor = (index: number): 'start' | 'middle' | 'end' => {
    const angle = (Math.PI * 2 * index) / n - Math.PI / 2
    const cos = Math.cos(angle)
    if (Math.abs(cos) < 0.18) return 'middle'
    return cos > 0 ? 'start' : 'end'
  }

  return (
    <YStack width="100%" maxW={480} self="center" data-slot="models-radar-svg">
      <svg viewBox="0 0 460 360" width="100%" color="var(--ink, currentColor)" role="img" aria-label={ariaLabel}>
        {/* Concentric 20/40/60/80/100 score rings */}
        {RADAR_RINGS.map((ring) => {
          const pts = rows.map((_, i) => point(i, ring).map((v) => v.toFixed(1)).join(',')).join(' ')
          const [, ry] = point(0, ring)
          return (
            <g key={ring}>
              <polygon
                points={pts}
                fill="none"
                stroke="currentColor"
                strokeOpacity={ring === 100 ? 0.24 : 0.14}
                strokeWidth={ring === 100 ? 1.2 : 1}
              />
              <text
                x={cx + 4}
                y={ry + 3}
                fontSize={9}
                fill="currentColor"
                fillOpacity={0.45}
                textAnchor="start"
              >
                {ring}
              </text>
            </g>
          )
        })}

        {/* Radial spokes & non-overlapping labels with compact dataset row count */}
        {rows.map((row, i) => {
          const [sx, sy] = point(i, 100)
          const [lx, ly] = labelPoint(i, 22)
          const anchor = anchorFor(i)
          return (
            <g key={row.axis}>
              <title>
                {row.axis}
                {row.coverage ? ` · ${row.coverage.rows.toLocaleString('en-US')} training rows` : ''}
              </title>
              <line x1={cx} y1={cy} x2={sx} y2={sy} stroke="currentColor" strokeOpacity={0.16} strokeWidth={1} />
              <text
                x={lx}
                y={ly}
                textAnchor={anchor}
                dy={row.coverage ? '-0.1em' : '0.35em'}
                fill="currentColor"
                fontSize={10.5}
                fontWeight={500}
              >
                {row.shortLabel}
              </text>
              {row.coverage ? (
                <text
                  x={lx}
                  y={ly + 11}
                  textAnchor={anchor}
                  fill="currentColor"
                  fillOpacity={0.55}
                  fontSize={8.5}
                >
                  {formatCompactRows(row.coverage.rows)}
                </text>
              ) : null}
            </g>
          )
        })}

        {/* Up to 4 overlay series (draw back-to-front so primary stays sharpest) */}
        {[...overlays]
          .map((entry, idx) => ({ entry, idx }))
          .reverse()
          .map(({ entry, idx }) => {
            if (hiddenKeys.has(entry.key)) return null
            const stroke = SERIES_COLORS[idx % SERIES_COLORS.length]!
            const dash = SERIES_DASHES[idx % SERIES_DASHES.length]!
            const definedPoints: Array<{ i: number; x: number; y: number; score: number }> = []
            for (let i = 0; i < rows.length; i++) {
              const score = rows[i]?.cells[idx]?.score
              if (typeof score === 'number' && Number.isFinite(score)) {
                const [x, y] = point(i, score)
                definedPoints.push({ i, x, y, score })
              }
            }
            if (definedPoints.length === 0) return null
            const polygonPoints = definedPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
            return (
              <g key={entry.key} data-slot={`radar-series-${idx}`}>
                {definedPoints.length >= 3 ? (
                  <polygon
                    points={polygonPoints}
                    fill={stroke}
                    fillOpacity={idx === 0 ? 0.14 : 0.08}
                    stroke={stroke}
                    strokeWidth={idx === 0 ? 2.2 : 1.75}
                    strokeDasharray={dash || undefined}
                  />
                ) : definedPoints.length === 2 ? (
                  <polyline
                    points={polygonPoints}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={2}
                    strokeDasharray={dash || undefined}
                  />
                ) : null}
                {definedPoints.map((p) => (
                  <circle key={p.i} cx={p.x} cy={p.y} r={idx === 0 ? 3.4 : 2.8} fill={stroke}>
                    <title>{`${entry.shortLabel}: ${p.score.toFixed(1)}%`}</title>
                  </circle>
                ))}
              </g>
            )
          })}
      </svg>
    </YStack>
  )
}

function ToolingParetoChart({
  pareto,
  metric,
  onMetricChange,
}: {
  pareto: ToolingParetoResult
  metric: ParetoCostMetric
  onMetricChange: (m: ParetoCostMetric) => void
}) {
  const { t } = useI18n()

  const activeMetric: ParetoCostMetric =
    metric === 'tokens'
      ? pareto.hasTokens
        ? 'tokens'
        : 'wall_s'
      : pareto.hasWall
        ? 'wall_s'
        : 'tokens'

  const plotted = useMemo(
    () =>
      pareto.points.filter((p) =>
        activeMetric === 'tokens' ? p.tokensPerSolved !== null : p.wallSPerSolved !== null,
      ),
    [pareto.points, activeMetric],
  )

  const frontier = activeMetric === 'tokens' ? pareto.tokensFrontier : pareto.wallFrontier
  const isOptimal = (p: ToolingParetoPoint) => (activeMetric === 'tokens' ? p.paretoTokens : p.paretoWall)
  const costOf = (p: ToolingParetoPoint) =>
    activeMetric === 'tokens' ? p.tokensPerSolved! : p.wallSPerSolved!
  const formatCost = (v: number) =>
    activeMetric === 'tokens' ? formatCompactTokens(v) : formatWallSeconds(v)

  const svgW = 560
  const svgH = 300
  const padL = 56
  const padR = 24
  const padT = 20
  const padB = 42
  const plotW = svgW - padL - padR
  const plotH = svgH - padT - padB

  const geometry = useMemo(() => {
    if (plotted.length === 0) return null
    const xs = plotted.map((p) => costOf(p))
    const ys = plotted.map((p) => p.passAt1Pct)

    const rawXMin = Math.min(...xs)
    const rawXMax = Math.max(...xs)
    const xSpan = rawXMax - rawXMin
    const xMin = xSpan > 0 ? Math.max(0, rawXMin - xSpan * 0.12) : Math.max(0, rawXMin * 0.75)
    const xMax = xSpan > 0 ? rawXMax + xSpan * 0.14 : Math.max(1, rawXMax * 1.25)

    const rawYMin = Math.min(...ys)
    const rawYMax = Math.max(...ys)
    const yMin = Math.max(0, Math.floor((rawYMin - 8) / 10) * 10)
    const yMax = Math.min(100, Math.max(yMin + 20, Math.ceil((rawYMax + 6) / 10) * 10))

    const toX = (val: number) => padL + ((val - xMin) / Math.max(1e-9, xMax - xMin)) * plotW
    const toY = (val: number) => padT + plotH - ((val - yMin) / Math.max(1e-9, yMax - yMin)) * plotH

    const xTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
      const value = xMin + (xMax - xMin) * frac
      return { value, x: toX(value) }
    })
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
      const value = Math.round(yMin + (yMax - yMin) * frac)
      return { value, y: toY(value) }
    })

    const markers = plotted.map((p) => ({
      point: p,
      cx: toX(costOf(p)),
      cy: toY(p.passAt1Pct),
      optimal: isOptimal(p),
    }))

    const labels = placeParetoLabels(
      markers.map((m) => ({
        id: m.point.id,
        cx: m.cx,
        cy: m.cy,
        text: m.point.shortLabel,
        priority: m.optimal ? 0 : 1,
      })),
      { left: padL, right: svgW - padR, top: padT, bottom: svgH - padB },
    )
    const labelById = new Map(labels.map((l) => [l.id, l]))

    const frontierLine = frontier
      .map((p) => `${toX(costOf(p)).toFixed(1)},${toY(p.passAt1Pct).toFixed(1)}`)
      .join(' ')

    return { xTicks, yTicks, markers, labelById, frontierLine }
  }, [plotted, frontier, activeMetric])

  const xAxisTitle = activeMetric === 'tokens' ? t('tokens / solved') : t('wall_s / solved')

  return (
    <YStack
      data-slot="models-tooling-pareto"
      p="$4"
      rounded="$4"
      borderWidth={1}
      borderColor="$edge"
      bg="$panel"
      gap="$3.5"
      minW={0}
      maxW="100%"
    >
      <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2" minW={0} maxW="100%">
        <YStack gap={2} flex={1} flexBasis={220} minW={0} maxW="100%">
          <XStack items="center" gap="$1.5">
            <TrendingUp size={15} color="var(--state-success)" aria-hidden />
            <Text fontSize="$3" fontWeight="600" color="$ink">
              {t('Tooling Efficiency Pareto')}
            </Text>
          </XStack>
          <Text fontSize="$1" color="$quiet" fontFamily="$mono">
            {pareto.points.length > 0
              ? t('{profiles} profiles · {optimal} Pareto-optimal · pass@1 vs {axis}', {
                  profiles: plotted.length,
                  optimal: frontier.length,
                  axis: activeMetric === 'tokens' ? 'tokens/solved' : 'wall_s/solved',
                })
              : t('Live pass@1 vs tokens/solved & wall_s/solved frontier from /v1/research/runs')}
          </Text>
        </YStack>

        {pareto.points.length > 0 ? (
          <XStack
            data-slot="pareto-axis-toggle"
            role="group"
            aria-label={t('Pareto cost axis')}
            p={2}
            rounded="$3"
            bg="$sunken"
            borderWidth={1}
            borderColor="$edge"
            gap={2}
            flexWrap="wrap"
            maxW="100%"
          >
            <Button
              size="xs"
              variant={activeMetric === 'tokens' ? 'secondary' : 'ghost'}
              disabled={!pareto.hasTokens}
              aria-pressed={activeMetric === 'tokens'}
              data-slot="pareto-axis-tokens"
              onPress={() => onMetricChange('tokens')}
            >
              tokens/solved
            </Button>
            <Button
              size="xs"
              variant={activeMetric === 'wall_s' ? 'secondary' : 'ghost'}
              disabled={!pareto.hasWall}
              aria-pressed={activeMetric === 'wall_s'}
              data-slot="pareto-axis-wall"
              onPress={() => onMetricChange('wall_s')}
            >
              wall_s/solved
            </Button>
          </XStack>
        ) : null}
      </XStack>

      {pareto.points.length === 0 ? (
        <YStack
          data-slot="tooling-pareto-empty"
          p="$5"
          rounded="$3"
          bg="$sunken"
          borderWidth={1}
          borderColor="$edge"
          items="center"
          gap="$1.5"
        >
          <Text fontSize="$2" fontWeight="600" color="$ink" text="center">
            {t('No tooling-ablation runs recorded yet')}
          </Text>
          <Text fontSize="$1" color="$quiet" text="center" maxW={480}>
            {t(
              'Live runs from /v1/research/runs carrying pass@1 with tokens_per_solved / total_tokens or wall_s_per_solved / total_wall_s appear here automatically.',
            )}
          </Text>
        </YStack>
      ) : (
        <YStack gap="$3.5" minW={0} maxW="100%">
          {/* Responsive SVG Pareto Scatter */}
          {geometry ? (
            <YStack width="100%" maxW={680} self="center" gap="$1.5" data-slot="tooling-pareto-svg">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                width="100%"
                color="var(--ink, currentColor)"
                role="img"
                aria-label={t('Tooling efficiency Pareto scatter plotting pass@1 percent against {axis}', {
                  axis: xAxisTitle,
                })}
              >
                {/* Horizontal gridlines + Y ticks (pass@1 %) */}
                {geometry.yTicks.map((tk) => (
                  <g key={`y-${tk.value}`}>
                    <line
                      x1={padL}
                      y1={tk.y}
                      x2={svgW - padR}
                      y2={tk.y}
                      stroke="currentColor"
                      strokeOpacity={0.12}
                      strokeWidth={1}
                    />
                    <text
                      x={padL - 8}
                      y={tk.y + 3}
                      textAnchor="end"
                      fontSize={9.5}
                      fill="currentColor"
                      fillOpacity={0.55}
                    >
                      {`${tk.value}%`}
                    </text>
                  </g>
                ))}

                {/* Vertical gridlines + X ticks (cost) */}
                {geometry.xTicks.map((tk, idx) => (
                  <g key={`x-${idx}`}>
                    <line
                      x1={tk.x}
                      y1={padT}
                      x2={tk.x}
                      y2={svgH - padB}
                      stroke="currentColor"
                      strokeOpacity={0.1}
                      strokeWidth={1}
                    />
                    <text
                      x={tk.x}
                      y={svgH - padB + 15}
                      textAnchor="middle"
                      fontSize={9.5}
                      fill="currentColor"
                      fillOpacity={0.55}
                    >
                      {formatCost(tk.value)}
                    </text>
                  </g>
                ))}

                {/* Axes border */}
                <line
                  x1={padL}
                  y1={padT}
                  x2={padL}
                  y2={svgH - padB}
                  stroke="currentColor"
                  strokeOpacity={0.28}
                  strokeWidth={1}
                />
                <line
                  x1={padL}
                  y1={svgH - padB}
                  x2={svgW - padR}
                  y2={svgH - padB}
                  stroke="currentColor"
                  strokeOpacity={0.28}
                  strokeWidth={1}
                />

                {/* Axis titles */}
                <text
                  x={padL + plotW / 2}
                  y={svgH - 8}
                  textAnchor="middle"
                  fontSize={10}
                  fill="currentColor"
                  fillOpacity={0.65}
                >
                  {xAxisTitle}
                </text>
                <text
                  x={14}
                  y={padT + plotH / 2}
                  textAnchor="middle"
                  fontSize={10}
                  fill="currentColor"
                  fillOpacity={0.65}
                  transform={`rotate(-90 14 ${padT + plotH / 2})`}
                >
                  pass@1 (%)
                </text>

                {/* Pareto frontier polyline (non-dominated envelope) */}
                {frontier.length >= 2 ? (
                  <polyline
                    data-slot="pareto-frontier-line"
                    points={geometry.frontierLine}
                    fill="none"
                    stroke="var(--state-success)"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    strokeOpacity={0.85}
                  />
                ) : null}

                {/* Scatter points (dominated first, Pareto-optimal on top) */}
                {[...geometry.markers]
                  .sort((a, b) => Number(a.optimal) - Number(b.optimal))
                  .map(({ point, cx, cy, optimal }) => {
                    const lbl = geometry.labelById.get(point.id)
                    const tooltip = [
                      point.label,
                      `pass@1: ${fmtPct(point.passAt1Pct)}`,
                      point.tokensPerSolved !== null
                        ? `tokens/solved: ${formatCompactTokens(point.tokensPerSolved)}`
                        : '',
                      point.wallSPerSolved !== null
                        ? `wall_s/solved: ${formatWallSeconds(point.wallSPerSolved)}`
                        : '',
                      point.toolSchemaBytes !== null
                        ? `schema: ${formatSchemaBytes(point.toolSchemaBytes)}`
                        : '',
                      optimal ? 'Pareto-optimal' : 'Dominated',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <g
                        key={point.id}
                        data-slot={optimal ? 'pareto-point-optimal' : 'pareto-point-dominated'}
                      >
                        <title>{tooltip}</title>
                        {lbl?.leader ? (
                          <line
                            x1={cx}
                            y1={cy}
                            x2={lbl.x}
                            y2={lbl.y - 3}
                            stroke="currentColor"
                            strokeOpacity={0.28}
                            strokeWidth={0.9}
                          />
                        ) : null}
                        {optimal ? (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={8.5}
                            fill="var(--state-success)"
                            fillOpacity={0.16}
                            stroke="var(--state-success)"
                            strokeWidth={1.6}
                          />
                        ) : null}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={optimal ? 4.8 : 4.2}
                          fill={optimal ? 'var(--state-success)' : 'var(--art-tide)'}
                          fillOpacity={optimal ? 1 : 0.78}
                          stroke="currentColor"
                          strokeOpacity={optimal ? 0.12 : 0.25}
                          strokeWidth={1}
                        />
                        {lbl ? (
                          <text
                            x={lbl.x}
                            y={lbl.y}
                            textAnchor={lbl.anchor}
                            fontSize={10}
                            fontWeight={optimal ? 600 : 400}
                            fill="currentColor"
                            fillOpacity={optimal ? 0.96 : 0.72}
                          >
                            {lbl.text}
                          </text>
                        ) : null}
                      </g>
                    )
                  })}
              </svg>

              <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2" px="$1">
                <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                  {t('↖ Better (higher pass@1 · lower cost)')}
                </Text>
                <XStack items="center" gap="$3" flexWrap="wrap">
                  <XStack items="center" gap="$1">
                    <YStack width={8} height={8} rounded={999} bg="var(--state-success)" aria-hidden />
                    <Text fontSize="$1" color="$quiet">
                      {t('Pareto-optimal')}
                    </Text>
                  </XStack>
                  <XStack items="center" gap="$1">
                    <YStack width={7} height={7} rounded={999} bg="var(--art-tide)" aria-hidden />
                    <Text fontSize="$1" color="$quiet">
                      {t('Dominated')}
                    </Text>
                  </XStack>
                </XStack>
              </XStack>
            </YStack>
          ) : null}

          {/* Responsive Summary Table */}
          <YStack overflowX="auto" width="100%" data-slot="tooling-pareto-table">
            <YStack minW={540} gap="$1.5">
              <XStack
                px="$2.5"
                py="$1.5"
                borderBottomWidth={1}
                borderColor="$edge"
                items="center"
                gap="$2"
              >
                <YStack flex={2} minW={160}>
                  <Text fontSize="$1" fontWeight="600" color="$quiet">
                    {t('Tooling / Arm')}
                  </Text>
                </YStack>
                <YStack width={90} shrink={0}>
                  <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color="$quiet">
                    pass@1
                  </Text>
                </YStack>
                <YStack width={104} shrink={0}>
                  <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color="$quiet">
                    tokens/solved
                  </Text>
                </YStack>
                <YStack width={96} shrink={0}>
                  <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color="$quiet">
                    wall_s/solved
                  </Text>
                </YStack>
                <YStack width={80} shrink={0}>
                  <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color="$quiet">
                    schema
                  </Text>
                </YStack>
                <YStack width={86} shrink={0}>
                  <Text fontSize="$1" fontWeight="600" color="$quiet">
                    {t('Tier')}
                  </Text>
                </YStack>
              </XStack>

              {pareto.points.map((pt) => {
                const optimal = isOptimal(pt)
                return (
                  <XStack
                    key={pt.id}
                    data-slot={`pareto-row-${pt.runId}`}
                    px="$2.5"
                    py="$2"
                    rounded="$3"
                    borderWidth={1}
                    borderColor={optimal ? 'var(--border-strong)' : '$edge'}
                    bg={optimal ? '$raised' : '$sunken'}
                    items="center"
                    gap="$2"
                  >
                    <YStack flex={2} minW={160} gap={2}>
                      <XStack items="center" gap="$1.5" flexWrap="wrap">
                        <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                          {pt.label}
                        </Text>
                        {optimal ? (
                          <XStack
                            px="$1.5"
                            py={1}
                            rounded="$2"
                            bg="$sunken"
                            borderWidth={1}
                            borderColor="var(--state-success)"
                            data-slot="pareto-optimal-badge"
                          >
                            <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color="var(--state-success)">
                              {t('Pareto')}
                            </Text>
                          </XStack>
                        ) : null}
                      </XStack>
                      <Text fontSize="$1" fontFamily="$mono" color="$quiet" numberOfLines={1}>
                        {[pt.system, pt.benchmark].filter(Boolean).join(' · ') || pt.runId}
                      </Text>
                    </YStack>

                    <YStack width={90} shrink={0}>
                      <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink">
                        {fmtPct(pt.passAt1Pct)}
                      </Text>
                      {pt.n !== null && pt.of !== null ? (
                        <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                          {`${pt.n}/${pt.of}`}
                        </Text>
                      ) : null}
                    </YStack>

                    <YStack width={104} shrink={0}>
                      <Text fontSize="$1" fontFamily="$mono" color="$ink">
                        {formatCompactTokens(pt.tokensPerSolved)}
                      </Text>
                      {pt.tokensBasis === 'total_tokens' ? (
                        <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                          {t('total')}
                        </Text>
                      ) : null}
                    </YStack>

                    <YStack width={96} shrink={0}>
                      <Text fontSize="$1" fontFamily="$mono" color="$ink">
                        {formatWallSeconds(pt.wallSPerSolved)}
                      </Text>
                      {pt.wallBasis === 'total_wall_s' ? (
                        <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                          {t('total')}
                        </Text>
                      ) : null}
                    </YStack>

                    <YStack width={80} shrink={0}>
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        {formatSchemaBytes(pt.toolSchemaBytes)}
                      </Text>
                    </YStack>

                    <XStack width={86} shrink={0} items="center" gap="$1">
                      <YStack width={6} height={6} rounded={999} bg={truthBadgeColor(pt.truthTier)} aria-hidden />
                      <Text fontSize="$1" fontFamily="$mono" color="$soft" numberOfLines={1}>
                        {t(TRUTH_TIER_LABELS[pt.truthTier])}
                      </Text>
                    </XStack>
                  </XStack>
                )
              })}
            </YStack>
          </YStack>
        </YStack>
      )}
    </YStack>
  )
}

export interface ModelsTabProps {
  runs: readonly RunRecord[]
  servedModels?: readonly ServedModelInventoryItem[]
  machines?: readonly LinkedMachine[]
  loading?: boolean
  refreshing?: boolean
  error?: boolean
  onRefresh?: () => void
  onActivityDispatched?: (activity: WorkflowActivity) => void
}

export function ModelsTab({
  runs,
  servedModels = [],
  machines = [],
  loading = false,
  refreshing = false,
  error = false,
  onRefresh,
  onActivityDispatched,
}: ModelsTabProps) {
  const { t } = useI18n()

  const [familyFilter, setFamilyFilter] = useState<ModelFamilyFilter>('all')
  const [formatFilter, setFormatFilter] = useState<WeightFormat | 'all'>('all')
  const [truthFilter, setTruthFilter] = useState<TruthFilter>('verified_consistent')
  const [searchQuery, setSearchQuery] = useState('')
  const [domainGroup, setDomainGroup] = useState<DomainGroupId>('all')
  const [subDomain, setSubDomain] = useState<string>('all')
  const [axisPage, setAxisPage] = useState(0)
  const [pinnedKeys, setPinnedKeys] = useState<string[]>([])
  const [userEditedPins, setUserEditedPins] = useState(false)
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(() => new Set())
  const [selectedSyncCell, setSelectedSyncCell] = useState<{
    rowKey: string
    format: WeightFormat
  } | null>(null)
  const [dispatchTarget, setDispatchTarget] = useState<string>('')
  const [dispatchBusy, setDispatchBusy] = useState(false)
  const [dispatchNotice, setDispatchNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [paretoMetric, setParetoMetric] = useState<ParetoCostMetric>('tokens')

  const zoo = useMemo(
    () => buildModelZoo(runs, servedModels, { truthFilter }),
    [runs, servedModels, truthFilter],
  )

  const toolingPareto = useMemo(() => buildToolingPareto(runs), [runs])

  const datasetCoverage = useMemo(() => buildDatasetCoverage(runs), [runs])

  const liveFacets = useMemo(
    () => discoverLiveFacets(zoo.allEvaluatedEntries, servedModels),
    [zoo.allEvaluatedEntries, servedModels],
  )

  const syncMatrix = useMemo(
    () => buildWeightSyncMatrix(runs, servedModels, familyFilter),
    [runs, servedModels, familyFilter],
  )

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return zoo.entries.filter((entry) => {
      if (familyFilter !== 'all' && entry.family !== familyFilter) return false
      if (formatFilter !== 'all' && entry.format !== formatFilter) return false
      if (q) {
        const hay = `${entry.label} ${entry.checkpoint} ${entry.system} ${entry.checkpointSha} ${entry.servedNodes.join(' ')}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [zoo.entries, familyFilter, formatFilter, searchQuery])

  // Keep pinned overlays valid and auto-select up to 2 top entries until the user edits pins manually.
  const effectivePinnedKeys = useMemo(() => {
    const valid = new Set(zoo.entries.map((e) => e.key))
    const kept = pinnedKeys.filter((k) => valid.has(k)).slice(0, MAX_PINNED_OVERLAYS)
    if (kept.length > 0 || userEditedPins) return kept
    return filteredEntries.slice(0, Math.min(2, filteredEntries.length)).map((e) => e.key)
  }, [pinnedKeys, userEditedPins, zoo.entries, filteredEntries])

  const pinnedOverlays = useMemo(() => {
    const byKey = new Map(zoo.entries.map((e) => [e.key, e]))
    return effectivePinnedKeys.map((k) => byKey.get(k)).filter((e): e is ModelZooEntry => Boolean(e))
  }, [effectivePinnedKeys, zoo.entries])

  const subDomains = useMemo(() => discoverSubDomains(pinnedOverlays), [pinnedOverlays])

  const allDomainAxes = useMemo(
    () => collectAxes(pinnedOverlays, domainGroup, domainGroup === 'all' ? subDomain : 'all'),
    [pinnedOverlays, domainGroup, subDomain],
  )

  const pageCount = Math.max(1, Math.ceil(allDomainAxes.length / MAX_AXES_PER_PAGE))
  const safePage = Math.min(axisPage, pageCount - 1)
  const visibleAxes = useMemo(
    () => allDomainAxes.slice(safePage * MAX_AXES_PER_PAGE, (safePage + 1) * MAX_AXES_PER_PAGE),
    [allDomainAxes, safePage],
  )

  const comparisonRows = useMemo(
    () => buildComparisonRows(visibleAxes, pinnedOverlays, datasetCoverage),
    [visibleAxes, pinnedOverlays, datasetCoverage],
  )

  const activeSyncDetail = useMemo(() => {
    if (!selectedSyncCell) return null
    const row = syncMatrix.rows.find((r) => r.rowKey === selectedSyncCell.rowKey)
    if (!row) return null
    const cell = row.cells[selectedSyncCell.format]
    if (!cell) return null
    return { row, cell }
  }, [selectedSyncCell, syncMatrix.rows])

  const compatibleMachines = useMemo(() => {
    if (!activeSyncDetail) return []
    return compatibleMachinesForFormat(machines, activeSyncDetail.cell.format)
  }, [activeSyncDetail, machines])

  useEffect(() => {
    if (compatibleMachines.length > 0 && !compatibleMachines.includes(dispatchTarget)) {
      setDispatchTarget(compatibleMachines[0]!)
    } else if (compatibleMachines.length === 0) {
      setDispatchTarget('')
    }
    setDispatchNotice(null)
  }, [activeSyncDetail?.row.rowKey, activeSyncDetail?.cell.format, compatibleMachines, dispatchTarget])

  const togglePin = (key: string) => {
    setUserEditedPins(true)
    setPinnedKeys((prev) => {
      const current = prev.length > 0 || userEditedPins ? prev : effectivePinnedKeys
      if (current.includes(key)) return current.filter((k) => k !== key)
      if (current.length >= MAX_PINNED_OVERLAYS) return [...current.slice(1), key]
      return [...current, key]
    })
  }

  const toggleSeriesVisibility = (key: string) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleDispatchEval = async (row: WeightSyncRow, cell: WeightSyncCell) => {
    if (!dispatchTarget) return
    setDispatchBusy(true)
    setDispatchNotice(null)
    try {
      const familySlug = row.family === 'other' ? '' : `${row.family}-`
      const modelSlug = `${familySlug}${row.checkpointKey}-${cell.format.toLowerCase()}`
      const dispatched = await dispatchResearchActivities({
        targets: [dispatchTarget],
        activityType: 'research.bench',
        study: `${row.family}-${row.checkpointKey}`,
        whenIdleOnly: true,
        extraInput: {
          model: modelSlug,
          format: cell.format,
          checkpoint: row.checkpoint,
          ...(row.parentSha ? { checkpoint_sha256: row.parentSha } : {}),
        },
      })
      const first = dispatched[0]
      if (first) onActivityDispatched?.(first)
      setDispatchNotice({
        ok: true,
        text: first
          ? t('Queued evaluation {id} on {target}.', { id: first.activityId, target: dispatchTarget })
          : t('Evaluation dispatched to {target}.', { target: dispatchTarget }),
      })
    } catch (e: unknown) {
      setDispatchNotice({
        ok: false,
        text: e instanceof Error ? e.message : t('Failed to dispatch evaluation.'),
      })
    } finally {
      setDispatchBusy(false)
    }
  }

  // ── UI State 1: Loading ───────────────────────────────────────────────────
  if (loading) {
    return (
      <YStack data-slot="models-loading" py="$8" items="center" justify="center" gap="$2">
        <Spinner size={24} />
        <Text fontSize="$2" color="$quiet">
          {t('Loading Model Zoo & benchmark telemetry…')}
        </Text>
      </YStack>
    )
  }

  // ── UI State 2: Failure ───────────────────────────────────────────────────
  if (error) {
    return (
      <YStack
        data-slot="models-error"
        p="$5"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        items="center"
        gap="$3"
      >
        <ShieldAlert size={20} color="var(--state-error)" aria-hidden />
        <YStack items="center" gap="$1">
          <Text fontSize="$3" fontWeight="600" color="$ink" text="center">
            {t('Could not load Model Zoo runs')}
          </Text>
          <Text fontSize="$2" color="$quiet" text="center">
            {t('Check connectivity to /v1/research/runs and retry.')}
          </Text>
        </YStack>
        {onRefresh ? (
          <Button size="sm" variant="outline" data-slot="models-retry" disabled={refreshing} onPress={onRefresh}>
            <RefreshCw size={14} aria-hidden />
            {t('Retry')}
          </Button>
        ) : null}
      </YStack>
    )
  }

  // ── UI State 3: Empty (zero evaluated runs and zero served models) ────────
  const hasAnyLiveData =
    zoo.allEvaluatedEntries.length > 0 ||
    servedModels.length > 0 ||
    syncMatrix.rows.length > 0 ||
    toolingPareto.points.length > 0
  if (!hasAnyLiveData) {
    return (
      <YStack
        data-slot="models-empty"
        p="$6"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        items="center"
        gap="$3"
      >
        <Layers size={22} color="var(--muted-foreground)" aria-hidden />
        <YStack items="center" gap="$1" maxW={460}>
          <Text fontSize="$3" fontWeight="600" color="$ink" text="center">
            {t('No evaluated models or served weights yet')}
          </Text>
          <Text fontSize="$2" color="$quiet" text="center">
            {t('Completed canonical runs from /v1/research/runs and live fleet models from /v1/devices appear here automatically.')}
          </Text>
        </YStack>
        {onRefresh ? (
          <Button size="sm" variant="outline" data-slot="models-empty-refresh" disabled={refreshing} onPress={onRefresh}>
            <RefreshCw size={14} aria-hidden />
            {t('Refresh')}
          </Button>
        ) : null}
      </YStack>
    )
  }

  const domainCounts = new Map<DomainGroupId, number>(
    DOMAIN_GROUPS.map((g) => [g.id, collectAxes(pinnedOverlays, g.id).length]),
  )

  return (
    <YStack data-slot="science-models" gap="$4" minW={0} maxW="100%">
      {/* ── Top Control Bar: Family + Format + Truth Filter + Refresh ──────── */}
      <YStack
        data-slot="models-toolbar"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        gap="$3"
        minW={0}
        maxW="100%"
      >
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2.5" minW={0} maxW="100%">
          <YStack gap="$0.5" flex={1} flexBasis={220} minW={0} maxW="100%">
            <Text render="h2" m={0} fontSize="$4" fontWeight="600" color="$ink">
              {t('Model Zoo & Variation Radar')}
            </Text>
            <Text fontSize="$1" color="$quiet" fontFamily="$mono">
              {t('{models} checkpoints · {verified} verified/consistent · {datasets} datasets', {
                models: zoo.allEvaluatedEntries.length,
                verified: zoo.verifiedConsistentCount,
                datasets: datasetCoverage.size,
              })}
            </Text>
          </YStack>

          <XStack items="center" gap="$2" flexWrap="wrap" minW={0} maxW="100%">
            <XStack
              data-slot="models-truth-toggle"
              role="group"
              aria-label={t('Qualification truth filter')}
              p={2}
              rounded="$3"
              bg="$sunken"
              borderWidth={1}
              borderColor="$edge"
              gap={2}
              flexWrap="wrap"
              maxW="100%"
            >
              <Button
                size="xs"
                variant={truthFilter === 'verified_consistent' ? 'secondary' : 'ghost'}
                data-slot="truth-filter-verified"
                onPress={() => {
                  setTruthFilter('verified_consistent')
                  setAxisPage(0)
                }}
              >
                <ShieldCheck size={12} aria-hidden />
                {t('Verified + Consistent')}
              </Button>
              <Button
                size="xs"
                variant={truthFilter === 'all' ? 'secondary' : 'ghost'}
                data-slot="truth-filter-all"
                onPress={() => {
                  setTruthFilter('all')
                  setAxisPage(0)
                }}
              >
                {t('All incl. Exploratory')}
              </Button>
            </XStack>

            {onRefresh ? (
              <Button
                size="sm"
                variant="outline"
                data-slot="models-refresh"
                disabled={refreshing}
                onPress={onRefresh}
              >
                <RefreshCw size={13} aria-hidden />
                {refreshing ? t('Syncing…') : t('Refresh')}
              </Button>
            ) : null}
          </XStack>
        </XStack>

        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2.5" minW={0} maxW="100%">
          {/* Dynamic Family Switcher (only families observed in live data) */}
          <XStack items="center" gap="$1.5" flexWrap="wrap" minW={0} maxW="100%" data-slot="models-family-filter">
            <Button
              size="xs"
              variant={familyFilter === 'all' ? 'secondary' : 'outline'}
              rounded={999}
              borderColor={familyFilter === 'all' ? 'var(--border-strong)' : '$edge'}
              data-slot="family-filter-all"
              onPress={() => setFamilyFilter('all')}
            >
              {MODEL_FAMILY_LABELS.all}
            </Button>
            {liveFacets.families.map((fam) => (
              <Button
                key={fam}
                size="xs"
                variant={familyFilter === fam ? 'secondary' : 'outline'}
                rounded={999}
                borderColor={familyFilter === fam ? 'var(--border-strong)' : '$edge'}
                data-slot={`family-filter-${fam}`}
                onPress={() => setFamilyFilter(fam)}
              >
                {MODEL_FAMILY_LABELS[fam]}
              </Button>
            ))}
          </XStack>

          {/* Search input */}
          <XStack
            items="center"
            gap="$1.5"
            px="$2.5"
            rounded="$3"
            bg="$sunken"
            borderWidth={1}
            borderColor="$edge"
            flexBasis={200}
            minW={0}
            maxW="100%"
            $sm={{ maxW: 300 }}
            flex={1}
          >
            <Search size={13} color="var(--muted-foreground)" aria-hidden />
            <Input
              flex={1}
              borderWidth={0}
              bg="transparent"
              size="sm"
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t('Filter checkpoint, SHA, or host…')}
              aria-label={t('Filter checkpoints')}
              data-slot="models-search"
            />
          </XStack>
        </XStack>

        {/* Dynamic Weight Format Pills (only formats observed in live data) */}
        {liveFacets.formats.length > 0 ? (
          <XStack items="center" gap="$1.5" flexWrap="wrap" data-slot="models-format-filter">
            <Button
              size="xs"
              variant={formatFilter === 'all' ? 'secondary' : 'ghost'}
              rounded={999}
              data-slot="format-filter-all"
              onPress={() => setFormatFilter('all')}
            >
              {t('All formats')}
            </Button>
            {liveFacets.formats.map((fmt) => (
              <Button
                key={fmt}
                size="xs"
                variant={formatFilter === fmt ? 'secondary' : 'ghost'}
                rounded={999}
                data-slot={`format-filter-${fmt.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                onPress={() => setFormatFilter(fmt)}
              >
                {fmt}
              </Button>
            ))}
          </XStack>
        ) : null}
      </YStack>

      {/* Honest empty-verified notice when exploratory runs exist */}
      {truthFilter === 'verified_consistent' && zoo.entries.length === 0 && zoo.exploratoryCount > 0 ? (
        <XStack
          data-slot="models-verified-empty"
          p="$3.5"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          bg="$raised"
          items="center"
          justify="space-between"
          flexWrap="wrap"
          gap="$2.5"
        >
          <XStack items="center" gap="$2" flex={1} minW={220}>
            <AlertTriangle size={15} color="var(--state-warning)" aria-hidden />
            <Text fontSize="$2" color="$ink">
              {t('No verified or consistent checkpoints yet — {count} exploratory checkpoints exist in the ledger.', {
                count: zoo.exploratoryCount,
              })}
            </Text>
          </XStack>
          <Button
            size="sm"
            variant="outline"
            data-slot="models-show-exploratory"
            onPress={() => setTruthFilter('all')}
          >
            {t('Include Exploratory')}
          </Button>
        </XStack>
      ) : null}

      {/* ── Model Zoo Checkpoint Browser (pin up to 4 overlays) ────────────── */}
      <YStack
        data-slot="models-zoo-browser"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        gap="$3"
        minW={0}
        maxW="100%"
      >
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2" minW={0} maxW="100%">
          <YStack gap={2} flex={1} flexBasis={220} minW={0} maxW="100%">
            <Text fontSize="$3" fontWeight="600" color="$ink">
              {t('Checkpoints & Variations')}
            </Text>
            <Text fontSize="$1" color="$quiet">
              {t('Pin up to {max} variations to compare on the radar and quant-parity chart.', {
                max: MAX_PINNED_OVERLAYS,
              })}
            </Text>
          </YStack>
          <XStack items="center" gap="$2" shrink={0}>
            <Text fontSize="$1" fontFamily="$mono" color="$quiet" data-slot="models-pinned-count">
              {pinnedOverlays.length}/{MAX_PINNED_OVERLAYS} {t('pinned')}
            </Text>
            {pinnedOverlays.length > 0 ? (
              <Button
                size="xs"
                variant="ghost"
                data-slot="models-clear-pins"
                onPress={() => {
                  setUserEditedPins(true)
                  setPinnedKeys([])
                }}
              >
                {t('Clear')}
              </Button>
            ) : null}
          </XStack>
        </XStack>

        {filteredEntries.length === 0 ? (
          <Text fontSize="$2" color="$quiet" data-slot="models-browser-empty">
            {t('No checkpoints match the active family, format, or truth filters.')}
          </Text>
        ) : (
          <XStack gap="$2.5" flexWrap="wrap" items="stretch">
            {filteredEntries.map((entry) => {
              const pinIdx = effectivePinnedKeys.indexOf(entry.key)
              const pinned = pinIdx >= 0
              const seriesColor = pinned ? SERIES_COLORS[pinIdx % SERIES_COLORS.length]! : undefined
              return (
                <YStack
                  key={entry.key}
                  render="button"
                  data-slot={`model-card-${entry.checkpointKey}-${entry.format.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  aria-pressed={pinned}
                  onClick={() => togglePin(entry.key)}
                  flex={1}
                  flexBasis={220}
                  minW={0}
                  maxW="100%"
                  $sm={{ maxW: 340 }}
                  p="$3"
                  rounded="$3"
                  borderWidth={1}
                  borderColor={pinned ? 'var(--border-strong)' : '$edge'}
                  bg={pinned ? '$raised' : 'transparent'}
                  hoverStyle={{ bg: '$hover' }}
                  cursor="pointer"
                  gap="$2"
                  $platform-web={{ textAlign: 'left' }}
                >
                  <XStack width="100%" items="center" justify="space-between" gap="$2">
                    <XStack items="center" gap="$1.5" flex={1} minW={0}>
                      {seriesColor ? (
                        <YStack width={8} height={8} rounded={999} bg={seriesColor} shrink={0} aria-hidden />
                      ) : null}
                      <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                        {entry.checkpoint}
                      </Text>
                    </XStack>
                    <XStack items="center" gap="$1" shrink={0}>
                      {pinned ? (
                        <PinOff size={12} color="var(--foreground)" aria-hidden />
                      ) : (
                        <Pin size={12} color="var(--muted-foreground)" aria-hidden />
                      )}
                    </XStack>
                  </XStack>

                  <XStack items="center" gap="$1.5" flexWrap="wrap">
                    <XStack px="$1.5" py={1} rounded="$2" bg="$sunken">
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        {MODEL_FAMILY_LABELS[entry.family]}
                      </Text>
                    </XStack>
                    <XStack px="$1.5" py={1} rounded="$2" bg="$sunken">
                      <Text fontSize="$1" fontFamily="$mono" color="$ink">
                        {entry.format}
                      </Text>
                    </XStack>
                    <XStack px="$1.5" py={1} rounded="$2" bg="$sunken" items="center" gap="$1">
                      <YStack
                        width={6}
                        height={6}
                        rounded={999}
                        bg={truthBadgeColor(entry.truthTier)}
                        aria-hidden
                      />
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        {t(TRUTH_TIER_LABELS[entry.truthTier])}
                      </Text>
                    </XStack>
                  </XStack>

                  <XStack width="100%" items="baseline" justify="space-between" gap="$2">
                    <Text fontSize="$3" fontWeight="600" fontFamily="$mono" color="$ink">
                      {fmtPct(entry.averageScore)}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                      {entry.axisCount} {entry.axisCount === 1 ? t('axis') : t('axes')}
                      {entry.checkpointShort ? ` · #${entry.checkpointShort.slice(0, 8)}` : ''}
                    </Text>
                  </XStack>

                  {entry.servedNodes.length > 0 ? (
                    <XStack items="center" gap="$1" flexWrap="wrap">
                      <Server size={11} color="var(--muted-foreground)" aria-hidden />
                      {entry.servedNodes.map((node) => (
                        <XStack key={node} px="$1.5" py={1} rounded="$2" bg="$hover">
                          <Text fontSize="$1" fontFamily="$mono" color="$soft">
                            {node}
                          </Text>
                        </XStack>
                      ))}
                    </XStack>
                  ) : null}
                </YStack>
              )
            })}
          </XStack>
        )}
      </YStack>

      {/* ── Variation Radar & Quant-Parity / Progress Results Chart ────────── */}
      {pinnedOverlays.length > 0 ? (
        <YStack
          data-slot="models-radar-section"
          p="$4"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          bg="$panel"
          gap="$3.5"
          minW={0}
          maxW="100%"
        >
          {/* Domain Group Selector + Sub-domain Chips + Pagination */}
          <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2" minW={0} maxW="100%">
            <XStack items="center" gap="$1.5" flexWrap="wrap" minW={0} maxW="100%" data-slot="models-domain-groups">
              {DOMAIN_GROUPS.map((grp) => {
                const count = domainCounts.get(grp.id) ?? 0
                const on = domainGroup === grp.id
                return (
                  <Button
                    key={grp.id}
                    size="xs"
                    variant={on ? 'secondary' : 'outline'}
                    rounded={999}
                    borderColor={on ? 'var(--border-strong)' : '$edge'}
                    data-slot={`domain-group-${grp.id}`}
                    onPress={() => {
                      setDomainGroup(grp.id)
                      setSubDomain('all')
                      setAxisPage(0)
                    }}
                  >
                    {`${t(grp.label)} (${count})`}
                  </Button>
                )
              })}
            </XStack>

            {pageCount > 1 ? (
              <XStack items="center" gap="$1" data-slot="models-axis-pagination">
                <Text fontSize="$1" color="$quiet">
                  {t('Page')}
                </Text>
                {Array.from({ length: pageCount }, (_, i) => (
                  <Button
                    key={i}
                    size="xs"
                    variant={safePage === i ? 'secondary' : 'ghost'}
                    aria-pressed={safePage === i}
                    data-slot={`axis-page-${i + 1}`}
                    onPress={() => setAxisPage(i)}
                  >
                    {String(i + 1)}
                  </Button>
                ))}
              </XStack>
            ) : null}
          </XStack>

          {/* Dynamic N-Dim Sub-Domain Filter Chips */}
          {domainGroup === 'all' && subDomains.length > 1 ? (
            <XStack items="center" gap="$1.5" flexWrap="wrap" minW={0} maxW="100%" data-slot="models-subdomain-chips">
              <Button
                size="xs"
                variant={subDomain === 'all' ? 'secondary' : 'ghost'}
                rounded={999}
                onPress={() => {
                  setSubDomain('all')
                  setAxisPage(0)
                }}
              >
                {t('All domains')}
              </Button>
              {subDomains.map((sd) => (
                <Button
                  key={sd.id}
                  size="xs"
                  variant={subDomain === sd.id ? 'secondary' : 'ghost'}
                  rounded={999}
                  data-slot={`subdomain-chip-${sd.id}`}
                  onPress={() => {
                    setSubDomain(sd.id)
                    setAxisPage(0)
                  }}
                >
                  {`${sd.label} (${sd.count})`}
                </Button>
              ))}
            </XStack>
          ) : null}

          {/* Clickable Series Legend */}
          <XStack items="center" gap="$2" flexWrap="wrap" minW={0} maxW="100%" data-slot="models-radar-legend">
            {pinnedOverlays.map((entry, idx) => {
              const hidden = hiddenSeries.has(entry.key)
              const color = SERIES_COLORS[idx % SERIES_COLORS.length]!
              return (
                <XStack
                  key={entry.key}
                  px="$2.5"
                  py="$1"
                  rounded={999}
                  bg="$raised"
                  borderWidth={1}
                  borderColor={hidden ? '$edge' : 'var(--border-strong)'}
                  opacity={hidden ? 0.55 : 1}
                  items="center"
                  gap="$1.5"
                  maxW="100%"
                  minW={0}
                >
                  <XStack
                    render="button"
                    cursor="pointer"
                    items="center"
                    gap="$1.5"
                    data-slot={`legend-toggle-${idx}`}
                    onClick={() => toggleSeriesVisibility(entry.key)}
                  >
                    <YStack width={8} height={8} rounded={999} bg={color} aria-hidden />
                    <Text fontSize="$1" fontWeight="600" color="$ink">
                      {idx === 0 ? `${t('Ref')}: ${entry.shortLabel}` : entry.shortLabel}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                      {fmtPct(entry.averageScore)}
                    </Text>
                    {entry.truthTier === 'exploratory_or_partial' ? (
                      <Text fontSize="$1" fontFamily="$mono" color="var(--state-warning)">
                        {t('Exploratory')}
                      </Text>
                    ) : null}
                  </XStack>
                  <XStack
                    render="button"
                    cursor="pointer"
                    aria-label={t('Unpin {label}', { label: entry.shortLabel })}
                    onClick={() => togglePin(entry.key)}
                  >
                    <X size={12} color="var(--muted-foreground)" aria-hidden />
                  </XStack>
                </XStack>
              )
            })}
          </XStack>

          <Separator />

          {/* Radar + Results Comparison Bars */}
          {comparisonRows.length === 0 ? (
            <Text fontSize="$2" color="$quiet" data-slot="models-domain-empty">
              {t('No evaluated dimensions in this domain group for the pinned checkpoints.')}
            </Text>
          ) : (
            <XStack gap="$5" flexWrap="wrap" items="flex-start" minW={0} maxW="100%">
              {/* Left: SVG Radar (renders polygon at 3+ axes, crisp fallback notice at 1-2 axes) */}
              <YStack flex={1} flexBasis={280} minW={0} maxW="100%" items="center" gap="$2">
                {comparisonRows.length >= 3 ? (
                  <RadarChart
                    rows={comparisonRows}
                    overlays={pinnedOverlays}
                    hiddenKeys={hiddenSeries}
                    ariaLabel={t('Model variation radar across {count} dimensions from 0 to 100', {
                      count: comparisonRows.length,
                    })}
                  />
                ) : (
                  <YStack
                    data-slot="models-radar-few-axes"
                    width="100%"
                    p="$5"
                    rounded="$3"
                    bg="$sunken"
                    borderWidth={1}
                    borderColor="$edge"
                    items="center"
                    gap="$1.5"
                  >
                    <Text fontSize="$2" fontWeight="600" color="$ink" text="center">
                      {t('Radar polygon requires at least 3 dimensions')}
                    </Text>
                    <Text fontSize="$1" color="$quiet" text="center">
                      {t('Showing {count} evaluated dimension(s) in the comparison chart alongside.', {
                        count: comparisonRows.length,
                      })}
                    </Text>
                  </YStack>
                )}
                <Text fontSize="$1" color="$quiet" text="center">
                  {t('Rings mark 20/40/60/80/100 · Vertex sub-labels show decontaminated dataset row counts')}
                </Text>
              </YStack>

              {/* Right: Results Data Charts (Horizontal Bars + Wilson 95% CI + Protocol-Guarded Delta) */}
              <YStack flex={1.2} flexBasis={280} minW={0} maxW="100%" gap="$3" data-slot="models-results-chart">
                <XStack items="center" justify="space-between" flexWrap="wrap" gap="$1" minW={0} maxW="100%">
                  <Text fontSize="$2" fontWeight="600" color="$ink">
                    {t('Quant Parity & Checkpoint Progress')}
                  </Text>
                  <Text fontSize="$1" color="$quiet">
                    {pinnedOverlays.length > 1
                      ? t('Δ vs {ref}', { ref: pinnedOverlays[0]!.shortLabel })
                      : t('Pin a second checkpoint to compare Δ pp')}
                  </Text>
                </XStack>

                <YStack gap="$2.5" minW={0} maxW="100%">
                  {comparisonRows.map((row) => (
                    <YStack
                      key={row.axis}
                      data-slot={`comparison-row-${row.axis.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                      p="$3"
                      rounded="$3"
                      borderWidth={1}
                      borderColor={row.hasProtocolMismatch ? 'var(--state-warning)' : '$edge'}
                      bg="$sunken"
                      gap="$2"
                      minW={0}
                      maxW="100%"
                    >
                      <XStack items="center" justify="space-between" flexWrap="wrap" gap="$1.5" minW={0} maxW="100%">
                        <Text fontSize="$2" fontWeight="600" color="$ink" fontFamily="$mono">
                          {row.axis}
                        </Text>
                        {row.coverage ? (
                          <XStack
                            data-slot="axis-dataset-coverage"
                            px="$2"
                            py={2}
                            rounded="$2"
                            bg="$raised"
                            items="center"
                            gap="$1"
                            flexWrap="wrap"
                            maxW="100%"
                            minW={0}
                          >
                            <Database
                              size={11}
                              color={row.coverage.decontamVerified ? 'var(--state-success)' : 'var(--muted-foreground)'}
                              aria-hidden
                            />
                            <Text fontSize="$1" fontFamily="$mono" color="$soft" shrink={1}>
                              {`${formatCompactRows(row.coverage.rows)} rows · ${row.coverage.licensePartition}${row.coverage.decontamVerified ? ' · decontam ✓' : ''}`}
                            </Text>
                          </XStack>
                        ) : null}
                      </XStack>

                      <YStack gap="$1.5" minW={0} maxW="100%">
                        {row.cells.map((cell, ci) => {
                          const entry = pinnedOverlays[ci]
                          if (!entry || hiddenSeries.has(entry.key)) return null
                          const color = SERIES_COLORS[ci % SERIES_COLORS.length]!
                          const barWidth: `${number}%` =
                            cell.score !== null ? `${Math.max(1, Math.min(100, cell.score))}%` : '0%'
                          return (
                            <YStack key={entry.key} gap={3} minW={0} maxW="100%">
                              <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2" minW={0} maxW="100%">
                                <XStack items="center" gap="$1.5" flex={1} flexBasis={120} minW={0} maxW="100%">
                                  <YStack width={7} height={7} rounded={999} bg={color} shrink={0} aria-hidden />
                                  <Text fontSize="$1" color="$soft" numberOfLines={1}>
                                    {entry.shortLabel}
                                  </Text>
                                </XStack>
                                <XStack items="center" gap="$2" flexWrap="wrap" minW={0} maxW="100%">
                                  {cell.n !== null && cell.of !== null ? (
                                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                                      {`${cell.n}/${cell.of}`}
                                    </Text>
                                  ) : null}
                                  {cell.ci95 ? (
                                    <Text fontSize="$1" fontFamily="$mono" color="$quiet" data-slot="wilson-ci">
                                      {`95% CI [${cell.ci95[0].toFixed(1)}–${cell.ci95[1].toFixed(1)}%]`}
                                    </Text>
                                  ) : null}
                                  <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink">
                                    {fmtPct(cell.score)}
                                  </Text>
                                  {ci > 0 && cell.score !== null ? (
                                    cell.comparable ? (
                                      <Text
                                        fontSize="$1"
                                        fontWeight="600"
                                        fontFamily="$mono"
                                        color={
                                          (cell.deltaPp ?? 0) > 0
                                            ? 'var(--state-success)'
                                            : (cell.deltaPp ?? 0) < 0
                                              ? 'var(--state-error)'
                                              : '$quiet'
                                        }
                                        data-slot="comparison-delta"
                                      >
                                        {fmtDelta(cell.deltaPp)}
                                      </Text>
                                    ) : (
                                      <XStack
                                        px="$1.5"
                                        py={1}
                                        rounded="$2"
                                        bg="var(--state-warning-bg)"
                                        items="center"
                                        gap="$1"
                                        data-slot="protocol-mismatch-badge"
                                      >
                                        <AlertTriangle size={11} color="var(--state-warning)" aria-hidden />
                                        <Text fontSize="$1" fontFamily="$mono" color="var(--state-warning)">
                                          {t('Protocol mismatch')}
                                        </Text>
                                      </XStack>
                                    )
                                  ) : null}
                                </XStack>
                              </XStack>
                              {/* Score bar */}
                              <YStack width="100%" height={6} rounded={999} bg="$hover" overflow="hidden">
                                {cell.score !== null ? (
                                  <YStack height={6} rounded={999} width={barWidth} bg={color} />
                                ) : null}
                              </YStack>
                              {!cell.comparable && cell.mismatchReasons.length > 0 ? (
                                <Text fontSize="$1" color="var(--state-warning)" fontFamily="$mono">
                                  {t('Comparison refused: {reasons}', {
                                    reasons: cell.mismatchReasons.join(' · '),
                                  })}
                                </Text>
                              ) : null}
                            </YStack>
                          )
                        })}
                      </YStack>
                    </YStack>
                  ))}
                </YStack>
              </YStack>
            </XStack>
          )}
        </YStack>
      ) : null}

      {/* ── Live Tooling Efficiency Pareto Frontier ──────────────────────── */}
      <ToolingParetoChart
        pareto={toolingPareto}
        metric={paretoMetric}
        onMetricChange={setParetoMetric}
      />

      {/* ── Weight Sync Matrix Across Observed Formats & Live Fleet Nodes ──── */}
      {syncMatrix.rows.length > 0 && syncMatrix.formats.length > 0 ? (
        <YStack
          data-slot="models-sync-matrix"
          p="$4"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          bg="$panel"
          gap="$3"
          minW={0}
          maxW="100%"
        >
          <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2" minW={0} maxW="100%">
            <YStack gap={2} flex={1} flexBasis={220} minW={0} maxW="100%">
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('Weight Sync Matrix')}
              </Text>
              <Text fontSize="$1" color="$quiet">
                {t('Live checkpoint parity across observed weight formats and fleet nodes. Select any cell to inspect SHA status or dispatch a live eval.')}
              </Text>
            </YStack>
            <XStack items="center" gap="$3" flexWrap="wrap" maxW="100%">
              {(
                [
                  ['synced_evaluated', t('Synced')],
                  ['served_pending_eval', t('Served · Eval Pending')],
                  ['quant_pending_stale', t('Stale')],
                  ['not_built', t('Not Built')],
                ] as const
              ).map(([st, label]) => (
                <XStack key={st} items="center" gap="$1">
                  <YStack width={7} height={7} rounded={999} bg={syncStatusDotColor(st)} aria-hidden />
                  <Text fontSize="$1" color="$quiet">
                    {label}
                  </Text>
                </XStack>
              ))}
            </XStack>
          </XStack>

          <YStack overflowX="auto" width="100%">
            <YStack minW={560} gap="$1.5">
              {/* Header row */}
              <XStack
                px="$2.5"
                py="$1.5"
                borderBottomWidth={1}
                borderColor="$edge"
                items="center"
                gap="$2"
              >
                <YStack width={200} shrink={0}>
                  <Text fontSize="$1" fontWeight="600" color="$quiet">
                    {t('Family · Checkpoint')}
                  </Text>
                </YStack>
                {syncMatrix.formats.map((fmt) => (
                  <YStack key={fmt} flex={1} minW={104}>
                    <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color="$quiet">
                      {fmt}
                    </Text>
                  </YStack>
                ))}
              </XStack>

              {/* Matrix rows */}
              {syncMatrix.rows.map((row) => (
                <XStack
                  key={row.rowKey}
                  data-slot={`sync-row-${row.family}-${row.checkpointKey}`}
                  px="$2.5"
                  py="$2"
                  rounded="$3"
                  borderWidth={1}
                  borderColor="$edge"
                  items="center"
                  gap="$2"
                >
                  <YStack width={200} shrink={0} gap={2}>
                    <XStack items="center" gap="$1.5" flexWrap="wrap">
                      <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                        {MODEL_FAMILY_LABELS[row.family]}
                      </Text>
                      <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                        {row.checkpoint}
                      </Text>
                    </XStack>
                    {row.parentShaShort ? (
                      <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                        {`#${row.parentShaShort.slice(0, 12)}`}
                      </Text>
                    ) : null}
                  </YStack>

                  {syncMatrix.formats.map((fmt) => {
                    const cell = row.cells[fmt]!
                    const selected =
                      selectedSyncCell?.rowKey === row.rowKey && selectedSyncCell?.format === fmt
                    return (
                      <YStack
                        key={fmt}
                        render="button"
                        data-slot={`sync-cell-${row.checkpointKey}-${fmt.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                        onClick={() =>
                          setSelectedSyncCell(selected ? null : { rowKey: row.rowKey, format: fmt })
                        }
                        flex={1}
                        minW={104}
                        p="$2"
                        rounded="$2"
                        borderWidth={1}
                        borderColor={selected ? 'var(--border-strong)' : '$edge'}
                        bg={selected ? '$raised' : '$sunken'}
                        hoverStyle={{ bg: '$hover' }}
                        cursor="pointer"
                        gap={3}
                        $platform-web={{ textAlign: 'left' }}
                      >
                        <XStack items="center" gap="$1">
                          <YStack
                            width={7}
                            height={7}
                            rounded={999}
                            bg={syncStatusDotColor(cell.status)}
                            shrink={0}
                            aria-hidden
                          />
                          <Text fontSize="$1" fontWeight="600" color="$ink" numberOfLines={1}>
                            {cell.status === 'synced_evaluated'
                              ? fmtPct(cell.averageScore)
                              : cell.status === 'served_pending_eval'
                                ? t('Pending')
                                : cell.status === 'quant_pending_stale'
                                  ? t('Stale')
                                  : '—'}
                          </Text>
                        </XStack>
                        {cell.servedNodes.length > 0 ? (
                          <Text fontSize="$1" fontFamily="$mono" color="$quiet" numberOfLines={1}>
                            {cell.servedNodes.join(', ')}
                          </Text>
                        ) : cell.evalAxes > 0 ? (
                          <Text fontSize="$1" fontFamily="$mono" color="$quiet" numberOfLines={1}>
                            {`${cell.evalAxes} ${cell.evalAxes === 1 ? t('axis') : t('axes')}`}
                          </Text>
                        ) : (
                          <Text fontSize="$1" color="$faint" numberOfLines={1}>
                            {t('Not Built')}
                          </Text>
                        )}
                      </YStack>
                    )
                  })}
                </XStack>
              ))}
            </YStack>
          </YStack>

          {/* Live Weight Sync Detail & Native Dispatch Drawer */}
          {activeSyncDetail ? (
            <YStack
              data-slot="models-sync-drawer"
              p="$3.5"
              rounded="$3"
              borderWidth={1}
              borderColor="var(--border-strong)"
              bg="$raised"
              gap="$3"
            >
              <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
                <XStack items="center" gap="$2" flexWrap="wrap">
                  {activeSyncDetail.cell.status === 'synced_evaluated' ? (
                    <CheckCircle2 size={15} color="var(--state-success)" aria-hidden />
                  ) : activeSyncDetail.cell.status === 'served_pending_eval' ? (
                    <Clock size={15} color="var(--state-warning)" aria-hidden />
                  ) : (
                    <AlertTriangle size={15} color="var(--state-error)" aria-hidden />
                  )}
                  <Text fontSize="$2" fontWeight="600" color="$ink">
                    {`${MODEL_FAMILY_LABELS[activeSyncDetail.row.family]} · ${activeSyncDetail.row.checkpoint} · ${activeSyncDetail.cell.format}`}
                  </Text>
                  <XStack px="$2" py={1} rounded="$2" bg="$sunken">
                    <Text fontSize="$1" fontFamily="$mono" color="$soft">
                      {t(activeSyncDetail.cell.statusLabel)}
                    </Text>
                  </XStack>
                </XStack>
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label={t('Close detail drawer')}
                  onPress={() => setSelectedSyncCell(null)}
                >
                  <X size={14} aria-hidden />
                </Button>
              </XStack>

              <XStack gap="$4" flexWrap="wrap">
                <YStack gap={2}>
                  <Text fontSize="$1" color="$quiet">
                    {t('Checkpoint SHA')}
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$ink">
                    {activeSyncDetail.cell.checkpointShort || activeSyncDetail.row.parentShaShort || '—'}
                  </Text>
                </YStack>
                <YStack gap={2}>
                  <Text fontSize="$1" color="$quiet">
                    {t('Parent SHA')}
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$ink">
                    {activeSyncDetail.row.parentShaShort || '—'}
                  </Text>
                </YStack>
                <YStack gap={2}>
                  <Text fontSize="$1" color="$quiet">
                    {t('Served nodes')}
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$ink">
                    {activeSyncDetail.cell.servedNodes.length > 0
                      ? activeSyncDetail.cell.servedNodes.join(', ')
                      : '—'}
                  </Text>
                </YStack>
                <YStack gap={2}>
                  <Text fontSize="$1" color="$quiet">
                    {t('Eval coverage')}
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$ink">
                    {activeSyncDetail.cell.evalAxes > 0
                      ? `${activeSyncDetail.cell.evalAxes} axes · ${fmtPct(activeSyncDetail.cell.averageScore)}`
                      : t('None')}
                  </Text>
                </YStack>
              </XStack>

              {activeSyncDetail.cell.staleReason ? (
                <Text fontSize="$1" color="var(--state-warning)" fontFamily="$mono">
                  {activeSyncDetail.cell.staleReason}
                </Text>
              ) : null}

              <XStack items="center" gap="$2" flexWrap="wrap">
                {activeSyncDetail.cell.entryKey &&
                zoo.entries.some((e) => e.key === activeSyncDetail.cell.entryKey) ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    data-slot="sync-drawer-pin"
                    onPress={() => togglePin(activeSyncDetail.cell.entryKey!)}
                  >
                    <Pin size={13} aria-hidden />
                    {effectivePinnedKeys.includes(activeSyncDetail.cell.entryKey)
                      ? t('Unpin from Radar')
                      : t('Pin to Radar')}
                  </Button>
                ) : null}

                {compatibleMachines.length > 0 ? (
                  <XStack items="center" gap="$1.5" flexWrap="wrap">
                    {compatibleMachines.map((mid) => (
                      <Button
                        key={mid}
                        size="xs"
                        variant={dispatchTarget === mid ? 'secondary' : 'outline'}
                        rounded={999}
                        onPress={() => setDispatchTarget(mid)}
                      >
                        {mid}
                      </Button>
                    ))}
                    <Button
                      size="sm"
                      variant="primary"
                      data-slot="sync-drawer-dispatch"
                      disabled={dispatchBusy || !dispatchTarget}
                      onPress={() => void handleDispatchEval(activeSyncDetail.row, activeSyncDetail.cell)}
                    >
                      <Play size={13} aria-hidden />
                      {dispatchBusy
                        ? t('Dispatching…')
                        : t('Dispatch Eval on {target}', { target: dispatchTarget })}
                    </Button>
                  </XStack>
                ) : (
                  <Text fontSize="$1" color="$quiet">
                    {t('No online fleet machine available for live evaluation dispatch.')}
                  </Text>
                )}
              </XStack>

              {dispatchNotice ? (
                <Text
                  fontSize="$1"
                  fontFamily="$mono"
                  color={dispatchNotice.ok ? 'var(--state-success)' : 'var(--state-error)'}
                  data-slot="sync-drawer-notice"
                >
                  {dispatchNotice.text}
                </Text>
              ) : null}
            </YStack>
          ) : null}
        </YStack>
      ) : null}
    </YStack>
  )
}

export default ModelsTab
