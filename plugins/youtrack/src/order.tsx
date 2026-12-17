import { atom, read, update } from 'orca'
import { status } from './state'

const orders = atom<Record<string, string[]>>('youtrack.listOrder', {}, { persist: 'plugin' })

function scope(parent: string) {
  return `${read(status)?.url}/${parent}`
}

export function ordered<T extends { id: string }>(parent: string, rows: T[]): T[] {
  const saved =
    read(orders)[scope(parent)] ??
    (parent === 'without-epic' ? read(orders)[scope('roots')] : undefined)
  if (!saved) {
    return rows
  }
  const rank = new Map(saved.map((id, index) => [id, index]))
  return [...rows].sort(
    (a, b) => (rank.get(a.id) ?? saved.length) - (rank.get(b.id) ?? saved.length)
  )
}

export function place(parent: string, ids: string[], id: string, before?: string) {
  const key = scope(parent)
  update(orders, (current) => {
    const next = [...new Set([...(current[key] ?? []), ...ids])]
    const siblings = next.filter((item) => item !== id)
    const index = before ? siblings.indexOf(before) : -1
    siblings.splice(index < 0 ? siblings.length : index, 0, id)
    return { ...current, [key]: siblings }
  })
}

export function move(parent: string, ids: string[], from: number, to: number) {
  if (from === to || !ids[from] || !ids[to]) {
    return
  }
  const key = scope(parent)
  update(orders, (current) => {
    const reordered = [...ids]
    const [dragged] = reordered.splice(from, 1)
    reordered.splice(to, 0, dragged)
    const visible = new Set(ids)
    const merged = [...new Set([...(current[key] ?? []), ...ids])]
    let index = 0
    // Filtered siblings keep their slots when a visible branch moves past them.
    const next = merged.map((id) => (visible.has(id) ? reordered[index++] : id))
    return { ...current, [key]: next }
  })
}
