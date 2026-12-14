import { Ban, CircleCheck, CirclePause, Undo2 } from 'lucide-react'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { setChatMarkedState, useChatUserState } from './chat-user-state'
import { putStructuredChatOnHold } from './structured-chat-hold'

/** OrcaNext: a chat's user states in its tab and session row menus. */
export function ChatStateMenuItems({
  tabId,
  sessionId,
  menuKind = 'context'
}: {
  tabId: string
  sessionId: string
  menuKind?: 'context' | 'dropdown'
}): React.JSX.Element {
  const t = useTranslate()
  const state = useChatUserState(sessionId)
  const working = useAppStore(
    (s) => s.agentStatusByPaneKey.get(chatPaneKey(sessionId))?.state === 'working'
  )
  const Item = menuKind === 'context' ? ContextMenuItem : DropdownMenuItem
  return (
    <>
      <Item
        disabled={state === 'hold' || working}
        onSelect={() => {
          setChatMarkedState(sessionId, null)
          void putStructuredChatOnHold(tabId)
        }}
      >
        <CirclePause className="size-3.5" />
        {t('orcanext.chatState.putOnHold', 'Put on Hold')}
      </Item>
      <Item disabled={state === 'closed'} onSelect={() => setChatMarkedState(sessionId, 'closed')}>
        <CircleCheck className="size-3.5" />
        {t('orcanext.chatState.markClosed', 'Mark as Closed')}
      </Item>
      <Item
        disabled={state === 'dropped'}
        onSelect={() => setChatMarkedState(sessionId, 'dropped')}
      >
        <Ban className="size-3.5" />
        {t('orcanext.chatState.markDropped', 'Mark as Dropped')}
      </Item>
      {state === 'closed' || state === 'dropped' ? (
        <Item onSelect={() => setChatMarkedState(sessionId, null)}>
          <Undo2 className="size-3.5" />
          {t('orcanext.chatState.clear', 'Clear Status')}
        </Item>
      ) : null}
    </>
  )
}
