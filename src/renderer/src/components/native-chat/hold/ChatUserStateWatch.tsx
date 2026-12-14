import { useEffect, useRef } from 'react'
import { useAppStore } from '@/store/index'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { setChatMarkedState, useMarkedChatStates } from './chat-user-state'

/** OrcaNext: a closed or dropped chat that works again (your next message) loses the mark, as hold does. */
export function ChatUserStateWatch(): React.JSX.Element {
  const marked = useMarkedChatStates()
  return (
    <>
      {Object.keys(marked).map((sessionId) => (
        <MarkedChatWatch key={sessionId} sessionId={sessionId} />
      ))}
    </>
  )
}

function MarkedChatWatch({ sessionId }: { sessionId: string }): null {
  const working = useAppStore(
    (s) => s.agentStatusByPaneKey.get(chatPaneKey(sessionId))?.state === 'working'
  )
  const wasWorking = useRef(working)
  useEffect(() => {
    // Only a start counts: a chat marked while it works keeps the mark through that turn.
    if (working && !wasWorking.current) {
      setChatMarkedState(sessionId, null)
    }
    wasWorking.current = working
  }, [sessionId, working])
  return null
}
