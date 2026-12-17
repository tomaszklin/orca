import { atom, Box, Button, IconButton, read, Row, set, Text, update } from 'orca'
import { status } from './state'

export const reordering = atom(false)
const orders = atom<Record<string, string[]>>('youtrack.listOrder', {}, { persist: 'plugin' })

function scope(parent: string) {
  return `${read(status)?.url}/${parent}`
}

export function ordered<T extends { id: string }>(parent: string, rows: T[]): T[] {
  const saved = read(orders)[scope(parent)]
  if (!saved) {
    return rows
  }
  const rank = new Map(saved.map((id, index) => [id, index]))
  return [...rows].sort(
    (a, b) => (rank.get(a.id) ?? saved.length) - (rank.get(b.id) ?? saved.length)
  )
}

function move(parent: string, ids: string[], index: number, step: number) {
  const key = scope(parent)
  update(orders, (current) => {
    // Keep siblings hidden by a filter in their previous slots.
    const merged = [...new Set([...(current[key] ?? []), ...ids])]
    const from = merged.indexOf(ids[index])
    const to = merged.indexOf(ids[index + step])
    if (from === -1 || to === -1) {
      return current
    }
    const other = merged[to]
    merged[to] = merged[from]
    merged[from] = other
    return { ...current, [key]: merged }
  })
}

export function OrderToggle() {
  const active = read(reordering)
  return (
    <IconButton
      icon={active ? 'check' : 'layers'}
      label={active ? 'Done reordering' : 'Reorder epics and issues'}
      variant={active ? 'solid' : 'ghost'}
      size="xs"
      onPress={() => set(reordering, !active)}
    />
  )
}

export function OrderRow({
  parent,
  ids,
  index,
  title
}: {
  parent: string
  ids: string[]
  index: number
  title: string
}) {
  const id = ids[index]
  const epic = parent === 'roots'
  return (
    <Box
      direction="row"
      align="center"
      gap="xs"
      padding="xs"
      radius="md"
      background={epic ? 'muted' : 'none'}
    >
      <Box grow width={0}>
        <Text size="sm" truncate weight={epic ? 'semibold' : 'regular'}>
          {`${id}  ${title}`}
        </Text>
      </Box>
      <Row gap="none">
        <Button
          size="xs"
          variant="ghost"
          disabled={index === 0}
          tooltip={`Move ${id} up`}
          onPress={() => move(parent, ids, index, -1)}
        >
          ↑
        </Button>
        <Button
          size="xs"
          variant="ghost"
          disabled={index === ids.length - 1}
          tooltip={`Move ${id} down`}
          onPress={() => move(parent, ids, index, 1)}
        >
          ↓
        </Button>
      </Row>
    </Box>
  )
}
