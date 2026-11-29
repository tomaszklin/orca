import { z } from 'zod'
import { withoutNativeChatVisualDirectiveLines } from '../../../src/shared/native-chat/visuals/native-chat-visual-directive'

/** Orca Voice fork: the frames of a `nativeChat.subscribe` feed, as `chat-message-feeds.ts` reads them. */
export const frameSchema = z.looseObject({
  type: z.string().optional(),
  pending: z.boolean().optional(),
  error: z.string().optional(),
  messages: z
    .array(
      z.looseObject({
        id: z.string(),
        role: z.string(),
        timestamp: z.number().nullish(),
        blocks: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })).catch([])
      })
    )
    .catch([])
    .optional()
})
export type FrameMessage = NonNullable<z.infer<typeof frameSchema>['messages']>[number]

/** The prose of an assistant row, or null for reasoning, tool and user rows. */
export function assistantText(message: FrameMessage): string | null {
  if (message.role !== 'assistant') {
    return null
  }
  const text = message.blocks
    .flatMap((block) => (block.type === 'text' && block.text ? [block.text] : []))
    .join('\n\n')
  const spoken = withoutNativeChatVisualDirectiveLines(text).trim()
  return spoken.length > 0 ? spoken : null
}

/** How a final reply and the same message from the feed are recognised as one. */
export function sameMessageKey(text: string): string {
  return withoutNativeChatVisualDirectiveLines(text).replace(/\s+/g, ' ').trim().slice(0, 200)
}
