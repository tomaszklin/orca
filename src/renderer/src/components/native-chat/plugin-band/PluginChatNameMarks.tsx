import { useEffect, useMemo, useState } from 'react'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { useAppStore } from '@/store/index'
import { ownWorkspaceValues } from '@/lib/workspace/ownership/own-workspace-entries'
import { useStructuredChatTabNaming } from '@/runtime/native-chat/naming/structured-conversation-name'
import { unmarkedChatName } from './plugin-chat-marks'

// OrcaNext one-off: take the old plugin emoji marks off open chats' names for the first ten
// minutes of one run, then never again. Remove this file once every install has run it.
const DONE_KEY = 'orcanext.chatNameMarksCleaned'
const RUN_MS = 10 * 60_000

export function PluginChatNameMarks(): React.JSX.Element | null {
  const [active, setActive] = useState(() => localStorage.getItem(DONE_KEY) !== '1')
  useEffect(() => {
    if (!active) {
      return
    }
    const done = setTimeout(() => {
      localStorage.setItem(DONE_KEY, '1')
      localStorage.removeItem('orcanext.pluginChatNameMarks.v2')
      setActive(false)
    }, RUN_MS)
    return () => clearTimeout(done)
  }, [active])
  return active ? <OpenChatNameMarkCleanups /> : null
}

function OpenChatNameMarkCleanups(): React.JSX.Element {
  // oxlint-disable-next-line app-store-performance/no-whole-hot-map-selector -- a one-off cleanup over every open chat, mounted for ten minutes once
  const tabsByWorktree = useAppStore((s) => s.unifiedTabsByWorktree)
  const chats = useMemo(() => {
    const bySession = new Map<string, Tab>()
    for (const tabs of ownWorkspaceValues(tabsByWorktree)) {
      for (const tab of tabs) {
        if (tab.contentType === 'agent-session') {
          bySession.set(tab.entityId, tab)
        }
      }
    }
    return [...bySession.values()]
  }, [tabsByWorktree])
  return (
    <>
      {chats.map((tab) => (
        <ChatNameMarkCleanup key={tab.entityId} tab={tab} />
      ))}
    </>
  )
}

function ChatNameMarkCleanup({ tab }: { tab: Tab }): null {
  const name = useStructuredChatTabNaming(tab).name
  useEffect(() => {
    const next = name === null ? null : unmarkedChatName(name)
    if (next !== null) {
      useAppStore.getState().setTabCustomTitle(tab.id, next)
    }
  }, [name, tab.id])
  return null
}
