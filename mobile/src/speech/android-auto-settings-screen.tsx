import { useCallback, useEffect, useState } from 'react'
import { Linking, PermissionsAndroid } from 'react-native'
import { useRouter } from 'expo-router'
import { ListRow } from '../components/list/ListGroup'
import { MobileSwitch } from '../components/controls/MobileSwitch'
import { SettingsScreen, SettingsSection } from '../settings/settings-screen-frame'
import { useMobileColorScheme } from '../theme/use-mobile-color-scheme'
import { voiceNativeModule } from './voice-native-module'

// Orca Voice fork: Orca in Android Auto, in its own menu (owner, 2026-11-29). Android Auto may
// show one Orca per app, the player before the full screen, so the player can step aside;
// Android itself keeps the choice.
export default function AndroidAutoSettingsScreen() {
  useMobileColorScheme()
  const router = useRouter()
  const native = voiceNativeModule()
  const [player, setPlayer] = useState(() => native?.isCarMediaEnabled() ?? true)
  const level = native?.carApiLevel?.() ?? 0
  const microphone = useMicrophonePermission()
  return (
    <SettingsScreen title="Android Auto" onBack={() => router.back()}>
      <SettingsSection
        first
        title="CAR SCREEN"
        footer="Off: the car shows only Orca's full screen, with computers, projects and sessions. The full screen needs Orca updated through Shizuku. After a change, turn the car off and on."
      >
        <ListRow
          title="Media player in the car"
          subtitle={player ? 'On' : 'Off'}
          accessory={
            <MobileSwitch
              accessibilityLabel="Media player in the car"
              value={player}
              disabled={!native}
              onValueChange={(next) => {
                native?.setCarMediaEnabled(next)
                setPlayer(next)
              }}
            />
          }
        />
      </SettingsSection>
      <SettingsSection
        title="ANDROID AUTO"
        footer="Reported by Android Auto when Orca's car screen opens. Tabs and the floating microphone need 6, round buttons and two buttons per row 8."
      >
        <ListRow title="Car API level" subtitle={level > 0 ? String(level) : 'Not seen yet'} />
      </SettingsSection>
      <SettingsSection
        title="MICROPHONE"
        footer="Dictation in the car needs Orca's microphone permission. Without it the car shows speech recognition error 9."
      >
        <ListRow
          title="Microphone for the car"
          subtitle={
            microphone.granted === null
              ? '…'
              : microphone.granted
                ? 'Allowed'
                : 'Not allowed — tap to allow'
          }
          onPress={microphone.granted ? undefined : microphone.ask}
        />
      </SettingsSection>
    </SettingsScreen>
  )
}

// Asked here, before a drive, so the car need not ask (owner, 2026-12-05: a new Pixel 10 Pro had
// no microphone permission and the car's dictation failed with error 9). Once refused for good,
// Android shows no dialog, so the app's settings open instead.
function useMicrophonePermission(): {
  granted: boolean | null
  ask: () => void
} {
  const [granted, setGranted] = useState<boolean | null>(null)
  useEffect(() => {
    void PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO).then(setGranted)
  }, [])
  const ask = useCallback(() => {
    void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO).then((result) => {
      setGranted(result === PermissionsAndroid.RESULTS.GRANTED)
      if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        void Linking.openSettings()
      }
    })
  }, [])
  return { granted, ask }
}
