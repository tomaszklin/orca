import { useEffect, useRef, useState } from 'react'
import { Linking, Platform, Pressable, Text, View } from 'react-native'
import { pressedStyle, spacing } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { triggerSelection } from '../platform/haptics/haptics'
import { isConnectionOutage } from '../transport/connection/connection-health'
import { peekStoredHost } from '../host-screen/identity/use-host-screen-identity'
import type { HostScreenController } from '../host-screen/use-host-screen-controller'
import { HAL_WAKE_URL, halWakeUrl } from './host-wake-link'

// After the wake, Orca dials again this often until the computer answers or the watch ends.
const RECONNECT_EVERY_MS = 10_000
const WATCH_MS = 120_000

type WakeStep = 'idle' | 'waking' | 'no-answer' | 'no-hal'

/** Orca fork: under an unreachable computer's title, a Wake that asks the HAL 9000 app to wake it.
 *  Shown only on Android with HAL installed; Orca then keeps reconnecting for two minutes. */
export function HostWakeBanner({ controller }: { controller: HostScreenController }) {
  const styles = useThemedStyles(stylesSheet)
  const { connState, connectionVerdict, hostDisplay, hostId, reconnect } = controller
  const [halInstalled, setHalInstalled] = useState(false)
  const [step, setStep] = useState<WakeStep>('idle')
  const reconnectRef = useRef(reconnect)
  const connected = connState === 'connected'

  useEffect(() => {
    reconnectRef.current = reconnect
  }, [reconnect])

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return
    }
    let live = true
    Linking.canOpenURL(HAL_WAKE_URL)
      .then((can) => live && setHalInstalled(can))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (connected) {
      setStep('idle')
    }
  }, [connected])

  useEffect(() => {
    if (step !== 'waking') {
      return
    }
    const tick = setInterval(() => reconnectRef.current?.(), RECONNECT_EVERY_MS)
    const done = setTimeout(() => setStep('no-answer'), WATCH_MS)
    return () => {
      clearInterval(tick)
      clearTimeout(done)
    }
  }, [step])

  const offline = isConnectionOutage(connectionVerdict)
  if (!halInstalled || connected || (!offline && step === 'idle')) {
    return null
  }

  const wake = () => {
    triggerSelection()
    const host = peekStoredHost(hostId)
    const url = halWakeUrl({
      name: hostDisplay.title,
      machineName: host?.lastKnownMachineName,
      endpoint: host?.endpoint
    })
    Linking.openURL(url).then(
      () => setStep('waking'),
      () => setStep('no-hal')
    )
  }

  const message =
    step === 'waking'
      ? 'Waking the computer. Orca connects as soon as it is up.'
      : step === 'no-answer'
        ? 'The computer did not answer within 2 minutes. HAL shows why.'
        : step === 'no-hal'
          ? 'Could not open HAL.'
          : 'Computer asleep? HAL can wake it.'
  return (
    <View style={styles.banner}>
      <Text style={styles.text}>{message}</Text>
      {step === 'waking' ? null : (
        <View style={styles.actions}>
          <Pressable
            style={({ pressed }) => [styles.action, pressed && pressedStyle]}
            onPress={wake}
            accessibilityRole="button"
          >
            <Text style={styles.actionText}>{step === 'idle' ? 'Wake' : 'Wake again'}</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  banner: {
    backgroundColor: colors.bgPanel,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle
  },
  text: {
    color: colors.textSecondary,
    fontSize: 13
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.lg,
    marginTop: spacing.sm
  },
  action: {
    paddingVertical: spacing.xs
  },
  actionText: {
    color: colors.accentBlue,
    fontSize: 13,
    fontWeight: '600'
  }
}))
