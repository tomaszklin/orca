import { useRef, useState } from 'react'
import type { PluginDeclarativeProps } from '../../../../../shared/plugins/declarative/plugin-declarative-catalog'

type BoxProps = PluginDeclarativeProps<'Box'>

/** Validated px numbers or whole percents only, so nothing else reaches inline style. */
function sizeStyle(props: BoxProps): React.CSSProperties {
  return {
    width: props.width,
    height: props.height,
    minWidth: props.minWidth,
    minHeight: props.minHeight,
    maxWidth: props.maxWidth,
    maxHeight: props.maxHeight
  }
}

function borderOf(border: BoxProps['border']): string {
  if (border === true) {
    return 'neutral'
  }
  return border === false || border === undefined ? 'none' : border
}

/** A general layout container: flex row/column or equal-column grid, styled through theme tokens. */
export function PluginDeclarativeBox({
  props,
  children
}: {
  props: BoxProps
  children: React.ReactNode
}): React.JSX.Element {
  if (props.resizeTop && typeof props.height === 'string') {
    return (
      <ResizableBox
        props={props}
        label={props.resizeTop}
        initial={clampHeight(Number.parseFloat(props.height))}
      >
        {children}
      </ResizableBox>
    )
  }
  return <BoxSurface props={props}>{children}</BoxSurface>
}

function BoxSurface({
  props,
  children
}: {
  props: BoxProps
  children: React.ReactNode
}): React.JSX.Element {
  const layout = props.columns ? 'grid' : (props.direction ?? 'column')
  return (
    <div
      data-layout={layout}
      data-columns={props.columns ?? 'none'}
      data-gap={props.gap ?? 'none'}
      // The axis props override `padding` on their side only.
      data-padding-x={props.paddingX ?? props.padding ?? 'none'}
      data-padding-y={props.paddingY ?? props.padding ?? 'none'}
      data-margin={props.margin ?? 'none'}
      // Unset, as Row and Stack: a row centres; a column fills the width but buttons keep theirs.
      data-align={props.align ?? (layout === 'row' ? 'center' : 'default')}
      data-justify={props.justify ?? 'start'}
      data-wrap={props.wrap ?? false}
      data-grow={props.grow ?? 'unset'}
      data-shrink={props.shrink ?? 'unset'}
      data-scroll={props.scroll ?? 'none'}
      data-border={borderOf(props.border)}
      data-radius={props.radius ?? 'none'}
      data-background={props.background ?? 'none'}
      style={sizeStyle(props)}
      className="scrollbar-sleek box-border flex min-w-0 data-[align=center]:items-center data-[align=default]:items-stretch data-[align=default]:[&>[data-slot=button]]:self-start data-[align=end]:items-end data-[align=start]:items-start data-[align=stretch]:items-stretch data-[background=accent]:bg-[color-mix(in_srgb,var(--primary)_12%,var(--background))] data-[background=card]:bg-card data-[background=card]:text-card-foreground data-[background=danger]:bg-[color-mix(in_srgb,var(--destructive)_12%,var(--background))] data-[background=muted]:bg-muted data-[background=neutral]:bg-muted data-[background=success]:bg-status-success-background data-[background=warning]:bg-[color-mix(in_srgb,var(--status-warning)_14%,var(--background))] data-[border=accent]:border data-[border=accent]:border-primary data-[border=danger]:border data-[border=danger]:border-destructive data-[border=neutral]:border data-[border=neutral]:border-border data-[border=success]:border data-[border=success]:border-status-success-border data-[border=warning]:border data-[border=warning]:border-status-warning data-[columns=1]:grid-cols-1 data-[columns=2]:grid-cols-2 data-[columns=3]:grid-cols-3 data-[columns=4]:grid-cols-4 data-[columns=5]:grid-cols-5 data-[columns=6]:grid-cols-6 data-[gap=lg]:gap-4 data-[gap=md]:gap-3 data-[gap=sm]:gap-2 data-[gap=xs]:gap-1 data-[grow=false]:grow-0 data-[grow=true]:grow data-[justify=between]:justify-between data-[justify=center]:justify-center data-[justify=end]:justify-end data-[layout=column]:flex-col data-[layout=grid]:grid data-[layout=row]:flex-row data-[margin=lg]:m-4 data-[margin=md]:m-3 data-[margin=sm]:m-2 data-[margin=xs]:m-1 data-[padding-x=lg]:px-4 data-[padding-x=md]:px-3 data-[padding-x=sm]:px-2 data-[padding-x=xs]:px-1 data-[padding-y=lg]:py-4 data-[padding-y=md]:py-3 data-[padding-y=sm]:py-2 data-[padding-y=xs]:py-1 data-[radius=full]:rounded-full data-[radius=lg]:rounded-lg data-[radius=md]:rounded-md data-[radius=sm]:rounded-sm data-[scroll=both]:overflow-auto data-[scroll=both]:[scrollbar-gutter:stable] data-[scroll=x]:overflow-x-auto data-[scroll=y]:overflow-y-auto data-[scroll=y]:[scrollbar-gutter:stable] data-[shrink=false]:shrink-0 data-[shrink=true]:shrink data-[wrap=true]:flex-wrap [&>*]:min-w-0"
    >
      {children}
    </div>
  )
}

function clampHeight(height: number): number {
  return Math.min(80, Math.max(15, Math.round(height)))
}

function ResizableBox({
  props,
  label,
  initial,
  children
}: {
  props: BoxProps
  label: string
  initial: number
  children: React.ReactNode
}): React.JSX.Element {
  const [height, setHeight] = useState(initial)
  const drag = useRef<{ y: number; height: number; total: number } | null>(null)
  const resize = (next: number) => setHeight(clampHeight(next))
  return (
    <>
      <div
        role="separator"
        tabIndex={0}
        aria-label={label}
        aria-orientation="horizontal"
        aria-valuemin={15}
        aria-valuemax={80}
        aria-valuenow={height}
        className="group flex h-3 shrink-0 cursor-row-resize touch-none select-none items-center justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) {
            return
          }
          const handle = event.currentTarget
          const total = handle.parentElement?.clientHeight
          if (!total) {
            return
          }
          handle.setPointerCapture(event.pointerId)
          drag.current = { y: event.clientY, height, total }
        }}
        onPointerMove={(event) => {
          const start = drag.current
          if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) {
            return
          }
          resize(start.height + ((start.y - event.clientY) * 100) / start.total)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
            return
          }
          event.preventDefault()
          resize(height + (event.key === 'ArrowUp' ? 2 : -2))
        }}
        onDoubleClick={() => setHeight(initial)}
      >
        <span className="h-1 w-10 rounded-full bg-muted-foreground/40 group-hover:bg-muted-foreground group-active:bg-foreground" />
      </div>
      <BoxSurface props={{ ...props, height: `${height}%` }}>{children}</BoxSurface>
    </>
  )
}
