import type { ReactNode } from 'react'
import type { MobileSessionController } from '../session/use-mobile-session-controller'
import { ChatFileAttachContext } from './chat-file-attach-context'
import { useChatFileAttach } from './use-chat-file-attach'

/** Orca Voice fork: any-file attach for the session's chat composer (ChatFileAttachContext). */
export function ChatFileAttachProvider({
  controller,
  children
}: {
  controller: MobileSessionController
  children: ReactNode
}) {
  const chatFileAttach = useChatFileAttach({
    client: controller.client,
    connState: controller.connState,
    getConnectionId: controller.getActiveWorktreeConnectionId,
    // Read at attach time: test fakes of the controller carry no chat controller.
    getDraftKey: () => controller.nativeChatController.chatDraftKey,
    showToast: controller.showToast
  })
  return (
    <ChatFileAttachContext.Provider value={chatFileAttach}>
      {children}
    </ChatFileAttachContext.Provider>
  )
}
