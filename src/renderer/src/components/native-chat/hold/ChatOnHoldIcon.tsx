import { Moon } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import {
  StateIndicatorTooltip,
  type StateIndicatorTooltipSide
} from '@/components/agent/status/StateIndicatorTooltip'

/** OrcaNext: whether a chat is on hold (asleep after Put on Hold or a workspace Sleep). */
export function useChatOnHold(sessionId: string | undefined): boolean {
  return useAppStore(
    (s) =>
      sessionId !== undefined &&
      typeof s.structuredChatSleptAtByPaneKey[chatPaneKey(sessionId)] === 'number'
  )
}

/** OrcaNext: an on-hold chat's glyph, in the place and size of AgentStateDot; the workspace Sleep moon. */
export function ChatOnHoldIcon({
  size = 'sm',
  tooltipSide
}: {
  size?: 'sm' | 'md'
  tooltipSide?: StateIndicatorTooltipSide
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('orcanext.chatHold.onHold', 'On Hold')
  return (
    <StateIndicatorTooltip label={label} side={tooltipSide}>
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center',
          size === 'md' ? 'h-3 w-3' : 'h-2.5 w-2.5'
        )}
        aria-label={label}
      >
        <Moon
          className={cn('text-muted-foreground', size === 'md' ? 'size-3' : 'size-2.5')}
          aria-hidden="true"
        />
      </span>
    </StateIndicatorTooltip>
  )
}
