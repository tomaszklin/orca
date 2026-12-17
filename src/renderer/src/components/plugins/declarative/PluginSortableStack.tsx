import { isValidElement, type ReactNode } from 'react'
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

type Move = (from: number, to: number) => void

// Share one grip gutter across all nested levels. The plugin indents its own row content.
const gutter = 'min-w-0 ps-4 [[data-sortable-branch]_&]:-ms-4'

function SortableBranch({
  id,
  count,
  onMove,
  children
}: {
  id: string
  count: number
  onMove: Move
  children: ReactNode
}) {
  const t = useTranslate()
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
    index
  } = useSortable({ id })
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
      data-sortable-branch=""
      className={`${gutter} relative data-[dragging=true]:z-20 data-[dragging=true]:rounded-md data-[dragging=true]:bg-background data-[dragging=true]:shadow-floating`}
    >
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
      {children}
    </div>
  )
}

export function PluginSortableStack({ children, onMove }: { children: ReactNode[]; onMove: Move }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const ids = children.map((child, index) =>
    isValidElement(child) && child.key !== null ? `key:${child.key}` : `#${index}`
  )
  if (ids.length < 2) {
    return (
      <div data-sortable-branch="" className={gutter}>
        {children}
      </div>
    )
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) {
          onMove(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
        }
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {ids.map((id, index) => (
          <SortableBranch key={id} id={id} count={ids.length} onMove={onMove}>
            {children[index]}
          </SortableBranch>
        ))}
      </SortableContext>
    </DndContext>
  )
}
