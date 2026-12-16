import { useMemo } from 'react'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { PluginChatContext } from '../../../../../shared/plugins/declarative/plugin-chat-context'
import { useAppStore } from '@/store/index'
import {
  usePluginPanels,
  type ActivePluginPanel
} from '@/store/plugins/catalog/plugin-contribution-catalog'
import { usePluginFrameEntry } from '../../plugins/frames/use-plugin-frame-entry'
import { usablePluginFrameGuest } from '../../plugins/frames/plugin-frame-element'
import { PluginDeclarativePanel } from '../../right-sidebar/plugin-panels/declarative/PluginDeclarativePanel'
import { useNativeChatTabOwnerWorktreeId } from '../pane/ownership/use-native-chat-tab-owner'
import { structuredChatTabById } from '@/lib/agent-session/tab-identity/structured-chat-tab-index'
import { useStructuredChatTabNaming } from '@/runtime/native-chat/naming/structured-conversation-name'
import { setChatMarkedState, useChatUserState } from '../hold/chat-user-state'
import { putStructuredChatOnHold } from '../hold/structured-chat-hold'
import type { NativeChatStructuredComposerTransport } from '../composer/submit/native-chat-structured-composer-transport'

/** OrcaNext: plugin panels with `placement: "chat"`, drawn above this chat's prompt with the chat as `ctx.chat`. */
export function NativeChatPluginBars({
  sessionId,
  agent,
  tabId,
  transport
}: {
  sessionId: string
  agent: string
  tabId: string
  transport: NativeChatStructuredComposerTransport | undefined
}): React.JSX.Element | null {
  const pluginSystemEnabled = useAppStore((s) => s.settings?.pluginSystemEnabled === true)
  const panels = usePluginPanels()
  const bars = useMemo(
    () => (pluginSystemEnabled ? panels.filter((panel) => panel.placement === 'chat') : []),
    [panels, pluginSystemEnabled]
  )
  const status = useAppStore(
    (s) => s.agentStatusByPaneKey.get(chatPaneKey(sessionId))?.state ?? null
  )
  const workspaceId = useNativeChatTabOwnerWorktreeId(tabId)
  const tab = useAppStore((s) =>
    workspaceId ? structuredChatTabById(s.unifiedTabsByWorktree, workspaceId, tabId) : undefined
  )
  const naming = useStructuredChatTabNaming(tab)
  // The tab strip's order: a name the user gave in the chat wins over the tab's own custom label.
  const title =
    (naming.userNamed && naming.name ? null : tab?.customLabel) || naming.name || tab?.label || null
  const userState = useChatUserState(sessionId)
  const usage = transport?.contextUsage ?? null
  const chat = useMemo<PluginChatContext>(
    () => ({
      sessionId,
      agent,
      title,
      status,
      context: usage
        ? {
            usedTokens: usage.usedTokens,
            windowTokens: usage.windowTokens,
            percentage: usage.percentage,
            estimated: usage.estimated
          }
        : null,
      workspaceId,
      userState
    }),
    [agent, sessionId, title, status, usage, workspaceId, userState]
  )
  if (bars.length === 0) {
    return null
  }
  return (
    <NativeChatPluginBarColumn>
      {bars.map((panel) => (
        <NativeChatPluginBar key={panel.tabKey} panel={panel} chat={chat} tabId={tabId} />
      ))}
    </NativeChatPluginBarColumn>
  )
}

/** The composer card's column: its gutter sits outside the column's max width, as the composer's does.
 *  The dock floats over the transcript and ignores clicks, so the bar takes them back on an opaque strip. */
export function NativeChatPluginBarColumn({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="px-[max(calc(var(--spacing)*3),var(--native-chat-scrollbar-track-reserve,0px))] pb-1.5 sm:px-[max(calc(var(--spacing)*4),var(--native-chat-scrollbar-track-reserve,0px))]">
      <div className="pointer-events-auto mx-auto flex w-full max-w-(--chat-content-max-width) flex-col rounded-md bg-chat-canvas">
        {children}
      </div>
    </div>
  )
}

function NativeChatPluginBar({
  panel,
  chat,
  tabId
}: {
  panel: ActivePluginPanel
  chat: PluginChatContext
  tabId: string
}): React.JSX.Element | null {
  const { entry, markUnresponsive, remountGone } = usePluginFrameEntry(
    'panel',
    panel.pluginKey,
    panel.id
  )
  const guest = usablePluginFrameGuest(entry.status === 'ready' ? entry.guest : undefined)
  if (entry.status !== 'ready' || entry.ui !== 'components' || !guest) {
    return null
  }
  // One guest per chat: the same bar in two chats must not share its page or its draw report.
  const barKey = `${panel.tabKey}:chat:${chat.sessionId}`
  const frameKey = `${barKey}:${entry.revision}`
  return (
    <PluginDeclarativePanel
      key={guest.dev ? `${barKey}:dev` : frameKey}
      tabKey={barKey}
      hotReload={guest.dev === true}
      panelId={panel.id}
      title={panel.title}
      guest={guest}
      frameKey={frameKey}
      sessionToken={entry.sessionToken}
      onUnresponsive={markUnresponsive}
      onGuestGone={remountGone}
      visible
      chat={chat}
      onChatState={(state) => {
        // Hold is Orca's Sleep for this chat; a mark gives way to it.
        setChatMarkedState(chat.sessionId, state === 'hold' ? null : state)
        if (state === 'hold') {
          void putStructuredChatOnHold(tabId)
        }
      }}
    />
  )
}
