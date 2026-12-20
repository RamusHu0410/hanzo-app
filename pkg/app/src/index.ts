/**
 * @hanzo/app — Hanzo's app shell and its apps, once, for every Hanzo surface.
 *
 *   import { configure, Host } from '@hanzo/app'
 *   import { Shell } from '@hanzo/app/Shell'
 *   import { CalScheduler } from '@hanzo/app/CalScheduler'
 *
 * The root names what a host passes; each app is its own subpath, so a page
 * loads the apps it draws and no others.
 */
import { lazy } from 'react'
export { configure, where, site, brand } from './where'
export type { Addresses } from './where'
export { Host, Look, Rooms, useHost, useLook, useOrg, useRooms } from './host'
export type { Router, Link, HostProps, RoomsProps } from './host'
export { dispatchTabsAction } from './tabsAction'
export * from './lib/local-fs'
// Clean-room business workspace API clients & folder tree helpers (Node-safe, zero UI/RN imports;
// cross-platform GUI workspaces load via @hanzo/app/Dataroom, @hanzo/app/Esign, @hanzo/app/CapTable).
export * from './dataroom/api'
export * from './dataroom/tree'
export * from './esign/api'
export * from './captable/api'
export * from './memory/api'
export type { MemoryStudioProps } from './memory/MemoryStudio'
/** Lazy-loaded Memory Studio component (keeps `@hanzo/app` root safe to import in plain Node). */
export const MemoryStudio = lazy(() =>
  import('./memory/MemoryStudio').then((m) => ({ default: m.MemoryStudio })),
)
export * from './defi/api'
// Desktop UI loads through @hanzo/app/WindowControls and @hanzo/app/Editor; keep the root usable
// by Node tools without loading @hanzo/ui and React Native.
