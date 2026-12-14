import { useEffect, useMemo } from 'react'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { useAppStore } from '@/store/index'
import { ownWorkspaceValues } from '@/lib/workspace/ownership/own-workspace-entries'
import { useStructuredChatTabNaming } from '@/runtime/native-chat/naming/structured-conversation-name'
import {
  forgetPluginChatMark,
  markedChatName,
  useWrittenPluginChatMarks
} from './plugin-chat-marks'

/** OrcaNext: takes the old plugin emoji marks off open chats' names; renders nothing once done. */
export function PluginChatNameMarks(): React.JSX.Element | null {
  const written = useWrittenPluginChatMarks()
  return Object.keys(written).length > 0 ? <OpenChatNameMarkCleanups written={written} /> : null
}

function OpenChatNameMarkCleanups({
  written
}: {
  written: Record<string, string>
}): React.JSX.Element {
  // oxlint-disable-next-line app-store-performance/no-whole-hot-map-selector -- a one-off cleanup over every open chat, mounted only while marks remain
  const tabsByWorktree = useAppStore((s) => s.unifiedTabsByWorktree)
  const chats = useMemo(() => {
    const bySession = new Map<string, Tab>()
    for (const tabs of ownWorkspaceValues(tabsByWorktree)) {
      for (const tab of tabs) {
        if (tab.contentType === 'agent-session' && written[tab.entityId] !== undefined) {
          bySession.set(tab.entityId, tab)
        }
      }
    }
    return [...bySession.values()]
  }, [tabsByWorktree, written])
  return (
    <>
      {chats.map((tab) => (
        <ChatNameMarkCleanup key={tab.entityId} tab={tab} mark={written[tab.entityId]} />
      ))}
    </>
  )
}

function ChatNameMarkCleanup({ tab, mark }: { tab: Tab; mark: string }): null {
  const name = useStructuredChatTabNaming(tab).name
  useEffect(() => {
    if (name === null) {
      return
    }
    const next = markedChatName(name, mark, null)
    forgetPluginChatMark(tab.entityId)
    if (next !== null) {
      useAppStore.getState().setTabCustomTitle(tab.id, next)
    }
  }, [mark, name, tab.entityId, tab.id])
  return null
}
