import { Ban, CircleCheck, CirclePause } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  StateIndicatorTooltip,
  type StateIndicatorTooltipSide
} from '@/components/agent/status/StateIndicatorTooltip'
import type { ChatUserState } from './chat-user-state'

const GLYPH = {
  hold: { Icon: CirclePause, className: 'text-blue-500' },
  closed: { Icon: CircleCheck, className: 'text-muted-foreground' },
  dropped: { Icon: Ban, className: 'text-red-500' }
} as const

export function chatUserStateLabel(state: ChatUserState, t: Translate): string {
  switch (state) {
    case 'hold':
      return t('orcanext.chatState.hold', 'On Hold')
    case 'closed':
      return t('orcanext.chatState.closed', 'Closed')
    case 'dropped':
      return t('orcanext.chatState.dropped', 'Dropped')
  }
}

/** OrcaNext: a chat's user state glyph, in the place and size of AgentStateDot. */
export function ChatUserStateIcon({
  state,
  size = 'sm',
  tooltipSide,
  title
}: {
  state: ChatUserState
  size?: 'sm' | 'md'
  tooltipSide?: StateIndicatorTooltipSide
  /** null suppresses the tooltip where the label already shows. */
  title?: null
}): React.JSX.Element {
  const t = useTranslate()
  const label = chatUserStateLabel(state, t)
  const { Icon, className } = GLYPH[state]
  return (
    <StateIndicatorTooltip label={title === null ? null : label} side={tooltipSide}>
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center',
          size === 'md' ? 'h-3 w-3' : 'h-2.5 w-2.5'
        )}
        aria-label={label}
      >
        <Icon className={cn(className, size === 'md' ? 'size-3' : 'size-2.5')} aria-hidden="true" />
      </span>
    </StateIndicatorTooltip>
  )
}
