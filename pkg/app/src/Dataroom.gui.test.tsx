// @vitest-environment happy-dom
// Hanzo Dataroom — real @hanzo/gui + @hanzo/ui rendering test covering all 4 state families,
// Google Shared Drive link & sync, hierarchical folder-tree navigation, gated share links, and visitor link preview.
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount, tap, type Mounted } from '../vitest.real'
import { Dataroom } from './Dataroom'

let at: Mounted
let calls: Array<{ method: string; path: string; body?: unknown }>

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function settle(ms = 120) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function typeInto(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 40))
  })
}

beforeEach(() => {
  calls = []
})

afterEach(async () => {
  await at?.done()
  vi.unstubAllGlobals()
})

describe('Hanzo Dataroom (@hanzo/gui workspace)', () => {
  test('renders loading skeleton, empty state, and error state with working Retry recovery', async () => {
    let releaseLoading: (() => void) | null = null
    let attempt = 0
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'https://api.test').pathname
      calls.push({ method: init?.method ?? 'GET', path })
      if (attempt === 0) {
        await new Promise<void>((r) => {
          releaseLoading = r
        })
        attempt = 1
        return json({ error: 'Dataroom service temporarily unreachable' }, 500)
      }
      return json({ datarooms: [] })
    })

    at = await mount()
    await at.draw(
      createElement(Dataroom, {
        requestContext: { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch },
      }),
    )

    // Loading state
    expect(document.querySelector('[data-slot="dataroom-loading"]')).not.toBeNull()

    // Release -> Error state
    releaseLoading!()
    await settle(160)
    expect(document.querySelector('[data-slot="dataroom-error"]')).not.toBeNull()

    // Retry -> Empty state
    const retryBtn = document.querySelector('[data-slot="dataroom-error-action"]')!
    await tap(retryBtn)
    await settle(160)
    expect(document.querySelector('[data-slot="dataroom-empty"]')).not.toBeNull()
    expect(document.body.textContent).toContain('No data rooms yet')
  })

  test('supports Google Shared Drive link & sync, hierarchical folder tree navigation, and gated share link preview', async () => {
    let driveLinked = false
    let syncedOnce = false
    const links: Array<Record<string, unknown>> = [
      {
        id: 'lnk_seed',
        dataroomId: 'dr_1',
        name: 'Lead Investor Preview',
        url: 'https://dataroom.hanzo.ai/view/lnk_seed',
        emailRequired: true,
        allowDownload: false,
        enableWatermark: true,
        passwordProtected: false,
        viewCount: 7,
        active: true,
      },
    ]

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const parsedUrl = new URL(url, 'https://api.test')
      const path = parsedUrl.pathname
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method, path, body })

      if (method === 'GET' && path === '/v1/dataroom/datarooms') {
        return json({
          datarooms: [
            {
              id: 'dr_1',
              name: 'Series A Data Room',
              description: 'Confidential investor diligence package',
              documentCount: 3,
              drive: driveLinked
                ? {
                    linked: true,
                    sharedDrive: true,
                    driveId: 'gdrive_001',
                    driveName: 'Series A Shared Drive',
                    folderUrl: 'https://drive.google.com/drive/folders/gdrive_001',
                  }
                : null,
            },
          ],
        })
      }

      if (method === 'GET' && path === '/v1/dataroom/datarooms/dr_1') {
        return json({
          id: 'dr_1',
          name: 'Series A Data Room',
          description: 'Confidential investor diligence package',
          documentCount: 3,
          documents: [
            {
              id: 'doc_deck',
              name: 'Hanzo_Series_A_Deck.pdf',
              folderPath: '00_Executive_Deck',
              sizeBytes: 3_400_000,
              pageCount: 24,
              driveSynced: true,
            },
            {
              id: 'doc_arch',
              name: 'Factory_Architecture.pdf',
              folderPath: '01_Architecture_and_Factory',
              sizeBytes: 1_250_000,
              pageCount: 16,
              driveSynced: true,
            },
            {
              id: 'doc_spec',
              name: 'GPU_Mesh_Spec.pdf',
              folderPath: '01_Architecture_and_Factory/Specs',
              sizeBytes: 820_000,
              pageCount: 9,
              driveSynced: false,
            },
          ],
        })
      }

      if (method === 'GET' && path === '/v1/dataroom/datarooms/dr_1/drive') {
        return json(
          driveLinked
            ? {
                linked: true,
                sharedDrive: true,
                driveId: 'gdrive_001',
                driveName: 'Series A Shared Drive',
                folderUrl: 'https://drive.google.com/drive/folders/gdrive_001',
                lastSyncedAt: syncedOnce ? '2026-12-13T22:00:00Z' : null,
                pulled: syncedOnce ? 4 : undefined,
                updated: syncedOnce ? 2 : undefined,
                pushed: syncedOnce ? 1 : undefined,
              }
            : { linked: false, sharedDrive: false },
        )
      }

      if (method === 'POST' && path === '/v1/dataroom/datarooms/dr_1/drive/link') {
        driveLinked = true
        return json({
          linked: true,
          sharedDrive: true,
          driveId: 'gdrive_001',
          driveName: 'Series A Shared Drive',
          folderUrl: 'https://drive.google.com/drive/folders/gdrive_001',
        })
      }

      if (method === 'POST' && path === '/v1/dataroom/datarooms/dr_1/drive/sync') {
        syncedOnce = true
        return json({
          pulled: 4,
          updated: 2,
          pushed: 1,
          totalFiles: 3,
          lastSyncedAt: '2026-12-13T22:00:00Z',
          status: 'synced',
        })
      }

      if (method === 'GET' && path === '/v1/dataroom/links') {
        return json({ links })
      }

      if (method === 'POST' && path === '/v1/dataroom/links') {
        const created = {
          id: 'lnk_new',
          dataroomId: body.dataroomId,
          name: body.name || 'New Link',
          url: 'https://dataroom.hanzo.ai/view/lnk_new',
          emailRequired: Boolean(body.emailRequired),
          allowDownload: Boolean(body.allowDownload),
          passwordProtected: Boolean(body.password),
          viewCount: 0,
          active: true,
        }
        links.unshift(created)
        return json(created, 201)
      }

      if (method === 'GET' && path === '/v1/dataroom/view/lnk_seed') {
        return json({
          linkId: 'lnk_seed',
          requiresAuth: true,
          emailRequired: true,
          passwordRequired: false,
          allowDownload: false,
          dataroom: { id: 'dr_1', name: 'Series A Data Room' },
          documents: [],
        })
      }

      if (method === 'POST' && path === '/v1/dataroom/view/lnk_seed/authenticate') {
        return json({
          linkId: 'lnk_seed',
          requiresAuth: false,
          authenticated: true,
          allowDownload: false,
          enableWatermark: true,
          viewerEmail: body?.email || 'partner@vc.com',
          dataroom: { id: 'dr_1', name: 'Series A Data Room' },
          documents: [
            {
              id: 'doc_deck',
              name: 'Hanzo_Series_A_Deck.pdf',
              folderPath: '00_Executive_Deck',
              sizeBytes: 3_400_000,
              pageCount: 24,
            },
          ],
        })
      }

      return json({})
    })

    at = await mount()
    await at.draw(
      createElement(Dataroom, {
        requestContext: { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch },
      }),
    )
    await settle(180)

    // Populated room & Drive banner (initially unlinked)
    expect(document.body.textContent).toContain('Series A Data Room')
    const linkBtn = document.querySelector('[data-slot="dataroom-drive-link-btn"]')!
    expect(linkBtn).not.toBeNull()

    // 1. Link Google Shared Drive
    await tap(linkBtn)
    await settle(160)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/dataroom/datarooms/dr_1/drive/link')).toBe(true)
    expect(document.querySelector('[data-slot="dataroom-drive-badge"]')?.textContent).toContain('Series A Shared Drive')

    // 2. Sync Drive Now and verify live counts
    const syncBtn = document.querySelector('[data-slot="dataroom-drive-sync-btn"]')!
    await tap(syncBtn)
    await settle(180)
    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/dataroom/datarooms/dr_1/drive/sync')).toBe(true)
    const countsText = document.querySelector('[data-slot="dataroom-drive-sync-counts"]')?.textContent ?? ''
    expect(countsText).toContain('Pulled: 4')
    expect(countsText).toContain('Updated: 2')
    expect(countsText).toContain('Pushed: 1')

    // 3. Navigate hierarchical folder tree into 01_Architecture_and_Factory and nested Specs
    const archFolder = document.querySelector('[data-slot="dataroom-folder-node"][data-folder-path="01_Architecture_and_Factory"]')!
    expect(archFolder).not.toBeNull()
    await tap(archFolder)
    await settle(120)
    expect(document.querySelector('[data-slot="dataroom-file-list"]')?.textContent).toContain('Factory_Architecture.pdf')
    expect(document.querySelector('[data-slot="dataroom-file-list"]')?.textContent).toContain('Specs/')
    expect(document.querySelector('[data-slot="dataroom-file-drive-badge"]')?.textContent).toContain('Drive synced')

    const specsRow = document.querySelector('[data-slot="dataroom-subfolder-row"][data-folder-path="01_Architecture_and_Factory/Specs"]')!
    await tap(specsRow)
    await settle(120)
    expect(document.querySelector('[data-slot="dataroom-file-list"]')?.textContent).toContain('GPU_Mesh_Spec.pdf')

    // 4. Switch to Share Links tab, open Link Preview, and unlock visitor auth gate
    await tap(document.querySelector('[data-slot="dataroom-tab-links"]')!)
    await settle(120)
    expect(document.body.textContent).toContain('Lead Investor Preview')

    await tap(document.querySelector('[data-slot="dataroom-link-preview-btn"]')!)
    await settle(160)
    expect(document.querySelector('[data-slot="dataroom-preview-gate"]')).not.toBeNull()

    const emailInput = document.querySelector<HTMLInputElement>('input[aria-label="Visitor email"]')!
    await typeInto(emailInput, 'partner@vc.com')
    await tap(document.querySelector('[data-slot="dataroom-preview-unlock-btn"]')!)
    await settle(160)

    expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/dataroom/view/lnk_seed/authenticate')).toBe(true)
    expect(document.querySelector('[data-slot="dataroom-preview-content"]')?.textContent).toContain('Hanzo_Series_A_Deck.pdf')

    // 5. Open watermarked PDF preview drawer with downloads disabled and verify page navigation
    expect(document.querySelector('[data-slot="workspace-bar"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="dataroom-toolbar"]')).not.toBeNull()
    await tap(document.querySelector('[data-slot="dataroom-preview-open-doc-doc_deck"]')!)
    await settle(120)
    expect(document.querySelector('[data-slot="dataroom-doc-preview"]')).not.toBeNull()
    const wmText = document.querySelector('[data-slot="dataroom-watermark-overlay"]')?.textContent ?? ''
    expect(wmText).toContain('partner@vc.com')
    expect(wmText).toContain('CONFIDENTIAL — DO NOT DISTRIBUTE')
    expect(document.querySelector('[data-slot="dataroom-preview-download-locked"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="dataroom-preview-page-indicator"]')?.textContent).toContain('Page 1 of 24')
    await tap(document.querySelector('[data-slot="dataroom-preview-next-page"]')!)
    await settle(80)
    expect(document.querySelector('[data-slot="dataroom-preview-page-indicator"]')?.textContent).toContain('Page 2 of 24')
  })

  test('creates a new data room with Link Google Shared Drive toggle enabled', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'https://api.test').pathname
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method, path, body })
      if (method === 'GET' && path === '/v1/dataroom/datarooms') return json({ datarooms: [] })
      if (method === 'POST' && path === '/v1/dataroom/datarooms') {
        return json({
          id: 'dr_new',
          name: body.name,
          description: body.description,
          documentCount: 0,
          documents: [],
          drive: body.linkGoogleDrive
            ? { linked: true, sharedDrive: true, driveName: `${body.name} Drive` }
            : null,
        }, 201)
      }
      if (method === 'GET' && path === '/v1/dataroom/datarooms/dr_new') {
        return json({ id: 'dr_new', name: 'Board Q4 Room', documentCount: 0, documents: [] })
      }
      if (method === 'GET' && path === '/v1/dataroom/datarooms/dr_new/drive') {
        return json({ linked: true, sharedDrive: true, driveName: 'Board Q4 Room Drive' })
      }
      return json({ links: [] })
    })

    at = await mount()
    await at.draw(
      createElement(Dataroom, {
        requestContext: { baseUrl: 'https://api.test', token: 'tk', fetchImpl: fetchMock as unknown as typeof fetch },
      }),
    )
    await settle(140)

    await tap(document.querySelector('[data-slot="dataroom-empty-action"]')!)
    await settle(100)
    const nameInput = document.querySelector<HTMLInputElement>('input[aria-label="Room name"]')!
    await typeInto(nameInput, 'Board Q4 Room')
    await tap(document.querySelector('[data-slot="dataroom-create-room-submit"]')!)
    await settle(160)

    const createCall = calls.find((c) => c.method === 'POST' && c.path === '/v1/dataroom/datarooms')
    expect(createCall?.body).toMatchObject({ name: 'Board Q4 Room', linkGoogleDrive: true })
    expect(document.body.textContent).toContain('Board Q4 Room')
  })
})
