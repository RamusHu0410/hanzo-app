/**
 * Pure hierarchical folder & file tree helpers for Hanzo Dataroom.
 * Merges server-supplied folder trees with document `folderPath` fields so
 * nested directories (`00_Executive_Deck/`, `01_Architecture_and_Factory/...`)
 * always browse deterministically.
 */

import type { DataroomDocument, DataroomFolderNode } from './api'

export interface BreadcrumbPart {
  label: string
  path: string
}

export function normalizeFolderPath(raw?: string | null): string {
  if (!raw) return ''
  return raw
    .split('/')
    .map((seg) => seg.trim())
    .filter(Boolean)
    .join('/')
}

export function folderBreadcrumbs(path: string): BreadcrumbPart[] {
  const clean = normalizeFolderPath(path)
  if (!clean) return []
  const parts = clean.split('/')
  return parts.map((label, idx) => ({
    label,
    path: parts.slice(0, idx + 1).join('/'),
  }))
}

interface MutableNode {
  name: string
  path: string
  folders: Map<string, MutableNode>
  documents: Map<string, DataroomDocument>
}

function ensureFolder(root: MutableNode, folderPath: string): MutableNode {
  const clean = normalizeFolderPath(folderPath)
  if (!clean) return root
  let current = root
  let built = ''
  for (const part of clean.split('/')) {
    built = built ? `${built}/${part}` : part
    let next = current.folders.get(part)
    if (!next) {
      next = { name: part, path: built, folders: new Map(), documents: new Map() }
      current.folders.set(part, next)
    }
    current = next
  }
  return current
}

function insertExplicitFolder(root: MutableNode, node: DataroomFolderNode): void {
  const target = ensureFolder(root, node.path || node.name)
  for (const doc of node.documents) {
    target.documents.set(doc.id || `${target.path}/${doc.name}`, {
      ...doc,
      folderPath: normalizeFolderPath(doc.folderPath || target.path),
    })
  }
  for (const child of node.folders) {
    insertExplicitFolder(root, {
      ...child,
      path: child.path || (target.path ? `${target.path}/${child.name}` : child.name),
    })
  }
}

function freezeNode(node: MutableNode): DataroomFolderNode {
  const folders = [...node.folders.values()]
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map(freezeNode)
  const documents = [...node.documents.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  )
  return {
    name: node.name,
    path: node.path,
    folders,
    documents,
  }
}

/** Build a sorted root tree from a dataroom's documents and optional explicit folder hierarchy. */
export function buildFolderTree(
  documents: readonly DataroomDocument[],
  explicitFolders?: readonly DataroomFolderNode[],
): DataroomFolderNode {
  const root: MutableNode = { name: '', path: '', folders: new Map(), documents: new Map() }
  if (explicitFolders) {
    for (const folder of explicitFolders) {
      insertExplicitFolder(root, folder)
    }
  }
  for (const doc of documents) {
    const cleanPath = normalizeFolderPath(doc.folderPath)
    const target = ensureFolder(root, cleanPath)
    target.documents.set(doc.id || `${cleanPath}/${doc.name}`, {
      ...doc,
      folderPath: cleanPath,
    })
  }
  return freezeNode(root)
}

/** Find a folder node at `folderPath` inside `tree` (empty path returns `tree`). */
export function findFolderNode(tree: DataroomFolderNode, folderPath: string): DataroomFolderNode {
  const clean = normalizeFolderPath(folderPath)
  if (!clean) return tree
  let current = tree
  for (const seg of clean.split('/')) {
    const next = current.folders.find((f) => f.name === seg)
    if (!next) return current
    current = next
  }
  return current
}

/** Count total documents inside a folder node recursively. */
export function countTreeDocuments(node: DataroomFolderNode): number {
  let total = node.documents.length
  for (const child of node.folders) {
    total += countTreeDocuments(child)
  }
  return total
}

/** Human-readable byte size (`2.4 MB`, `180 KB`, `—`). */
export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}
