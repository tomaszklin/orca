import { useEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Pause, Play, Square } from 'lucide-react-native'
import { spacing, typography } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { useReaderControls } from './reader-controls'
import { pauseReading, playReading, stopReading, useReaderState } from './reply-speaker'
import { useAutoReadReplies } from './use-auto-read-replies'

const MAIN_PILL = { reading: 'Pause', paused: 'Resume', stopped: 'Play' }

/**
 * Mounted once above the navigator: drives auto-read and the reading buttons, and while a reply is
 * being read shows Pause and Stop in a bar of its own at the top of the screen. The bar takes the
 * status bar area and pushes every screen down by its height (reported through onHeightChange), so
 * it never covers a screen's header — including the pages the desktop serves, which the shell cannot
 * add controls to. With messages only waiting, Play reads them and Stop marks them as read, as the
 * notification exists only with screen-off reading.
 */
export function ReplyReaderBar({
  onHeightChange
}: {
  onHeightChange: (height: number) => void
}): React.JSX.Element | null {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  useAutoReadReplies()
  useReaderControls()
  const state = useReaderState()
  const insets = useSafeAreaInsets()
  const idle = state === 'idle'
  useEffect(() => {
    if (idle) {
      onHeightChange(0)
    }
  }, [idle, onHeightChange])
  if (idle) {
    return null
  }
  const reading = state === 'reading'
  return (
    <View
      style={[
        styles.bar,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right
        }
      ]}
      onLayout={(event) => onHeightChange(event.nativeEvent.layout.height)}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${MAIN_PILL[state]} reading`}
        hitSlop={8}
        style={styles.pill}
        onPress={() => (reading ? pauseReading('Pause pill') : playReading('Play pill'))}
      >
        {reading ? (
          <Pause size={12} color={colors.textPrimary} />
        ) : (
          <Play size={12} color={colors.textPrimary} />
        )}
        <Text style={styles.label}>{MAIN_PILL[state]}</Text>
      </Pressable>
      {/* With messages only waiting too: Stop marks them as read. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Stop reading and mark what waits as read"
        hitSlop={8}
        style={styles.pill}
        onPress={() => stopReading('Stop pill')}
      >
        <Square size={12} color={colors.textPrimary} />
        <Text style={styles.label}>Stop</Text>
      </Pressable>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  bar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingBottom: spacing.xs,
    backgroundColor: colors.bgPanel,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    backgroundColor: colors.bgRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle
  },
  label: {
    fontSize: typography.metaSize,
    fontWeight: '600',
    color: colors.textPrimary
  }
}))
