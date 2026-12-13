import type { PluginChatMark } from '../../../../../shared/plugins/declarative/plugin-chat-context'
import { cn } from '@/lib/class-names'
import { PluginDeclarativeIconGlyph } from '../../plugins/declarative/plugin-declarative-icons'
import { usePluginChatMarks } from './plugin-chat-marks'

const TONE_TEXT: Record<PluginChatMark['tone'], string> = {
  neutral: 'text-muted-foreground',
  accent: 'text-primary',
  success: 'text-status-success',
  warning: 'text-status-warning-text',
  danger: 'text-destructive'
}

/** OrcaNext: the marks chat plugins put before a chat's tab title, e.g. a picked session status. */
export function PluginChatTitleMarks({
  sessionId
}: {
  sessionId: string | undefined
}): React.JSX.Element | null {
  const marks = usePluginChatMarks(sessionId)
  if (marks.length === 0) {
    return null
  }
  return (
    <>
      {marks.map((mark) => (
        <span
          key={`${mark.icon}:${mark.label}`}
          role="img"
          aria-label={mark.label}
          title={mark.label}
          className={cn('mr-1 inline-flex align-[-2px]', TONE_TEXT[mark.tone])}
        >
          <PluginDeclarativeIconGlyph name={mark.icon} className="size-3" />
        </span>
      ))}
    </>
  )
}
