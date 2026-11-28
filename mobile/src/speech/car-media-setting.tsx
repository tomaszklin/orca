import { useState } from 'react'
import { Text, View } from 'react-native'
import { useMobileColorScheme } from '../theme/use-mobile-color-scheme'
import { readAloudScreenStyles as styles } from './read-aloud-screen-styles'
import { SwitchRow } from './read-aloud-setting-rows'
import { readAloudStyles } from './read-aloud-settings-styles'
import { voiceNativeModule } from './voice-native-module'

// Orca Voice fork: Android Auto may show one Orca per app, the player before the full screen, so
// the player can step aside (owner's idea, 2026-11-28). Android itself keeps the choice.
export function CarMediaSetting() {
  useMobileColorScheme()
  const native = voiceNativeModule()
  const [on, setOn] = useState(() => native?.isCarMediaEnabled() ?? true)
  if (!native) {
    return null
  }
  return (
    <>
      <Text style={[styles.groupHeading, readAloudStyles.groupGap]}>ANDROID AUTO</Text>
      <View style={[styles.section, styles.sectionTopGap]}>
        <SwitchRow
          label="Media player in the car"
          sublabel="Off: the car shows only Orca's full screen. Reconnect the phone after a change."
          value={on}
          onValueChange={(next) => {
            native.setCarMediaEnabled(next)
            setOn(next)
          }}
        />
      </View>
    </>
  )
}
