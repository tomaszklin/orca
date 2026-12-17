import type { ReactNode } from 'react'
import type { PluginDeclarativeProps } from '../../../../../shared/plugins/declarative/plugin-declarative-catalog'
import { Badge } from '../../ui/badge'
import { PluginDeclarativeIconGlyph } from './plugin-declarative-icons'

/** One list row: a button when the plugin handles presses, otherwise static content. */
export function PluginDeclarativeListItem({
  props,
  onPress,
  onBadgePress,
  badgeRef,
  trackRef,
  children
}: {
  props: PluginDeclarativeProps<'ListItem'>
  onPress: (() => void) | undefined
  onBadgePress?: () => void
  badgeRef?: (element: Element | null) => void
  trackRef: ((element: Element | null) => void) | undefined
  children: ReactNode
}): React.JSX.Element {
  const split = props.badge && props.title && onPress && onBadgePress
  const content = (
    <>
      {props.icon ? (
        <PluginDeclarativeIconGlyph
          name={props.icon}
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        />
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {split ? (
          <span className="flex min-w-0 items-center gap-1">
            <Badge asChild variant="projectLabel" data-label-style={props.labelStyle}>
              <button
                type="button"
                ref={badgeRef}
                disabled={props.disabled}
                onClick={onBadgePress}
                className="relative z-10 cursor-pointer underline-offset-2 hover:underline disabled:cursor-not-allowed"
              >
                {props.badge}
              </button>
            </Badge>
            <button
              ref={trackRef}
              type="button"
              disabled={props.disabled}
              aria-current={props.current || undefined}
              onClick={onPress}
              data-emphasized={props.emphasized}
              className="truncate text-left text-sm font-medium text-foreground outline-none after:absolute after:inset-0 after:cursor-pointer after:rounded-md focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50 disabled:after:cursor-not-allowed data-[emphasized=true]:text-base data-[emphasized=true]:font-semibold"
            >
              {props.title}
            </button>
          </span>
        ) : props.title ? (
          <span
            data-emphasized={props.emphasized}
            className="truncate text-sm text-foreground data-[emphasized=true]:text-base data-[emphasized=true]:font-semibold"
          >
            {props.title}
          </span>
        ) : null}
        {props.description ? (
          <span className="truncate text-xs text-muted-foreground">{props.description}</span>
        ) : null}
        {children}
      </span>
    </>
  )
  return (
    <li className="relative min-w-0">
      {onPress && !split ? (
        <button
          ref={trackRef}
          type="button"
          data-current={props.current ?? false}
          aria-current={props.current ? 'true' : undefined}
          disabled={props.disabled}
          onClick={onPress}
          className="flex w-full cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[current=true]:bg-accent"
        >
          {content}
        </button>
      ) : (
        <div
          data-current={props.current ?? false}
          aria-current={props.current ? 'true' : undefined}
          data-split={Boolean(split)}
          aria-disabled={split && props.disabled ? true : undefined}
          className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 data-[current=true]:bg-accent data-[split=true]:hover:bg-accent aria-disabled:opacity-50"
        >
          {content}
        </div>
      )}
      {props.barColor || props.accentBar ? (
        <span
          aria-hidden
          style={props.barColor ? { backgroundColor: props.barColor } : undefined}
          className="pointer-events-none absolute inset-y-1 start-0 w-1 rounded-full bg-ai-action-accent"
        />
      ) : null}
    </li>
  )
}
