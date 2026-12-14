import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { findRenamableUnifiedTab } from '@/store/terminals/tabs/presentation/renamable-unified-tab'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'

/** OrcaNext: puts a chat on hold, Orca's Sleep for just this chat; the next message wakes it. */
export async function putStructuredChatOnHold(tabId: string): Promise<void> {
  const state = useAppStore.getState()
  const tab = findRenamableUnifiedTab(state.unifiedTabsByWorktree, tabId)
  const target = tab
    ? structuredAgentSessionTargetForHost(structuredAgentSessionOwnerForTab(state, tab))
    : null
  if (!tab || !target) {
    return
  }
  try {
    const { asleep } = await callRuntimeRpc<{ asleep: boolean }>(target, 'agentSession.sleep', {
      sessionId: tab.entityId
    })
    if (!asleep) {
      toast.info(
        translate(
          'orcanext.chatHold.busy',
          'This chat is still busy. Put it on hold once it is done.'
        )
      )
    }
  } catch (error) {
    console.warn('[chat-hold] put on hold failed', error)
    toast.error(translate('orcanext.chatHold.failed', "Couldn't put this chat on hold"))
  }
}
