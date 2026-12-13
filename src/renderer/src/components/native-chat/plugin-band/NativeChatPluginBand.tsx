import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/lib/class-names'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { useNativeChatPluginBand, type PluginUiNode } from './use-native-chat-plugin-band'

type Press = (press: { plugin: string; handle: number }, key: unknown) => void

// One terminal cell of the mods' layout, in pixels at text-xs.
const CELL_PX = 7
const STEP_PX: Record<string, number> = { xs: 2, sm: 4, md: 8, lg: 12, xl: 16 }
const NAMED_COLORS = new Set(['success', 'warning', 'error'])
const FLEX_DIRECTIONS = new Set(['row', 'column', 'row-reverse', 'column-reverse'])
const FLEX_WRAPS = new Set(['wrap', 'nowrap', 'wrap-reverse'])

const space = (value: unknown, cellPx = CELL_PX): number | undefined =>
  typeof value === 'number'
    ? value * cellPx
    : typeof value === 'string'
      ? STEP_PX[value]
      : undefined

const isFlexDirection = (value: unknown): value is CSSProperties['flexDirection'] =>
  typeof value === 'string' && FLEX_DIRECTIONS.has(value)
const isFlexWrap = (value: unknown): value is CSSProperties['flexWrap'] =>
  typeof value === 'string' && FLEX_WRAPS.has(value)
const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

function boxStyle(props: Record<string, unknown>): CSSProperties {
  // Undefined keys must stay out: React would clear the gap shorthand with `columnGap: ''`.
  const style: CSSProperties = {
    display: 'flex',
    minWidth: 0,
    flexDirection: isFlexDirection(props.flexDirection) ? props.flexDirection : 'row',
    alignItems: text(props.alignItems),
    justifyContent: text(props.justifyContent),
    flexWrap: isFlexWrap(props.flexWrap) ? props.flexWrap : undefined,
    flexGrow: typeof props.flexGrow === 'number' ? props.flexGrow : undefined,
    width: typeof props.width === 'number' ? props.width * CELL_PX : undefined,
    gap: space(props.gap),
    rowGap: space(props.rowGap, 4),
    columnGap: space(props.columnGap),
    marginTop: space(props.marginTop, 4)
  }
  return Object.fromEntries(Object.entries(style).filter(([, value]) => value !== undefined))
}

function svgSource(source: unknown): string | undefined {
  return typeof source === 'string'
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`
    : undefined
}

/** Draws one node of a mod's `vscode` tree; the band's frame is NativeChatPluginBand. */
export function NativeChatPluginBandTree({
  node,
  press
}: {
  node: PluginUiNode
  press: Press
}): ReactNode {
  if (typeof node === 'string') {
    return node
  }
  const props = node.props ?? {}
  // A mod's tree is positional: only a Button names itself, so a child's place is its key.
  const children = (node.children ?? []).map((child, place) => {
    const key =
      typeof child === 'object' && typeof child.props?.key === 'string'
        ? child.props.key
        : `#${place}`
    return <NativeChatPluginBandTree key={key} node={child} press={press} />
  })
  switch (node.type) {
    case 'engine':
      return null
    case 'Box':
      return <div style={boxStyle(props)}>{children}</div>
    case 'Text': {
      const color = typeof props.color === 'string' ? props.color : undefined
      const named = color !== undefined && NAMED_COLORS.has(color)
      return (
        <span
          className={cn(
            'whitespace-pre-wrap',
            color === 'success' && 'text-status-success',
            color === 'warning' && 'text-status-warning-text',
            color === 'error' && 'text-destructive',
            props.dimColor === true && 'text-muted-foreground',
            (props.bold === true || props.weight === 'semibold') && 'font-semibold',
            props.size === 'footnote' && 'text-2xs',
            props.size === 'heading' && 'text-sm',
            typeof props.wrap === 'string' && props.wrap.startsWith('truncate') && 'truncate'
          )}
          style={color && !named ? { color } : undefined}
        >
          {children}
        </span>
      )
    }
    case 'Button': {
      const label = typeof props.label === 'string' ? props.label : ''
      const handle = node.press
      return (
        <button
          type="button"
          disabled={!handle}
          onClick={() => handle && press(handle, props.key)}
          className={cn(
            'cursor-pointer rounded-sm whitespace-pre disabled:cursor-default',
            props.plain === true
              ? 'px-0.5 hover:text-foreground'
              : 'border border-border px-1.5 hover:bg-accent hover:text-accent-foreground',
            props.dimColor === true ? 'text-muted-foreground' : 'text-foreground'
          )}
        >
          {label}
        </button>
      )
    }
    case 'Svg': {
      const alt = typeof props.alt === 'string' ? props.alt : ''
      return (
        <img
          src={svgSource(props.source)}
          alt={alt}
          title={alt || undefined}
          width={typeof props.width === 'number' ? props.width : undefined}
          height={typeof props.height === 'number' ? props.height : undefined}
          className="shrink-0"
        />
      )
    }
    default:
      return <>{children}</>
  }
}

/** Claude Code mods' band above the prompt (statuses, context, Perforce, the editor...). */
export function NativeChatPluginBand({
  target,
  sessionId,
  redrawKey
}: {
  target: RuntimeClientTarget
  sessionId: string
  redrawKey: number
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element) {
      return
    }
    const observer = new ResizeObserver(([entry]) =>
      setColumns(Math.max(20, Math.floor((entry?.contentRect.width ?? 0) / CELL_PX)))
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const { tree, press } = useNativeChatPluginBand(target, sessionId, redrawKey, columns)
  return (
    <div
      ref={ref}
      className={cn(
        'mx-auto w-full max-w-(--chat-content-max-width) overflow-hidden text-xs text-muted-foreground',
        tree && 'px-3 pb-1.5 sm:px-4'
      )}
    >
      {tree && <NativeChatPluginBandTree node={tree} press={press} />}
    </div>
  )
}
