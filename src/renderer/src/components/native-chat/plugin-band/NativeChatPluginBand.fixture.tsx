import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NativeChatPluginBandTree } from './NativeChatPluginBand'
import type { PluginUiNode } from './use-native-chat-plugin-band'

const press = { plugin: 'demo-band', handle: 1 }
const ring = (color: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="${color}" stroke-width="8"/></svg>`
const button = (key: string, label: string, plain = true): PluginUiNode => ({
  type: 'Button',
  props: { key, label, ...(plain ? { plain: true } : {}) },
  press
})
const text = (value: string, props: Record<string, unknown> = {}): PluginUiNode => ({
  type: 'Text',
  props,
  children: [value]
})

// A band shaped like a mod's: context and cache on the left, Perforce and the editor on the right.
const tree: PluginUiNode = {
  type: 'Box',
  props: { justifyContent: 'space-between', alignItems: 'center' },
  children: [
    {
      type: 'Box',
      props: { alignItems: 'center', gap: 2 },
      children: [
        {
          type: 'Box',
          props: { alignItems: 'center', gap: 1 },
          children: [button('context', '▰▰▱▱▱'), text('41%', { dimColor: true })]
        },
        {
          type: 'Box',
          props: { alignItems: 'center', gap: 1 },
          children: [
            {
              type: 'Svg',
              props: { source: ring('#3fa34d'), alt: 'Cache: hot', width: 14, height: 14 }
            },
            text('hot', { color: 'success' })
          ]
        },
        button('status', '● Working')
      ]
    },
    {
      type: 'Box',
      props: { alignItems: 'center', gap: 2 },
      children: [
        {
          type: 'Box',
          props: { alignItems: 'center', gap: 1 },
          children: [
            button('p4', '±'),
            text('+128', { color: 'success' }),
            text('-7', { color: 'error' })
          ]
        },
        {
          type: 'Box',
          props: { alignItems: 'center', gap: 1 },
          children: [
            {
              type: 'Svg',
              props: { source: ring('#e0a020'), alt: 'Editor: building', width: 14, height: 14 }
            },
            button('editor', 'Editor', false)
          ]
        },
        button('more', 'More', false)
      ]
    }
  ]
}

export const band = defineFixture({
  width: 640,
  render: () => (
    <div className="px-3 py-1.5 text-xs text-muted-foreground">
      <NativeChatPluginBandTree node={tree} press={() => {}} />
    </div>
  )
})
