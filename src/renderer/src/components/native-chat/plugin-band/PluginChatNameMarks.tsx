import { useEffect, useMemo } from 'react'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { PluginChatStatusMarks } from '../../../../../shared/plugins/declarative/plugin-chat-context'
import { useAppStore } from '@/store/index'
import { useStructuredChatTabNaming } from '@/runtime/native-chat/naming/structured-conversation-name'
import { markedChatName, notePluginChatMarkWritten, usePluginChatMarks } from './plugin-chat-marks'

function stateKey(state: string | null): keyof PluginChatStatusMarks | null {
  if (state === 'working' || state === 'done') {
    return state
  }
  return state === 'blocked' || state === 'waiting' ? 'waiting' : null
}

/** OrcaNext: keeps every open chat's name carrying its plugin mark; mounted once per window. */
export function PluginChatNameMarks(): React.JSX.Element | null {
  const marks = usePluginChatMarks()
  const tabsByWorktree = useAppStore((s) => s.unifiedTabsByWorktree)
  const chats = useMemo(() => {
    const bySession = new Map<string, Tab>()
    for (const tabs of Object.values(tabsByWorktree)) {
      for (const tab of tabs) {
        if (tab.contentType === 'agent-session' && !bySession.has(tab.entityId)) {
          bySession.set(tab.entityId, tab)
        }
      }
    }
    return [...bySession.values()]
  }, [tabsByWorktree])
  const idle =
    !marks.status && Object.keys(marks.own).length === 0 && Object.keys(marks.written).length === 0
  if (idle) {
    return null
  }
  return (
    <>
      {chats.map((tab) => (
        <ChatNameMark key={tab.entityId} tab={tab} />
      ))}
    </>
  )
}

function ChatNameMark({ tab }: { tab: Tab }): null {
  const sessionId = tab.entityId
  const state = useAppStore(
    (s) => s.agentStatusByPaneKey.get(chatPaneKey(sessionId))?.state ?? null
  )
  const { status, own, written } = usePluginChatMarks()
  const name = useStructuredChatTabNaming(tab).name
  const key = stateKey(state)
  // The chat's own mark, else its state's; undefined (state unknown, e.g. just after a restart)
  // leaves the name as it is.
  const mark = own[sessionId] ?? (status ? (key ? (status[key] ?? null) : undefined) : null)
  const carried = written[sessionId]
  useEffect(() => {
    // Unnamed chats wait: Orca's own naming skips a chat that already has a name.
    if (name === null || mark === undefined) {
      return
    }
    const next = markedChatName(name, carried, mark)
    notePluginChatMarkWritten(sessionId, mark)
    if (next !== null) {
      useAppStore.getState().setTabCustomTitle(tab.id, next)
    }
  }, [carried, mark, name, sessionId, tab.id])
  return null
}
