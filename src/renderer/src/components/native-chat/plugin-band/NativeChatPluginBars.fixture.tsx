import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { PluginDeclarativeNode } from '../../../../../shared/plugins/declarative/plugin-declarative-catalog'
import { PluginDeclarativeView } from '../../plugins/declarative/PluginDeclarativeView'
import { RealComposer } from '../tools/tasks/dock/worker-dock-stack-fixture'
import { NativeChatPluginBarColumn } from './NativeChatPluginBars'

// Dev-only: a plugin chat bar (Next Episode's) above the real composer; their edges must line up.
// The editor logo stands in for the engine's (read from the workspace at run time): a dot in a turning arc.
const logo =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="18" fill="#888" opacity="0.6"/>' +
  '<g><animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="1.1s" repeatCount="indefinite"/>' +
  '<circle cx="50" cy="50" r="44" fill="none" stroke="#378add" stroke-width="8" stroke-dasharray="190 99" stroke-linecap="round"/></g></svg>'
const forceMark =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#e5484d"/>' +
  '<path d="M36 36L64 64M64 36L36 64" stroke="#fff" stroke-width="9" stroke-linecap="round"/></svg>'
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
          props: {
            variant: 'ghost',
            size: 'xs',
            svg: logo,
            tooltip: 'Unreal Editor: loading.',
            menu: [{ value: 'force', label: 'Force Close', svg: forceMark }],
            onSelect: { $callback: 'editor' }
          },
          children: ['Editor']
        }
      ]
    }
  ]
}

// Radix opens a Select or a DropdownMenu on a mouse pointerdown.
async function openOn(target: Element | null | undefined): Promise<void> {
  target?.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })
  )
  await new Promise((resolve) => setTimeout(resolve, 300))
}

const openStatus = (frame: HTMLElement) =>
  openOn(frame.querySelector('[aria-label="Session status"]'))
const openEditor = (frame: HTMLElement) =>
  openOn([...frame.querySelectorAll('button')].find((button) => button.textContent === 'Editor'))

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
export const editorMenu = scene(720, openEditor)
