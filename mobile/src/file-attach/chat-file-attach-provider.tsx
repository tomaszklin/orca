import { useMemo, type ReactNode } from 'react'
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
  const { available, isAttaching, attachFile } = useChatFileAttach({
    client: controller.client,
    connState: controller.connState,
    getConnectionId: controller.getActiveWorktreeConnectionId,
    // Read at attach time: test fakes of the controller carry no chat controller.
    getDraftKey: () => controller.nativeChatController.chatDraftKey,
    showToast: controller.showToast
  })
  // The camera goes through the chat's own image upload: preview, size fit, draft slot.
  const { attachImage } = controller.nativeChatImages
  const chatFileAttach = useMemo(
    () => ({ available, isAttaching, attachFile, takePhoto: () => void attachImage('camera') }),
    [available, isAttaching, attachFile, attachImage]
  )
  return (
    <ChatFileAttachContext.Provider value={chatFileAttach}>
      {children}
    </ChatFileAttachContext.Provider>
  )
}
