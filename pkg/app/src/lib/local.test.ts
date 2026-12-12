import { describe, expect, test } from 'vitest'
import {
  ZEN7_LOCAL_CATALOG,
  canAccessZen7Variant,
  conversation,
  getZen7Variant,
  localRead,
  partOf,
  recommendLocalQuant,
  selectZen7VariantsForHardware,
} from './local'

const quiet = new Set(['…', 'Stopped.'])
const silent = (said: string) => quiet.has(said)
const file = (name: string) => ({ id: name, name, type: 'text/plain', size: 2 })

describe('the conversation a host engine is asked to continue', () => {
  test('is every turn that said something, then the new question', () => {
    const held = [
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: [{ type: 'text', text: 'Hello' }, { type: 'text', text: ' there' }] },
      { role: 'user', content: 'Stop me' },
      { role: 'assistant', content: 'Stopped.' },
      { role: 'user', content: 'Again' },
      { role: 'assistant', content: '…' },
      { role: 'system', content: 'ignored' },
    ]
    expect(conversation(held, 'What now?', silent)).toEqual([
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: 'Hello there' },
      { role: 'user', content: 'Stop me' },
      { role: 'user', content: 'Again' },
      { role: 'user', content: 'What now?' },
    ])
  })

  test('a first question is the whole conversation', () => {
    expect(conversation([], 'Hi', silent)).toEqual([{ role: 'user', content: 'Hi' }])
  })

  test('files that came with the question join it as parts', () => {
    const img = partOf(file('dot.png'), { image: 'data:image/png;base64,AA==' })
    expect(conversation([], 'What?', silent, [img, partOf(file('a.txt'), { text: 'hi' })])).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'What?' }, img, { type: 'text', text: 'a.txt:\nhi', file: file('a.txt') }] },
    ])
  })
})

describe('files in the conversation', () => {
  test('an earlier question keeps its files, and a long text file says it was cut', () => {
    const had = [{ type: 'text', text: 'Read this' }, partOf(file('a.txt'), { text: 'x'.repeat(100_001) })]
    const turns = conversation([{ role: 'user', content: had }, { role: 'assistant', content: 'Done.' }], 'And?', silent)
    expect(turns[0]).toEqual({ role: 'user', content: had })
    expect(had[1]).toMatchObject({ text: expect.stringMatching(/^a\.txt \(first 100,000 characters\):\n/) })
    expect((had[1] as { text: string }).text.length).toBeLessThan(100_100)
    expect(partOf(file('b.txt'), { text: 'short' })).toMatchObject({ text: 'b.txt:\nshort' })
  })
})

describe('what a signed-out reader can attach', () => {
  test('pictures and text are read here, anything else says to sign in, and big ones say too large', () => {
    expect(localRead({ name: 'a.png', type: 'image/png', size: 10 })).toBe('image')
    expect(localRead({ name: 'a.md', type: '', size: 10 })).toBe('text')
    expect(localRead({ name: 'a.pdf', type: 'application/pdf', size: 10 })).toMatch(/^Sign in to attach a\.pdf/)
    expect(localRead({ name: 'a.txt', type: 'text/plain', size: 2 * 1024 * 1024 })).toMatch(/too large/)
  })
})

describe('Zen 7 Local Private AI 4-variant registry', () => {
  const GIB = 1024 * 1024 * 1024

  test('registers all four Zen 7 variants with unified metadata and fail-closed Cyber gating', () => {
    expect(ZEN7_LOCAL_CATALOG.map((v) => v.id)).toEqual(['zen7', 'zen7-mini', 'zen7-coder', 'zen7-cyber'])
    expect(ZEN7_LOCAL_CATALOG.map((v) => v.name)).toEqual(['Zen 7', 'Zen 7 Mini', 'Zen 7 Coder', 'Zen 7 Cyber'])

    for (const v of ZEN7_LOCAL_CATALOG) {
      expect(v.capabilities).toEqual({ streamingReasoning: true, toolCalling: true })
      expect(v.neuralMemory.format).toBe('ZMDB v2')
      expect(v.neuralMemory.persistent).toBe(true)
      expect(v.neuralMemory.failClosedNamespace).toBe(true)
      expect(v.neuralMemory.sha256Verified).toBe(true)
      expect(v.speculative.defaultMode).toBe('adaptive-mtp')
      expect(v.speculative.drafterRevision).toBe('e45bb9529')
      expect(v.speculative.mtpDepth).toBe(2)
      expect(v.speculative.dflash2OptIn).toBe(true)
      expect(v.rollout.sha256RevisionPinned).toBe(true)
      expect(v.rollout.atomicUpgrade).toBe(true)
      expect(v.rollout.rollbackSupported).toBe(true)
    }

    const cyber = getZen7Variant('zen7-cyber')!
    expect(cyber.releaseStage).toBe('private-alpha')
    expect(cyber.authorizedOnly).toBe(true)
    expect(cyber.policyEngine).toBe('kai/nio')
    expect(canAccessZen7Variant(cyber, false)).toBe(false)
    expect(canAccessZen7Variant(cyber, true)).toBe(true)
    expect(getZen7Variant('zenlm/zen7-35b-a3b-GGUF')?.id).toBe('zen7')
    expect(getZen7Variant('zenlm/zen7-35b-a3b-mlx-4bit')?.id).toBe('zen7')
    expect(getZen7Variant('zenlm/zen7-coder')?.id).toBe('zen7-coder')
    expect(getZen7Variant('zen:zen7-mini')?.id).toBe('zen7-mini')
    expect(getZen7Variant('zen7')?.repo).toBe('zenlm/zen7-35b-a3b-GGUF')
  })

  test('recommends hardware-aware quantizations across Metal, CUDA, ROCm, and memory tiers', () => {
    const zen7 = getZen7Variant('zen7')!
    const mini = getZen7Variant('zen7-mini')!

    expect(recommendLocalQuant(zen7, 64 * GIB, 'metal')?.quantization).toBe('AFQ8')
    expect(recommendLocalQuant(zen7, 64 * GIB, 'cuda')?.quantization).toBe('Q8_0')
    expect(recommendLocalQuant(zen7, 24 * GIB, 'rocm')?.quantization).toBe('Q5_K_M')
    expect(recommendLocalQuant(zen7, 24 * GIB, 'metal')?.quantization).toBe('AFQ4')
    expect(recommendLocalQuant(zen7, 16 * GIB, 'cuda')?.quantization).toBe('Q4_K_M')
    expect(recommendLocalQuant(zen7, 8 * GIB, 'metal')).toBeNull()

    expect(recommendLocalQuant(mini, 8 * GIB, 'cuda')?.quantization).toBe('Q4_K_M')
    expect(recommendLocalQuant(mini, 4 * GIB, 'rocm')?.quantization).toBe('PQ2_0')

    const evaluated = selectZen7VariantsForHardware(16 * GIB, 'metal', { authorizedCyber: false })
    expect(evaluated).toHaveLength(4)
    expect(evaluated.find((r) => r.variant.id === 'zen7-cyber')?.accessible).toBe(false)
    expect(evaluated.find((r) => r.variant.id === 'zen7')?.accessible).toBe(true)
  })
})
