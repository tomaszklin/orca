import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { X } from 'lucide-react-native'
import { radii, spacing, typography } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { useVoiceUpdateStatus, voiceUpdateInstaller } from './voice-update-install'

const FINISHED_PHASES = {
  // Orca Voice fork: updates install only through Shizuku (owner, 2026-12-09).
  allow: { title: 'Start Shizuku to install updates', action: 'Open Shizuku' },
  // Shizuku opens the system installer; the button is for an install that was dismissed.
  ready: { title: 'Installing update', action: 'Install' },
  failed: { title: 'Update failed', action: 'Try again' }
}

/**
 * Mounted once above the navigator, so an update's progress shows over whatever screen is open,
 * including the pages the desktop serves.
 */
export function VoiceUpdateOverlay(): React.JSX.Element | null {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const status = useVoiceUpdateStatus()
  const insets = useSafeAreaInsets()
  // A quiet update shows in the update card, Settings and the notification instead.
  if (status.phase === 'idle' || ('quiet' in status && status.quiet)) {
    return null
  }
  const layer = [styles.layer, { bottom: insets.bottom + spacing.md }]
  if (status.phase === 'downloading') {
    return (
      <View pointerEvents="box-none" style={layer}>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: status.percent }}
          style={styles.card}
        >
          <View style={styles.row}>
            <View style={styles.text}>
              <Text style={styles.title}>Downloading update</Text>
            </View>
            <Text style={styles.value}>{status.percent}%</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${status.percent}%` }]} />
          </View>
        </View>
      </View>
    )
  }
  const { title, action } = FINISHED_PHASES[status.phase]
  return (
    <View pointerEvents="box-none" style={layer}>
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.text}>
            <Text style={styles.title}>{title}</Text>
            {status.phase === 'failed' ? (
              <Text style={styles.value} numberOfLines={2}>
                {status.message}
              </Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            onPress={() => voiceUpdateInstaller.install(status.url)}
          >
            <Text style={styles.actionLabel}>{action}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss update"
            hitSlop={8}
            style={({ pressed }) => pressed && styles.pressed}
            onPress={voiceUpdateInstaller.dismiss}
          >
            <X size={16} color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  layer: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg
  },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.surface,
    backgroundColor: colors.bgRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md
  },
  text: { flex: 1, minWidth: 0 },
  title: {
    fontSize: typography.bodySize,
    fontWeight: '600',
    color: colors.textPrimary
  },
  value: { fontSize: typography.metaSize, color: colors.textSecondary },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: colors.borderSubtle
  },
  fill: { height: '100%', backgroundColor: colors.textPrimary },
  action: {
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.textPrimary
  },
  actionLabel: {
    fontSize: typography.metaSize,
    fontWeight: '600',
    color: colors.bgBase
  },
  pressed: { opacity: 0.7 }
}))
