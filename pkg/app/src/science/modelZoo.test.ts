import { describe, expect, test } from 'vitest'
import {
  axisLabels,
  buildComparisonRows,
  buildDatasetCoverage,
  buildModelZoo,
  buildWeightSyncMatrix,
  classifyTruthTier,
  collectAxes,
  compareProtocolSignatures,
  compatibleMachinesForFormat,
  discoverLiveFacets,
  discoverSubDomains,
  extractCheckpointSha,
  extractCheckpointVariation,
  formatCompactRows,
  inferModelFamily,
  inferWeightFormat,
  matchDatasetCoverage,
  wilsonCi95,
} from './modelZoo'
import type { RunRecord, ServedModelInventoryItem } from './types'

const SHA_A = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'
const SHA_B = 'f0e1d2c3b4a5f0e1d2c3b4a5f0e1d2c3b4a5f0e1d2c3b4a5f0e1d2c3b4a5f0e1'
const DECONTAM_SHA = '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff'
const DATASET_SHA = 'ffeeddccbbaa00998877665544332211ffeeddccbbaa00998877665544332211'

function makeRun(overrides: Partial<RunRecord> & { id: string }): RunRecord {
  return {
    project: 'zen',
    benchmark: 'gpqa_diamond',
    split: 'test',
    system: 'zen7',
    version: 'v2l-evo-bf16',
    completion: 'complete',
    canonical: true,
    revision: 'original',
    source_plane: 'cloud',
    qualification_status: 'qualified_verified',
    when: '2026-12-19T12:00:00Z',
    ended: '2026-12-19T12:15:00Z',
    questions: 198,
    answered: 198,
    measures: [{ category: 'all', metric: 'accuracy', value: 0.75, n: 148, of: 198 }],
    ...overrides,
  }
}

describe('modelZoo pure data layer', () => {
  test('classifies families, weight formats, checkpoint variations, and SHA-256 prefixes cleanly', () => {
    expect(inferModelFamily('zen7-v2l-evo')).toBe('zen7')
    expect(inferModelFamily('zen-8-neural-moe')).toBe('zen8')
    expect(inferModelFamily('satori-m0')).toBe('satori')
    expect(inferModelFamily('Qwen4-35B-Instruct')).toBe('frontier')
    expect(inferModelFamily('kimi-k2')).toBe('frontier')
    expect(inferModelFamily('custom-lab-model')).toBe('other')

    expect(inferWeightFormat({ version: 'v2l-evo-bf16' })).toBe('BF16')
    expect(inferWeightFormat({ version: 'v2l-evo-nvfp4' })).toBe('NVFP4')
    expect(inferWeightFormat({ version: 'v2l-evo-fp8' })).toBe('FP8')
    expect(inferWeightFormat({ model: 'zen7-v2l-evo-mlx-8bit' })).toBe('MLX-8bit')
    expect(inferWeightFormat({ model: 'zen7-v2l-evo-mlx-4bit' })).toBe('MLX-4bit')
    expect(inferWeightFormat({ notes: 'Q4_K_M gguf export' })).toBe('GGUF')
    expect(inferWeightFormat({ version: 'zen8-ternary-1.58' })).toBe('Ternary')
    expect(inferWeightFormat({ system: 'claude-opus-4' })).toBe('API/Other')

    expect(extractCheckpointSha({ checkpoint_sha256: SHA_A })).toEqual({ full: SHA_A, short: SHA_A.slice(0, 12) })
    expect(extractCheckpointSha({ candidate: `v2l-evo@sha256:${SHA_B}` }).short).toBe(SHA_B.slice(0, 12))
    expect(extractCheckpointSha({ checkpoint_sha256: '0'.repeat(64) })).toEqual({ full: '', short: '' })

    expect(extractCheckpointVariation({ system: 'zen7', version: 'v2l-evo-nvfp4' })).toEqual({
      checkpoint: 'v2l-evo',
      checkpointKey: 'v2l-evo',
    })
    expect(extractCheckpointVariation({ system: 'zen7', version: 'zen7-v2g-hardortho-a085-bf16' })).toEqual({
      checkpoint: 'v2g-hardortho-a085',
      checkpointKey: 'v2g-hardortho-a085',
    })
  })

  test('strictly excludes retracted, superseded, non-canonical, and incomplete runs and honors truth filter', () => {
    const runs: RunRecord[] = [
      makeRun({ id: 'r-verified', version: 'v2l-evo-bf16', checkpoint_sha256: SHA_A, qualification_status: 'qualified_verified' }),
      makeRun({ id: 'r-consistent', version: 'v2l-evo-nvfp4', checkpoint_sha256: SHA_A, qualification_status: 'candidate_consistent' }),
      makeRun({ id: 'r-exploratory', version: 'v2f-r3-bf16', qualification_status: 'unverified_exploratory' }),
      makeRun({ id: 'r-unstamped', version: 'v2g-bf16', qualification_status: undefined }),
      makeRun({ id: 'r-local', version: 'v2h-bf16', source_plane: 'hanzod', qualification_status: 'qualified_verified' }),
      makeRun({ id: 'r-retracted', version: 'v2-bad-bf16', revision: 'retracted', qualification_status: 'qualified_verified' }),
      makeRun({ id: 'r-superseded', version: 'v2-old-bf16', superseded: true, qualification_status: 'qualified_verified' }),
      makeRun({ id: 'r-noncanon', version: 'v2-nc-bf16', canonical: false, qualification_status: 'qualified_verified' }),
      makeRun({ id: 'r-partial', version: 'v2-part-bf16', questions: 198, answered: 50, qualification_status: 'qualified_verified' }),
    ]

    expect(classifyTruthTier(runs[4]!)).toBe('exploratory_or_partial')

    const verifiedOnly = buildModelZoo(runs, [], { truthFilter: 'verified_consistent' })
    expect(verifiedOnly.entries.map((e) => e.checkpoint + ':' + e.format)).toEqual([
      'v2l-evo:BF16',
      'v2l-evo:NVFP4',
    ])
    expect(verifiedOnly.verifiedConsistentCount).toBe(2)
    expect(verifiedOnly.exploratoryCount).toBe(3)

    const allIncluded = buildModelZoo(runs, [], { truthFilter: 'all' })
    expect(allIncluded.entries).toHaveLength(5)
    expect(allIncluded.entries.some((e) => e.checkpoint.includes('bad') || e.checkpoint.includes('old') || e.checkpoint.includes('nc') || e.checkpoint.includes('part'))).toBe(false)
  })

  test('computes Wilson 95% CI, refuses cross-protocol deltas, and allows matched-protocol quant parity deltas', () => {
    const ci = wilsonCi95(148, 198)
    expect(ci).not.toBeNull()
    expect(ci![0]).toBeGreaterThan(68)
    expect(ci![1]).toBeLessThan(81)
    expect(wilsonCi95(10, 0)).toBeNull()

    const bf16 = makeRun({
      id: 'bf16-1',
      version: 'v2l-evo-bf16',
      checkpoint_sha256: SHA_A,
      split: 'test',
      questions: 198,
      answered: 198,
      temperature: 0,
      measures: [{ category: 'all', metric: 'accuracy', value: 0.76, n: 150, of: 198 }],
    })
    const nvfp4Same = makeRun({
      id: 'nvfp4-1',
      version: 'v2l-evo-nvfp4',
      checkpoint_sha256: SHA_A,
      split: 'test',
      questions: 198,
      answered: 198,
      temperature: 0,
      measures: [{ category: 'all', metric: 'accuracy', value: 0.745, n: 147, of: 198 }],
    })
    const nvfp4DiffSlice = makeRun({
      id: 'nvfp4-2',
      version: 'v2l-evo-mlx-4bit',
      checkpoint_sha256: SHA_A,
      split: 'dev',
      questions: 50,
      answered: 50,
      temperature: 0.6,
      measures: [{ category: 'all', metric: 'accuracy', value: 0.82, n: 41, of: 50 }],
    })

    const zoo = buildModelZoo([bf16, nvfp4Same, nvfp4DiffSlice], [], { truthFilter: 'verified_consistent' })
    const bf16Entry = zoo.entries.find((e) => e.format === 'BF16')!
    const nvfp4Entry = zoo.entries.find((e) => e.format === 'NVFP4')!
    const mlxEntry = zoo.entries.find((e) => e.format === 'MLX-4bit')!

    const rows = buildComparisonRows(['gpqa_diamond'], [bf16Entry, nvfp4Entry, mlxEntry], new Map())
    expect(rows).toHaveLength(1)
    const [refCell, parityCell, mismatchCell] = rows[0]!.cells

    expect(refCell?.score).toBe(76)
    expect(refCell?.ci95).not.toBeNull()

    expect(parityCell?.comparable).toBe(true)
    expect(parityCell?.deltaPp).toBeCloseTo(-1.5, 1)

    expect(mismatchCell?.comparable).toBe(false)
    expect(mismatchCell?.deltaPp).toBeNull()
    expect(mismatchCell?.mismatchReasons.join(' ')).toContain('split')
    expect(mismatchCell?.mismatchReasons.join(' ')).toContain('slice')
    expect(compareProtocolSignatures(refCell!.reading!.protocol, parityCell!.reading!.protocol)).toEqual([])
  })

  test('supports arbitrary hierarchical N-dim slugs, collision-free axis labels, domain groups, and dataset coverage deduplication', () => {
    const dimRun = makeRun({
      id: 'ndim-1',
      benchmark: '',
      system: 'zen8',
      version: 'zen8-neural-moe-bf16',
      dimension_scores: {
        'science.physics': 64.2,
        'engineering.physics': 71.0,
        math: 88.5,
        coding: 79.4,
        biology: 72.1,
        chemistry: 68.0,
        medicine: 75.5,
        economics: 66.2,
        law: 70.3,
        harness: 81.1,
      },
      measures: [],
    })

    const datasetRun1 = makeRun({
      id: 'ds-1',
      kind: 'dataset',
      benchmark: '',
      dimension: 'science.physics',
      training_rows: 93700,
      license_partition: 'permissive',
      dataset_sha256: DATASET_SHA,
      decontam_proof_sha256: DECONTAM_SHA,
      trainable: true,
      sealed: false,
      measures: [],
    })
    // Duplicate dataset_sha256 must NOT double-count rows
    const datasetDup = { ...datasetRun1, id: 'ds-dup' }
    // Sealed / retracted datasets must be ignored
    const datasetSealed = { ...datasetRun1, id: 'ds-sealed', dataset_sha256: SHA_B, sealed: true }

    const zoo = buildModelZoo([dimRun, datasetRun1, datasetDup, datasetSealed], [], { truthFilter: 'verified_consistent' })
    expect(zoo.entries).toHaveLength(1)
    const entry = zoo.entries[0]!
    expect(entry.family).toBe('zen8')
    expect(entry.axisCount).toBe(10)

    const allAxes = collectAxes([entry], 'all')
    expect(allAxes).toHaveLength(10)
    expect(collectAxes([entry], 'science_math')).toContain('science.physics')
    expect(collectAxes([entry], 'science_math')).toContain('math')
    expect(collectAxes([entry], 'coding_terminal')).toContain('coding')
    expect(collectAxes([entry], 'coding_terminal')).toContain('harness')

    const labels = axisLabels(['science.physics', 'engineering.physics', 'law'])
    expect(labels[0]).not.toBe(labels[1])
    expect(labels[0]).toContain('sci.')
    expect(labels[1]).toContain('eng.')

    const subDomains = discoverSubDomains([entry])
    expect(subDomains.map((s) => s.id)).toContain('science')
    expect(subDomains.map((s) => s.id)).toContain('law')

    const cov = buildDatasetCoverage([datasetRun1, datasetDup, datasetSealed])
    const hit = matchDatasetCoverage('science.physics', cov)
    expect(hit?.rows).toBe(93700)
    expect(hit?.decontamVerified).toBe(true)
    expect(hit?.licensePartition).toBe('permissive')
    expect(formatCompactRows(93700)).toBe('93.7K')
  })

  test('builds Weight Sync Matrix strictly from observed live formats & served nodes with stale SHA detection', () => {
    const runs: RunRecord[] = [
      makeRun({
        id: 'bf16-latest',
        system: 'zen7',
        version: 'v2l-evo-bf16',
        checkpoint_sha256: SHA_A,
        when: '2026-12-20T10:00:00Z',
        ended: '2026-12-20T10:15:00Z',
      }),
      makeRun({
        id: 'nvfp4-stale',
        system: 'zen7',
        version: 'v2l-evo-nvfp4',
        checkpoint_sha256: SHA_B,
        when: '2026-12-19T10:00:00Z',
        ended: '2026-12-19T10:15:00Z',
      }),
    ]
    const served: ServedModelInventoryItem[] = [
      { model: 'zen7-v2l-evo-mlx-8bit', node: 'node-mac-1', format: 'MLX-8bit', online: true, source: 'device' },
      { model: 'zen7-v2l-evo-bf16', node: 'node-gpu-1', format: 'BF16', online: true, source: 'device' },
    ]

    const matrix = buildWeightSyncMatrix(runs, served, 'all')
    expect(matrix.formats).toEqual(['BF16', 'NVFP4', 'MLX-8bit'])
    expect(matrix.rows).toHaveLength(1)
    const row = matrix.rows[0]!
    expect(row.cells.BF16.status).toBe('synced_evaluated')
    expect(row.cells.BF16.servedNodes).toEqual(['node-gpu-1'])
    expect(row.cells.NVFP4.status).toBe('quant_pending_stale')
    expect(row.cells.NVFP4.staleReason).toContain(SHA_B.slice(0, 8))
    expect(row.cells['MLX-8bit'].status).toBe('served_pending_eval')
    expect(row.cells['MLX-8bit'].servedNodes).toEqual(['node-mac-1'])

    const facets = discoverLiveFacets(buildModelZoo(runs, served, { truthFilter: 'all' }).allEvaluatedEntries, served)
    expect(facets.families).toEqual(['zen7'])
    expect(facets.formats).toEqual(['BF16', 'NVFP4', 'MLX-8bit'])

    const compat = compatibleMachinesForFormat(
      [
        { id: 'node-gpu-1', online: true, backends: ['CUDA', 'CPU'] },
        { id: 'node-mac-1', online: true, backends: ['METAL', 'CPU'] },
        { id: 'node-off', online: false, backends: ['METAL', 'CPU'] },
      ],
      'MLX-8bit',
    )
    expect(compat).toEqual(['node-mac-1'])
  })
})
