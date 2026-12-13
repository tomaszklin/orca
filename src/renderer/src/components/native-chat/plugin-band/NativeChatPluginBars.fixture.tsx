import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { PluginDeclarativeNode } from '../../../../../shared/plugins/declarative/plugin-declarative-catalog'
import { PluginDeclarativeView } from '../../plugins/declarative/PluginDeclarativeView'
import { RealComposer } from '../tools/tasks/dock/worker-dock-stack-fixture'
import { NativeChatPluginBarColumn } from './NativeChatPluginBars'

// Dev-only: a plugin chat bar (Next Episode's) above the real composer; their edges must line up.
const bar: PluginDeclarativeNode = {
  type: 'Row',
  props: { justify: 'between', gap: 'sm' },
  children: [
    {
      type: 'Row',
      props: { gap: 'md', align: 'center' },
      children: [
        {
          type: 'Select',
          props: {
            label: 'Session status',
            appearance: 'badge',
            tone: 'warning',
            value: 'hold',
            onChange: { $callback: 'status' },
            options: [
              { value: 'agent', label: 'Working', icon: 'zap' },
              { value: 'hold', label: 'Hold', icon: 'pause' },
              { value: 'closed', label: 'Closed', icon: 'stop' },
              { value: 'dropped', label: 'Dropped', icon: 'close' }
            ]
          },
          children: []
        },
        {
          type: 'Row',
          props: { gap: 'sm', align: 'center' },
          children: [
            {
              type: 'Box',
              props: { width: 72, direction: 'column' },
              children: [
                {
                  type: 'Progress',
                  props: { label: 'Context used', labelHidden: true, value: 74 },
                  children: []
                }
              ]
            },
            { type: 'Text', props: { size: 'xs', tone: 'warning' }, children: ['74%'] }
          ]
        }
      ]
    },
    {
      type: 'Row',
      props: { gap: 'sm' },
      children: [
        { type: 'Button', props: { variant: 'ghost', size: 'xs' }, children: ['± +120 -8'] },
        {
          type: 'Button',
          props: { variant: 'outline', size: 'xs', icon: 'play' },
          children: ['Editor']
        }
      ]
    }
  ]
}

// Radix opens a Select on a mouse pointerdown.
async function openStatus(frame: HTMLElement): Promise<void> {
  frame
    .querySelector('[aria-label="Session status"]')
    ?.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })
    )
  await new Promise((resolve) => setTimeout(resolve, 300))
}

function scene(width: number, interact?: (frame: HTMLElement) => Promise<void>) {
  return defineFixture({
    render: () => (
      <div style={{ width }} className="bg-chat-pane">
        <NativeChatPluginBarColumn>
          <PluginDeclarativeView flush tree={bar} onEvent={() => {}} />
        </NativeChatPluginBarColumn>
        <RealComposer />
      </div>
    ),
    interact
  })
}

export const narrow = scene(390)
export const medium = scene(720)
export const wide = scene(1100)
export const statusMenu = scene(720, openStatus)
