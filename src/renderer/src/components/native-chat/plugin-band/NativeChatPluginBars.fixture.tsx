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
          type: 'Row',
          props: { gap: 'none', align: 'center' },
          children: [
            { type: 'Badge', props: { tone: 'accent' }, children: ['Working'] },
            {
              type: 'IconButton',
              props: {
                icon: 'expand',
                label: 'Change the session status',
                size: 'xs',
                variant: 'ghost'
              },
              children: []
            }
          ]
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

const statusButton = (label: string, icon: string, solid = false): PluginDeclarativeNode => ({
  type: 'Button',
  props: { size: 'xs', variant: solid ? 'solid' : 'ghost', icon },
  children: [label]
})

// The status menu open over the bar, Hold picked.
const picking: PluginDeclarativeNode = {
  type: 'Stack',
  props: { gap: 'xs' },
  children: [
    {
      type: 'Row',
      props: { gap: 'xs', wrap: true },
      children: [
        statusButton('Working', 'zap'),
        statusButton('Hold', 'pause', true),
        statusButton('Closed', 'stop'),
        statusButton('Dropped', 'close')
      ]
    },
    bar
  ]
}

function scene(width: number, tree = bar) {
  return defineFixture({
    render: () => (
      <div style={{ width }} className="bg-chat-pane">
        <NativeChatPluginBarColumn>
          <PluginDeclarativeView flush tree={tree} onEvent={() => {}} />
        </NativeChatPluginBarColumn>
        <RealComposer />
      </div>
    )
  })
}

export const narrow = scene(390)
export const medium = scene(720)
export const wide = scene(1100)
export const statusMenu = scene(720, picking)
