import { atom, Heading, read, Select, set, settings, Stack, Switch } from 'orca'
import type { Atom, PanelContext } from 'orca'

// The plugin's settings, here as well as in Settings → Plugins → Next Episode → Details.
const editorControl = atom(true)
const contextBar = atom(false)
const statusInBar = atom('iconName')

async function load() {
  const all = await settings.get()
  set(editorControl, all.editorControl !== false)
  set(contextBar, all.contextBar === true)
  set(statusInBar, typeof all.statusInBar === 'string' ? all.statusInBar : 'iconName')
}

export function setup(ctx: PanelContext) {
  void load()
  ctx.subscriptions.push(settings.onDidChange(() => void load()))
}

function toggle(key: string, state: Atom<boolean>) {
  return (value: boolean) => {
    set(state, value)
    void settings.set(key, value).catch(() => load())
  }
}

export default function Panel() {
  return (
    <Stack gap="md">
      <Heading>Next Episode</Heading>
      <Switch
        label="Unreal Editor control"
        checked={read(editorControl)}
        onChange={toggle('editorControl', editorControl)}
      />
      <Switch
        label="Context fill"
        checked={read(contextBar)}
        onChange={toggle('contextBar', contextBar)}
      />
      <Select
        label="Session status in the bar"
        value={read(statusInBar)}
        options={[
          { value: 'none', label: 'None' },
          { value: 'icon', label: 'Icon' },
          { value: 'iconName', label: 'Icon and name' }
        ]}
        onChange={(value) => {
          set(statusInBar, value)
          void settings.set('statusInBar', value).catch(() => load())
        }}
      />
    </Stack>
  )
}
