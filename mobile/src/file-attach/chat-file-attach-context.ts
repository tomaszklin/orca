import { createContext } from 'react'

// Orca Voice fork. Kept apart from the hook so the composer can read it without the picker's
// Expo imports.

export type ChatFileAttach = {
  readonly available: boolean
  readonly isAttaching: boolean
  readonly attachFile: () => Promise<void>
  /** A new photo from the camera into the chat's draft, like a Photos pick. */
  readonly takePhoto?: () => void
}

/** Provided by the session screen, read by the chat composer's + sheet. */
export const ChatFileAttachContext = createContext<ChatFileAttach | null>(null)
