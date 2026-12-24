// The reference App Mod: Local Cluster & Runtime Status.
//
// A host mounts it with one line at module scope, where it calls configure():
//
//   import { registerMod } from '@hanzo/mod'
//   import status from '@hanzo/example-status-mod'
//   registerMod(status)
//
// The shell then draws its mark on the rail, answers /status (and every path
// under it) with its Pane, and puts its Bar in the pane's top bar.

import { Activity } from 'lucide-react'
import { defineMod } from '@hanzo/mod'
import { Bar } from './Bar'
import { Pane } from './Pane'

export const statusMod = defineMod({
  id: 'status',
  title: 'Cluster Status',
  icon: Activity,
  path: '/status',
  Pane,
  Bar,
  capabilities: [],
})

export default statusMod

export { ago, health, readStatus, runtimeOf, summarize, STALE, type Health, type Runtime, type Status, type StatusClient } from './status'
