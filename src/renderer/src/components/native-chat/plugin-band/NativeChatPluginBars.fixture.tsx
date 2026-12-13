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
        { type: 'Badge', props: { tone: 'accent' }, children: ['Working'] },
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

function scene(width: number) {
  return defineFixture({
    render: () => (
      <div style={{ width }} className="bg-chat-pane">
        <NativeChatPluginBarColumn>
          <PluginDeclarativeView flush tree={bar} onEvent={() => {}} />
        </NativeChatPluginBarColumn>
        <RealComposer />
      </div>
    )
  })
}

export const narrow = scene(390)
export const medium = scene(720)
export const wide = scene(1100)
