import { createContext, isValidElement, useContext, useId, useMemo, type ReactNode } from 'react'
import {
  closestCenter,
  DndContext,
  pointerWithin,
  PointerSensor,
  useDndMonitor,
  useSensor,
  useSensors,
  type CollisionDetection
} from '@dnd-kit/core'
import {
  hasSortableData,
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { PluginDeclarativeProps } from '../../../../../shared/plugins/declarative/plugin-declarative-catalog'
import type { PluginDeclarativeEmit } from './PluginDeclarativeControls'

type Move = (from: number, to: number) => void
const BranchRoot = createContext<{ id: string; direct: boolean } | null>(null)

const detectDrop: CollisionDetection = (args) => {
  const { active, droppableContainers } = args
  if (!hasSortableData(active)) {
    return []
  }
  const owner: unknown = active.data.current.owner
  if (typeof owner === 'string') {
    const roots = droppableContainers.filter((item) => item.data.current?.owner === null)
    const hit = pointerWithin({ ...args, droppableContainers: roots })[0]
    if (!hit) {
      return []
    }
    const accepts = hit.data?.droppableContainer.data.current?.accepts
    const child = pointerWithin({
      ...args,
      droppableContainers: droppableContainers.filter(
        (item) => item.data.current?.owner === hit.id && item.data.current.direct
      )
    })[0]
    if (hit.id !== owner) {
      return accepts ? [child ?? hit] : []
    }
    if (accepts && !child && active.data.current.direct) {
      return [hit]
    }
  }
  const group = active.data.current.sortable.containerId
  return closestCenter({
    ...args,
    droppableContainers: droppableContainers.filter(
      (item) => hasSortableData(item) && item.data.current.sortable.containerId === group
    )
  })
}

// Share one grip gutter across all nested levels. The plugin indents its own row content.
const gutter = 'min-w-0 ps-4 [[data-sortable-branch]_&]:-ms-4'

function SortableBranch({
  id,
  itemKey,
  accepts,
  share,
  count,
  onMove,
  children
}: {
  id: string
  itemKey: string
  accepts: boolean
  share: boolean
  count: number
  onMove: Move
  children: ReactNode
}) {
  const t = useTranslate()
  const owner = useContext(BranchRoot)
  const branch = useMemo(() => ({ id: owner?.id ?? id, direct: share }), [owner, id, share])
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
    activeIndex,
    index
  } = useSortable({
    id,
    data: { owner: owner?.id ?? null, direct: owner?.direct, itemKey, accepts }
  })
  const hint = t(
    'components.native-chat.queuedMessages.reorderHint',
    'Drag to reorder, or use the Up and Down arrow keys.'
  )
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: transform ? CSS.Translate.toString({ ...transform, x: 0 }) : undefined,
        transition
      }}
      data-dragging={isDragging}
      data-target={accepts && isOver && activeIndex === -1}
      data-sortable-branch=""
      className={`${gutter} relative rounded-md data-[dragging=true]:z-20 data-[dragging=true]:bg-background data-[dragging=true]:opacity-70 data-[dragging=true]:shadow-floating data-[target=true]:bg-accent data-[target=true]:ring-2 data-[target=true]:ring-ring data-[target=true]:ring-inset`}
    >
      {owner?.direct && isOver && activeIndex === -1 ? (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-ring" />
      ) : null}
      <span
        data-dragging={isDragging}
        className="absolute start-0 top-1 opacity-0 has-[:focus-visible]:opacity-100 data-[dragging=true]:opacity-100 [@media(hover:none)]:opacity-100 [[data-sortable-branch]:hover:not(:has([data-sortable-branch]:hover))>&]:opacity-100"
      >
        <Button
          ref={setActivatorNodeRef}
          type="button"
          variant="ghost-muted-inset"
          size="icon-xs"
          className="h-7 w-4 cursor-grab touch-none active:cursor-grabbing"
          {...attributes}
          {...listeners}
          aria-label={hint}
          aria-keyshortcuts="ArrowUp ArrowDown"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
              return
            }
            event.preventDefault()
            const to = index + (event.key === 'ArrowUp' ? -1 : 1)
            if (to >= 0 && to < count) {
              onMove(index, to)
            }
          }}
        >
          <GripVertical className="size-3.5" />
        </Button>
      </span>
      {share || owner?.direct ? (
        <BranchRoot.Provider value={branch}>{children}</BranchRoot.Provider>
      ) : (
        children
      )}
    </div>
  )
}

function SortableRows({
  ids,
  keys,
  targets,
  onMove,
  children
}: {
  ids: string[]
  keys: string[]
  targets?: Set<string>
  onMove: Move
  children: ReactNode[]
}) {
  useDndMonitor({
    onDragEnd({ active, over }) {
      if (!over || active.id === over.id) {
        return
      }
      const from = ids.indexOf(String(active.id))
      const to = ids.indexOf(String(over.id))
      if (from !== -1 && to !== -1) {
        onMove(from, to)
      }
    }
  })
  return (
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      {ids.map((id, index) => (
        <SortableBranch
          key={id}
          id={id}
          itemKey={keys[index]}
          count={ids.length}
          accepts={targets?.has(keys[index]) ?? false}
          share={Boolean(targets)}
          onMove={onMove}
        >
          {children[index]}
        </SortableBranch>
      ))}
    </SortableContext>
  )
}

export function PluginSortableStack({
  children,
  props,
  emit
}: {
  children: ReactNode[]
  props: PluginDeclarativeProps<'Stack'>
  emit: PluginDeclarativeEmit
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const owner = useContext(BranchRoot)
  const scope = useId()
  const keys = children.map((child, index) =>
    isValidElement(child) && child.key !== null ? String(child.key) : `#${index}`
  )
  const ids = keys.map((key) => `${scope}:${key}`)
  const reorder = props.onReorder?.$callback
  const transfer = props.onTransfer?.$callback
  const targets =
    !owner && transfer && props.transferTargets?.length ? new Set(props.transferTargets) : undefined
  if (ids.length < 2 && !owner && !targets) {
    return (
      <div data-sortable-branch="" className={gutter}>
        {children}
      </div>
    )
  }
  const rows = (
    <SortableRows
      ids={ids}
      keys={keys}
      targets={targets}
      onMove={(from, to) => {
        if (reorder) {
          emit(reorder, [from, to])
        }
      }}
    >
      {children}
    </SortableRows>
  )
  if (owner) {
    return rows
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detectDrop}
      onDragEnd={({ active, over }) => {
        const source: unknown = active.data.current?.itemKey
        const root: unknown = over?.data.current?.owner
        const destination = keys[ids.indexOf(typeof root === 'string' ? root : String(over?.id))]
        const before: unknown = over?.data.current?.itemKey
        if (
          transfer &&
          active.data.current?.owner &&
          (over?.data.current?.accepts ||
            (over?.data.current?.direct && root !== active.data.current.owner)) &&
          typeof source === 'string' &&
          typeof destination === 'string' &&
          targets?.has(destination)
        ) {
          emit(
            transfer,
            root && typeof before === 'string'
              ? [source, destination, before]
              : [source, destination]
          )
        }
      }}
    >
      {rows}
    </DndContext>
  )
}
