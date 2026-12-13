import {
  atom,
  Badge,
  Code,
  Heading,
  KeyValue,
  read,
  Row,
  set,
  settings,
  Stack,
  Switch,
  Text,
  type PanelContext
} from 'orca'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
type Values = {
  greeting: string
  notes: string
  refreshSeconds: number
  compact: boolean
  tone: Tone
}

const values = atom<Values | null>(null)

async function load(): Promise<void> {
  set(values, (await settings.get()) as Values)
}

export function setup(ctx: PanelContext): void {
  // Edits in Settings, or from this panel, arrive here.
  ctx.subscriptions.push(settings.onDidChange(() => void load()))
  void load()
}

export default function Panel() {
  const v = read(values)
  if (!v) {
    return <Text muted>Wczytywanie…</Text>
  }
  return (
    <Stack gap={v.compact ? 'xs' : 'md'}>
      <Row justify="between">
        <Heading>{v.greeting}</Heading>
        <Badge tone={v.tone}>{v.tone}</Badge>
      </Row>
      <Switch
        label="Tryb kompaktowy"
        checked={v.compact}
        onChange={(checked) => void settings.set('compact', checked)}
      />
      <KeyValue
        label="Ustawienia"
        items={[
          { label: 'Powitanie', value: v.greeting },
          { label: 'Odświeżanie', value: `${v.refreshSeconds} s` },
          { label: 'Kompaktowy', value: v.compact ? 'tak' : 'nie' },
          { label: 'Kolor', value: v.tone, tone: v.tone }
        ]}
      />
      {v.compact ? null : <Code block>{v.notes}</Code>}
      <Text size="xs" muted>
        Zmień wartości w Settings → Settings Demo, a panel odświeży się sam.
      </Text>
    </Stack>
  )
}
