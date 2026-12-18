import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'

vi.mock('@hanzo/i18n/react', () => ({
  useI18n: () => ({
    t: (s: string, params?: Record<string, string | number>) =>
      params
        ? s.replace(/\{(\w+)\}/g, (_, k) => (k in params ? String(params[k]) : `{${k}}`))
        : s,
  }),
}))

vi.mock('@hanzo/ui', () => {
  const wrap = (tag: string) => ({ children, ...rest }: { children?: ReactNode; [k: string]: unknown }) =>
    createElement(tag, { 'data-slot': rest['data-slot'] }, children)
  return {
    Badge: wrap('span'),
    Box: wrap('div'),
    Button: wrap('button'),
    Input: ({ value, ...rest }: { value?: string; [k: string]: unknown }) =>
      createElement('input', { value, readOnly: true, 'data-slot': rest['data-slot'] }),
    Separator: () => createElement('hr'),
    Tabs: wrap('div'),
    TabsList: wrap('div'),
    TabsTrigger: wrap('button'),
    Text: wrap('span'),
    XStack: wrap('div'),
    YStack: wrap('div'),
  }
})

vi.mock('lucide-react', () => {
  const icon = () => createElement('svg')
  return {
    Check: icon,
    Copy: icon,
    Cpu: icon,
    Gauge: icon,
    HeartHandshake: icon,
    Play: icon,
    RefreshCw: icon,
    Share2: icon,
    ShieldCheck: icon,
    Terminal: icon,
    Trophy: icon,
    ArrowLeft: icon,
    ArrowUpRight: icon,
  }
})

vi.mock('@hanzo/ui/chat', () => ({
  SidebarItem: ({ children }: { children?: ReactNode }) => createElement('li', null, children),
  SidebarSection: ({ children }: { children?: ReactNode }) => createElement('section', null, children),
}))

vi.mock('./open', () => ({ showSettings: vi.fn() }))
vi.mock('./lib/api', () => ({ api: () => 'https://api.hanzo.ai' }))
vi.mock('./lib/session', () => ({ bearer: () => null, org: () => null }))

import {
  DEFAULT_RESEARCH_ALLOCATION_PCT,
  ONE_LINE_LINK_COMMAND,
  formatMicroUSD,
  formatShareSummary,
  parseBenchmarkSharePath,
  trustTierLabel,
  type BenchmarkEntry,
} from './lib/benchmarks'
import { isSettingsPath, rows, settingsRowOf } from './Settings'
import { OpenNetworkPanel } from './OpenNetworkPanel'
import { BenchmarkLeaderboard } from './BenchmarkLeaderboard'

describe('Open Network, 20% Open-Research Allocation & Verified Benchmark Leaderboard', () => {
  test('defaults open-research allocation to 20% and wires leaderboard settings route', () => {
    expect(DEFAULT_RESEARCH_ALLOCATION_PCT).toBe(20)
    expect(rows().some((r) => r.id === 'leaderboard')).toBe(true)
    expect(isSettingsPath('/settings/leaderboard')).toBe(true)
    expect(isSettingsPath('/leaderboard')).toBe(true)
    expect(settingsRowOf('/settings/leaderboard')).toBe('leaderboard')
    expect(settingsRowOf('/leaderboard')).toBe('leaderboard')
  })

  test('parses shareable benchmark permalink paths and formats bragging-rights summary', () => {
    expect(parseBenchmarkSharePath('/leaderboard/bench/bench_0123456789abcdef')).toBe('bench_0123456789abcdef')
    expect(parseBenchmarkSharePath('/leaderboard/bench/bench_abc123?ref=x')).toBe('bench_abc123')
    expect(parseBenchmarkSharePath('/settings/leaderboard')).toBeNull()

    const sample: BenchmarkEntry = {
      id: 'bench_0123456789abcdef',
      rank: 1,
      work_id: 'wrk_123',
      work_kind: 'eval',
      device_id: 'dev_abc',
      display_name: 'jason-thor',
      gpu_vendor: 'nvidia',
      gpu_name: 'NVIDIA IGX Thor',
      gpu_arch: 'sm_121',
      gpu_count: 1,
      vram_mb: 131072,
      vram_gb: 128,
      runtime_backend: 'cuda',
      cpu_arch: 'arm64',
      ram_gb: 128,
      os: 'linux',
      model: 'zen7-coder',
      quant: 'nvfp4',
      engine_version: 'hanzo-engine/1.7.112',
      context_len: 4096,
      prefill_tok_per_sec: 1840.5,
      tok_per_sec: 142.8,
      ttft_ms: 34,
      total_tokens: 256,
      binary_version: 'hanzod/0.6.6',
      binary_short_sha: 'd8b9d12d4499',
      trust_tier: 'signed_binary',
      verified: true,
      share_url: '/leaderboard/bench/bench_0123456789abcdef',
      created_at: 1800000000,
    }
    const text = formatShareSummary(sample, 'https://hanzo.app')
    expect(text).toContain('Rank #1 on Hanzo')
    expect(text).toContain('142.8 tok/s')
    expect(text).toContain('NVIDIA IGX Thor (sm_121)')
    expect(text).toContain('Verified Executable')
    expect(text).toContain('https://hanzo.app/leaderboard/bench/bench_0123456789abcdef')
    expect(trustTierLabel('tee_attested')).toBe('TEE Attested')
    expect(trustTierLabel('signed_binary')).toBe('Verified Executable')
    expect(trustTierLabel('self_reported')).toBe('Self-Reported')
    expect(formatMicroUSD(200_000)).toBe('$0.2000')
  })

  test('renders OpenNetworkPanel with 1-line IGX Thor link command, 20% research split, and Mine & Earn benchmark CTA', () => {
    const html = renderToStaticMarkup(createElement(OpenNetworkPanel, { apiBase: 'https://api.hanzo.ai' }))
    expect(html).toContain(ONE_LINE_LINK_COMMAND.replace(/&/g, '&amp;'))
    expect(html).toContain('80% You · 20% Open Research')
    expect(html).toContain('Run Verified Network Benchmark (Mine &amp; Earn)')
    expect(html).toContain('NVIDIA IGX Thor (Linux arm64)')
  })

  test('renders BenchmarkLeaderboard with anti-tamper guarantee and Link your GPU CTA', () => {
    const html = renderToStaticMarkup(createElement(BenchmarkLeaderboard, { apiBase: 'https://api.hanzo.ai' }))
    expect(html).toContain('Fastest Tokens/sec · Verified Hardware Leaderboard')
    expect(html).toContain('Link your GPU &amp; Beat This')
    expect(html).toContain('Hardware Optimization Matrix')
    expect(html).toContain('Unverified or custom builds cannot climb the Verified Leaderboard')
  })
})
