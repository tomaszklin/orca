import { CirclePause } from 'lucide-react'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { putStructuredChatOnHold } from './structured-chat-hold'

/** OrcaNext: "Put on Hold" for one chat; a chat on hold shows a pause until the next message. */
export function ChatHoldMenuItem({
  tabId,
  sessionId,
  menuKind = 'context'
}: {
  tabId: string
  sessionId: string
  menuKind?: 'context' | 'dropdown'
}): React.JSX.Element {
  const t = useTranslate()
  const paneKey = chatPaneKey(sessionId)
  const onHold = useAppStore((s) => typeof s.structuredChatSleptAtByPaneKey[paneKey] === 'number')
  const working = useAppStore((s) => s.agentStatusByPaneKey.get(paneKey)?.state === 'working')
  const Item = menuKind === 'context' ? ContextMenuItem : DropdownMenuItem
  return (
    <Item disabled={onHold || working} onSelect={() => void putStructuredChatOnHold(tabId)}>
      <CirclePause className="size-3.5" />
      {onHold
        ? t('orcanext.chatHold.onHold', 'On Hold')
        : t('orcanext.chatHold.put', 'Put on Hold')}
    </Item>
  )
}
