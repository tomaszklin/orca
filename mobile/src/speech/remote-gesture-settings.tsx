import { useCallback, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { SettingsSection } from '../settings/settings-screen-frame'
import { ChoiceDrawer } from './read-aloud-choice-drawer'
import { ChoiceRow } from './read-aloud-setting-rows'
import {
  GESTURES,
  GESTURE_COMMANDS,
  gestureChoices,
  gestureCommandLabel,
  type GestureCommand,
  type GestureId
} from './remote-gestures'
import { voiceNativeModule } from './voice-native-module'

// Orca Voice fork: the Remote controls screen's GESTURES section. The phone keeps the choices
// (RemoteGestures.kt), so this only reads them and saves a new one.

export function RemoteGestureSettings() {
  const native = voiceNativeModule()
  const [choices, setChoices] = useState(() => gestureChoices(native?.getRemoteGestures()))
  const [open, setOpen] = useState<GestureId | null>(null)

  useFocusEffect(
    useCallback(() => {
      setChoices(gestureChoices(native?.getRemoteGestures()))
    }, [native])
  )

  const choose = (gesture: GestureId, command: GestureCommand) => {
    if (native?.setRemoteGesture(gesture, command)) {
      setChoices((current) => ({ ...current, [gesture]: command }))
    }
  }

  const opened = GESTURES.find(({ id }) => id === open)
  return (
    <>
      <SettingsSection
        title="GESTURES"
        footer="While a reply records, any press ends it. While Orca talks, a short press only stops it. A Puck hold of 3 s sends a reply to the selected session to the router instead."
      >
        {GESTURES.map((gesture) => (
          <ChoiceRow
            key={gesture.id}
            label={gesture.label}
            value={gestureCommandLabel(choices[gesture.id])}
            disabled={!native}
            onPress={() => setOpen(gesture.id)}
          />
        ))}
      </SettingsSection>
      <ChoiceDrawer
        visible={opened !== undefined}
        title={opened?.label ?? ''}
        options={GESTURE_COMMANDS}
        selected={opened ? choices[opened.id] : ''}
        onSelect={(value) => {
          if (opened) {
            choose(opened.id, value as GestureCommand)
          }
        }}
        onClose={() => setOpen(null)}
      />
    </>
  )
}
