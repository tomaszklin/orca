import { MobileNativeChatComposer } from './MobileNativeChatComposer'
import type { MobileNativeChatComposerProps } from './mobile-native-chat-composer-props'
import { useMobileNativeChatDraft } from './drafts/mobile-native-chat-draft-store'
import { ForkChatCameraScope, useForkAttaching } from '../../../file-attach/use-fork-chat-files'

export function MobileNativeChatDraftComposer({
  draftKey,
  ...props
}: Omit<MobileNativeChatComposerProps, 'value'> & { draftKey: string | null }): React.JSX.Element {
  // Orca Voice fork: a file upload of the fork (ChatFileAttachContext) counts as attaching too.
  const isAttaching = useForkAttaching(props.isAttaching ?? false)
  // Orca Voice fork: this composer's + sheet offers the camera too.
  return (
    <ForkChatCameraScope.Provider value>
      <MobileNativeChatComposer
        {...props}
        isAttaching={isAttaching}
        value={useMobileNativeChatDraft(draftKey)}
      />
    </ForkChatCameraScope.Provider>
  )
}
