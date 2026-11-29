import { useCallback, useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { ListRow } from '../components/list/ListGroup'
import { MobileSwitch } from '../components/controls/MobileSwitch'
import { SettingsScreen, SettingsSection } from '../settings/settings-screen-frame'
import { colors, pressedStyle, radii, spacing, typography } from '../theme/mobile-theme'
import { themedStyleSheet } from '../theme/themed-styles'
import { useMobileColorScheme } from '../theme/use-mobile-color-scheme'
import { RemoteGestureSettings } from './remote-gesture-settings'
import { voiceNativeModule } from './voice-native-module'

// Orca Voice fork: one log for every remote, the Puck, the Garmin watch and the headset, with a
// test mode in which presses are only named in the log (owner's request, 2026-11-29). The log is
// the file the remotes write through their core (RemoteHub.log), read again every second while shown.

const LINES = 300
const REFRESH_MS = 1000

type Source = 'all' | 'puck' | 'watch' | 'headset' | 'car' | 'voice'

const SOURCES: { id: Source; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'puck', label: 'Puck' },
  { id: 'watch', label: 'Watch' },
  { id: 'headset', label: 'Headset' },
  { id: 'car', label: 'Car' },
  { id: 'voice', label: 'Voice' }
]

/** Which remote a log line is about, from its first words (after "MM-dd HH:mm:ss.SSS "). */
export function remoteLineSource(line: string): Exclude<Source, 'all'> | null {
  const text = line.replace(/^\d\d-\d\d \S+ /, '')
  if (/^(TEST )?Puck/.test(text)) {
    return 'puck'
  }
  // A remote's commands start with its name: "Słuchawki → …", "Zegarek → …", "Auto → …".
  if (/^((TEST )?Słuchawki|Headset)/.test(text)) {
    return 'headset'
  }
  if (text.startsWith('Auto ')) {
    return 'car'
  }
  if (/^(Voice|Speech|Reply to)/.test(text)) {
    return 'voice'
  }
  if (
    /^((TEST )?Zegarek|From |Sessions to watch|Puck selection to watch|Send to watch|Watch|Listening|Connect IQ|App-wide)/.test(
      text
    )
  ) {
    return 'watch'
  }
  return null
}

export default function RemoteControlSettingsScreen() {
  useMobileColorScheme()
  const router = useRouter()
  const native = voiceNativeModule()
  const [testMode, setTestMode] = useState(() => native?.isRemoteTest() ?? false)
  const [source, setSource] = useState<Source>('all')
  const [lines, setLines] = useState<string[]>([])

  const refresh = useCallback(() => {
    setLines(native?.readRemoteLog(LINES) ?? [])
  }, [native])

  // Read again every second while the screen is shown, so a press appears as it happens.
  useFocusEffect(
    useCallback(() => {
      refresh()
      setTestMode(native?.isRemoteTest() ?? false)
      const timer = setInterval(refresh, REFRESH_MS)
      return () => clearInterval(timer)
    }, [refresh, native])
  )
  useEffect(refresh, [refresh])

  // Newest first.
  const shown: string[] = []
  for (let index = lines.length - 1; index >= 0; index--) {
    if (source === 'all' || remoteLineSource(lines[index]) === source) {
      shown.push(lines[index])
    }
  }

  return (
    <SettingsScreen title="Remote controls" onBack={() => router.back()}>
      <SettingsSection
        first
        title="TEST"
        footer="Presses on the Puck, watch or headset just show up in the log below, nothing else happens. Turns itself off when Orca restarts."
      >
        <ListRow
          title="Test mode"
          subtitle={testMode ? 'On' : 'Off'}
          accessory={
            <MobileSwitch
              accessibilityLabel="Test mode"
              value={testMode}
              disabled={!native}
              onValueChange={(next) => {
                native?.setRemoteTest(next)
                setTestMode(next)
              }}
            />
          }
        />
      </SettingsSection>
      <RemoteGestureSettings />
      <SettingsSection title="LOG" footer="Newest on top.">
        <View style={styles.filters}>
          {SOURCES.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: source === item.id }}
              onPress={() => setSource(item.id)}
              style={({ pressed }) => [
                styles.filter,
                source === item.id && styles.filterSelected,
                pressed && pressedStyle
              ]}
            >
              <Text style={[styles.filterText, source === item.id && styles.filterTextSelected]}>
                {item.label}
              </Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              native?.clearRemoteLog()
              refresh()
            }}
            style={({ pressed }) => [styles.filter, pressed && pressedStyle]}
          >
            <Text style={styles.filterText}>Clear</Text>
          </Pressable>
        </View>
        <View style={styles.log}>
          {shown.length === 0 ? (
            <Text style={styles.empty}>Nothing yet.</Text>
          ) : (
            shown.map((line, index) => (
              <Text
                key={`${index}-${line}`}
                selectable
                style={[styles.line, line.includes(' TEST ') && styles.testLine]}
              >
                {/* The date is the same all day; the time with milliseconds is what tells. */}
                {line.replace(/^\d\d-\d\d /, '')}
              </Text>
            ))
          )}
        </View>
      </SettingsSection>
    </SettingsScreen>
  )
}

const styles = themedStyleSheet(() => ({
  filters: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.sm,
    padding: spacing.md
  },
  filter: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  filterSelected: {
    backgroundColor: colors.textPrimary,
    borderColor: colors.textPrimary
  },
  filterText: {
    fontSize: typography.bodySize - 1,
    color: colors.textSecondary
  },
  filterTextSelected: {
    color: colors.bgPanel
  },
  log: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    gap: 2
  },
  line: {
    fontFamily: 'monospace',
    fontSize: 11,
    color: colors.textSecondary
  },
  testLine: {
    color: colors.textPrimary,
    fontWeight: '600' as const
  },
  empty: {
    fontSize: typography.bodySize - 1,
    color: colors.textMuted
  }
}))
