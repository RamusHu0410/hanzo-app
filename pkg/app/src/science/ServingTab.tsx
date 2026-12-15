'use client'

import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Spinner, Text } from '@hanzo/ui'
import { Gauge, ShieldAlert, TrendingUp } from 'lucide-react'
import { listExperimentVersions } from './api'
import { servingMatrix, servingTrend, type ServingNight, type ServingPoint } from './types'

const tok = (v: number) => v.toFixed(1)
const secs = (v: number) => `${v.toFixed(2)}s`
const reading = (v: number | null) => (v === null ? '—' : String(v))

function Noisy() {
  const { t } = useI18n()
  return (
    <XStack data-slot="serving-noisy" px="$1.5" py={1} rounded="$2" bg="$raised" shrink={0}>
      <Text fontSize="$1" fontWeight="600" color="$ink">
        {t('noisy')}
      </Text>
    </XStack>
  )
}

/**
 * The nightly serving benchmark as host × format: each cell lists decode tok/s per
 * stream at every concurrency measured, with aggregate tok/s and TTFT. A reading
 * opens its trend over nights (`GET /v1/research/experiments/{id}/versions`), read
 * only when selected.
 */
export function ServingTab({ points }: { points: readonly ServingPoint[] }) {
  const { t, format } = useI18n()
  const [model, setModel] = useState<string | undefined>(undefined)
  const [selected, setSelected] = useState<string | null>(null)
  const [nights, setNights] = useState<ServingNight[] | null>(null)
  const [trendError, setTrendError] = useState<string | null>(null)

  const matrix = useMemo(() => servingMatrix(points, model), [points, model])
  const point = selected ? (points.find((p) => p.id === selected) ?? null) : null

  useEffect(() => {
    if (!selected) return
    let live = true
    setNights(null)
    setTrendError(null)
    listExperimentVersions(selected)
      .then((versions) => {
        if (live) setNights(servingTrend(versions))
      })
      .catch((e: unknown) => {
        if (live) setTrendError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      live = false
    }
  }, [selected])

  if (points.length === 0) {
    return (
      <YStack data-slot="science-serving" p="$5" rounded="$4" borderWidth={1} borderColor="$edge" items="center" gap="$1.5">
        <Gauge size={18} aria-hidden />
        <Text fontSize="$2" color="$quiet" text="center">
          {t('No serving readings yet. The nightly serving benchmark records one per host, format and concurrency.')}
        </Text>
      </YStack>
    )
  }

  const peak = nights && nights.length > 0 ? Math.max(...nights.map((n) => n.decode)) : 0

  return (
    <YStack data-slot="science-serving" gap="$4">
      <YStack p="$4" rounded="$4" borderWidth={1} borderColor="$edge" gap="$3">
        <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2">
          <YStack flex={1} minW={0} gap={2}>
            <Text fontSize="$3" fontWeight="600" color="$ink">
              {t('Serving')}
            </Text>
            <Text fontSize="$1" color="$quiet">
              {t('Decode tok/s per stream by host and format, at each concurrency · aggregate tok/s · time to first token')}
            </Text>
          </YStack>
          {matrix.models.length > 1 ? (
            <XStack gap="$1.5" flexWrap="wrap">
              {matrix.models.map((m) => {
                const on = m === matrix.model
                return (
                  <XStack
                    key={m}
                    render="button"
                    data-slot={`serving-model-${m}`}
                    onClick={() => {
                      setModel(m)
                      setSelected(null)
                    }}
                    px="$2.5"
                    py="$1"
                    rounded="$3"
                    borderWidth={1}
                    borderColor={on ? 'var(--border-strong)' : '$edge'}
                    bg={on ? '$raised' : 'transparent'}
                    cursor="pointer"
                    hoverStyle={{ bg: on ? '$raised' : '$hover' }}
                  >
                    <Text fontSize="$1" fontFamily="$mono" fontWeight={on ? '600' : '400'} color={on ? '$ink' : '$quiet'}>
                      {m}
                    </Text>
                  </XStack>
                )
              })}
            </XStack>
          ) : (
            <Text fontSize="$1" fontFamily="$mono" color="$soft">
              {matrix.model}
            </Text>
          )}
        </XStack>

        <YStack data-slot="serving-matrix" overflowX="auto" gap="$1.5">
          <XStack gap="$1.5">
            <YStack width={140} shrink={0} />
            {matrix.formats.map((f) => (
              <YStack key={f} flex={1} minW={210} px="$2">
                <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color="$soft">
                  {f}
                </Text>
              </YStack>
            ))}
          </XStack>
          {matrix.hosts.map((host) => {
            const backend = matrix.formats.map((f) => matrix.cells[`${host}/${f}`]?.[0]?.backend).find(Boolean) ?? ''
            return (
              <XStack key={host} data-slot={`serving-row-${host}`} gap="$1.5" items="stretch">
                <YStack width={140} shrink={0} p="$2" justify="center" gap={2}>
                  <Text fontSize="$2" fontWeight="600" color="$ink">
                    {host}
                  </Text>
                  {backend ? (
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                      {backend}
                    </Text>
                  ) : null}
                </YStack>
                {matrix.formats.map((f) => {
                  const list = matrix.cells[`${host}/${f}`] ?? []
                  return (
                    <YStack
                      key={f}
                      data-slot={`serving-cell-${host}/${f}`}
                      flex={1}
                      minW={210}
                      p="$2"
                      rounded="$3"
                      borderWidth={1}
                      borderColor="$edge"
                      gap="$1"
                    >
                      {list.length === 0 ? (
                        <Text fontSize="$1" color="$quiet">
                          —
                        </Text>
                      ) : (
                        list.map((p) => {
                          const on = p.id === selected
                          return (
                            <XStack
                              key={p.id}
                              render="button"
                              data-slot={`serving-point-${p.id}`}
                              data-noisy={p.noisy}
                              onClick={() => setSelected(p.id)}
                              px="$1.5"
                              py={2}
                              rounded="$2"
                              items="center"
                              gap="$2"
                              bg={on ? '$raised' : 'transparent'}
                              cursor="pointer"
                              hoverStyle={{ bg: on ? '$raised' : '$hover' }}
                            >
                              <Text fontSize="$1" fontFamily="$mono" color="$quiet" width={28}>
                                c{p.concurrency}
                              </Text>
                              <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                                {tok(p.decode)}
                              </Text>
                              <Text fontSize="$1" fontFamily="$mono" color="$quiet" flex={1} numberOfLines={1}>
                                {p.aggregate !== null ? `agg ${tok(p.aggregate)}` : ''}
                                {p.ttft !== null ? ` · ttft ${secs(p.ttft)}` : ''}
                              </Text>
                              {p.noisy ? <Noisy /> : null}
                            </XStack>
                          )
                        })
                      )}
                    </YStack>
                  )
                })}
              </XStack>
            )
          })}
        </YStack>
        <Text fontSize="$1" color="$quiet">
          {t('Noisy: the GPU was more than 10% busy or load1 was above 8 while measured.')}
        </Text>
      </YStack>

      <YStack data-slot="serving-trend" p="$4" rounded="$4" borderWidth={1} borderColor="$edge" gap="$3">
        <XStack items="center" gap="$2">
          <TrendingUp size={16} aria-hidden />
          <Text fontSize="$3" fontWeight="600" color="$ink">
            {t('Trend over nights')}
          </Text>
        </XStack>

        {!point ? (
          <Text fontSize="$2" color="$quiet">
            {t('Select a reading to see its trend over nights.')}
          </Text>
        ) : (
          <YStack gap="$2.5">
            <YStack data-slot="serving-detail" gap="$1">
              <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink">
                {point.id}
              </Text>
              <Text fontSize="$1" fontFamily="$mono" color="$soft">
                {`decode_tok_s ${tok(point.decode)}`}
                {point.ci95 ? ` [${tok(point.ci95[0])}, ${tok(point.ci95[1])}]` : ''}
                {` n=${point.n}`}
                {point.aggregate !== null ? ` · aggregate_tok_s ${tok(point.aggregate)}` : ''}
                {point.prefill !== null ? ` · prefill_tok_s ${tok(point.prefill)}` : ''}
                {point.ttft !== null ? ` · ttft_s ${point.ttft}` : ''}
              </Text>
              <XStack items="center" gap="$2" flexWrap="wrap">
                <Text data-slot="serving-quiet" fontSize="$1" fontFamily="$mono" color="$quiet">
                  {`gpu_busy_pct ${reading(point.quiet.gpu_busy_pct)} · gpu_mem_used_gb ${reading(point.quiet.gpu_mem_used_gb)} · mem_avail_gb ${reading(point.quiet.mem_avail_gb)} · load1 ${reading(point.quiet.load1)}`}
                </Text>
                {point.noisy ? <Noisy /> : null}
              </XStack>
            </YStack>

            {trendError ? (
              <XStack p="$2.5" rounded="$3" bg="$hover" items="center" gap="$2">
                <ShieldAlert size={14} aria-hidden />
                <Text fontSize="$2" color="$ink">
                  {trendError}
                </Text>
              </XStack>
            ) : nights === null ? (
              <XStack items="center" gap="$2">
                <Spinner size={14} />
                <Text fontSize="$1" color="$quiet">
                  {t('Loading versions…')}
                </Text>
              </XStack>
            ) : nights.length === 0 ? (
              <Text fontSize="$2" color="$quiet">
                {t('No completed versions recorded for this reading.')}
              </Text>
            ) : (
              <YStack gap="$1.5">
                {nights.map((n) => (
                  <XStack
                    key={n.seq}
                    data-slot={`serving-night-${n.seq}`}
                    data-noisy={n.noisy}
                    items="center"
                    gap="$3"
                    p="$2"
                    rounded="$2"
                    bg="$hover"
                  >
                    <Text fontSize="$1" fontFamily="$mono" color="$soft" width={96} shrink={0}>
                      {n.ts > 0 ? format.date(n.ts * 1000) : `#${n.seq}`}
                    </Text>
                    <YStack flex={1} height={8} rounded={999} bg="$raised" overflow="hidden">
                      <YStack
                        height={8}
                        rounded={999}
                        width={`${Math.max(2, (n.decode / Math.max(peak, 1e-9)) * 100)}%`}
                        bg="var(--art-tide)"
                      />
                    </YStack>
                    <Text fontSize="$1" fontFamily="$mono" color="$ink" width={64} text="right" shrink={0}>
                      {tok(n.decode)}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet" width={56} text="right" shrink={0}>
                      {n.delta === null ? '' : `${n.delta >= 0 ? '+' : ''}${tok(n.delta)}`}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet" width={150} shrink={0} numberOfLines={1}>
                      n={n.n}
                      {n.sha ? ` · ${n.sha.slice(0, 10)}` : ''}
                    </Text>
                    {n.noisy ? <Noisy /> : null}
                  </XStack>
                ))}
              </YStack>
            )}
          </YStack>
        )}
      </YStack>
    </YStack>
  )
}
