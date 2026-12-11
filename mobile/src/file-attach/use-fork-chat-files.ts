import { createContext, useContext } from 'react'
import { ChatFileAttachContext } from './chat-file-attach-context'

// Orca Voice fork: the chat composer's any-file attach, read from ChatFileAttachContext so the
// official composer files need only a line or two each.

/** Files for a chat the official + sheet skips (terminal-backed, or an older host). */
export function useForkChatFiles(
  officialFiles: (() => void) | undefined
): (() => void) | undefined {
  const attach = useContext(ChatFileAttachContext)
  return attach?.available && !officialFiles ? () => void attach.attachFile() : undefined
}

/** Marks the session chat's own composer: the camera's photo goes to its draft, not a queued message's. */
export const ForkChatCameraScope = createContext(false)

/** The camera next to Photos, in the session chat's own composer where it takes photos at all. */
export function useForkChatCamera(
  officialPhotos: (() => void) | undefined
): (() => void) | undefined {
  const attach = useContext(ChatFileAttachContext)
  const inScope = useContext(ForkChatCameraScope)
  return inScope && officialPhotos && attach?.available ? attach.takePhoto : undefined
}

/** The composer counts the fork's file upload as attaching, so a send waits for it. */
export function useForkAttaching(imagesAttaching: boolean): boolean {
  const attach = useContext(ChatFileAttachContext)
  return imagesAttaching || (attach?.isAttaching ?? false)
}
