import { useState } from 'react'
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
    </SettingsScreen>
  )
}
