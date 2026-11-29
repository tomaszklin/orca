import { useMemo, useState } from 'react'
import { View, Text, Pressable } from 'react-native'
import { Minus, Plus, Volume2, type LucideIcon } from 'lucide-react-native'
import { MobileSwitch } from '../components/controls/MobileSwitch'
import { PickerModal } from '../components/sheets/PickerModal'
import { readAloudScreenStylesSheet } from './read-aloud-screen-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { useThemedStyles } from '../theme/themed-styles'
import { ChoiceRow } from './read-aloud-setting-rows'
import { readAloudStylesSheet } from './read-aloud-settings-styles'
import { useLanguageVoices } from './reading-preferences'
import { speakVoiceSample, useSpeechOptions } from './speech-options'
import { voiceNativeModule } from './voice-native-module'
import {
  MAX_RATE,
  MIN_RATE,
  PHONE_SETTING,
  describeSpeed,
  describeVoice,
  stepRate,
  voiceChoices,
  voicePickerOptions
} from './voice-choice'

export type VoicePicker = 'voice'

type SpeechOptionsState = ReturnType<typeof useSpeechOptions>

function useVoiceChoices(state: SpeechOptionsState) {
  const { voices, options } = state
  return useMemo(() => (voices ? voiceChoices(voices, options.voice) : []), [voices, options.voice])
}

function StepButton({
  label,
  Icon,
  disabled,
  onPress
}: {
  label: string
  Icon: LucideIcon
  disabled: boolean
  onPress: () => void
}) {
  const styles = useThemedStyles(readAloudScreenStylesSheet)
  const readAloudStyles = useThemedStyles(readAloudStylesSheet)
  const colors = useMobileColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      style={[readAloudStyles.stepButton, disabled && styles.disabled]}
      onPress={onPress}
    >
      <Icon size={18} color={colors.textPrimary} />
    </Pressable>
  )
}

/** 0.05 steps between 0.75× and 2× (owner's choice, 2026-10-23). */
function SpeedRows({ state }: { state: SpeechOptionsState }) {
  const styles = useThemedStyles(readAloudScreenStylesSheet)
  const { options, phoneRate, setOptions } = state
  const current = options.rate ?? phoneRate
  const step = (direction: 1 | -1) =>
    setOptions({ ...options, rate: stepRate(options.rate, phoneRate, direction) })
  return (
    <View style={styles.row}>
      <View style={styles.rowContent}>
        <Text style={styles.rowLabel}>Speed</Text>
        <Text style={styles.rowSublabel}>{describeSpeed(options.rate, phoneRate)}</Text>
      </View>
      <StepButton
        label="Slower"
        Icon={Minus}
        disabled={current <= MIN_RATE}
        onPress={() => step(-1)}
      />
      <StepButton
        label="Faster"
        Icon={Plus}
        disabled={current >= MAX_RATE}
        onPress={() => step(1)}
      />
    </View>
  )
}

// Orca Voice fork: screen recorders leave navigation audio out, and recording with the mic
// silences the reader, so for a demo recording speech can play as media (owner's request).
export function ScreenRecordingRow() {
  const styles = useThemedStyles(readAloudScreenStylesSheet)
  const native = voiceNativeModule()
  const [on, setOn] = useState(() => native?.getSpeechOptions()?.recordable ?? false)
  return (
    <View style={styles.row}>
      <View style={styles.rowContent}>
        <Text style={styles.rowLabel}>Speech in screen recordings</Text>
        <Text style={styles.rowSublabel}>
          Screen recordings include the speech. Set this to off in a car.
        </Text>
      </View>
      <MobileSwitch
        accessibilityLabel="Speech in screen recordings"
        value={on}
        onValueChange={(next) => {
          native?.setRecordable(next)
          setOn(next)
        }}
      />
    </View>
  )
}

function LanguageVoicesRow() {
  const styles = useThemedStyles(readAloudScreenStylesSheet)
  const { value, setValue } = useLanguageVoices()
  return (
    <View style={styles.row}>
      <View style={styles.rowContent}>
        <Text style={styles.rowLabel}>Other languages</Text>
        <Text style={styles.rowSublabel}>
          Reads a sentence in another language with a voice for that language.
        </Text>
      </View>
      <MobileSwitch
        accessibilityLabel="Other languages"
        value={value === 'on'}
        onValueChange={(on) => setValue(on ? 'on' : 'off')}
      />
    </View>
  )
}

/** Orca Voice fork: reading speed and voice, for the Read button and auto-read alike. */
export function ReadAloudVoiceGroup({
  state,
  onOpenPicker
}: {
  state: SpeechOptionsState
  onOpenPicker: (picker: VoicePicker) => void
}) {
  const styles = useThemedStyles(readAloudScreenStylesSheet)
  const readAloudStyles = useThemedStyles(readAloudStylesSheet)
  const colors = useMobileColors()
  const choices = useVoiceChoices(state)
  return (
    <>
      <Text style={[styles.groupHeading, readAloudStyles.groupGap]}>VOICE</Text>
      {state.available ? (
        <View style={[styles.section, styles.sectionTopGap]}>
          <SpeedRows state={state} />
          <View style={styles.separator} />
          <ChoiceRow
            label="Voice"
            value={describeVoice(state.options.voice, choices)}
            onPress={() => onOpenPicker('voice')}
          />
          <View style={styles.separator} />
          <LanguageVoicesRow />
        </View>
      ) : null}
      {/* Last in the group, as a button: it was missed as one more row of settings. */}
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [
          readAloudStyles.testButton,
          pressed && readAloudStyles.testButtonPressed
        ]}
        onPress={speakVoiceSample}
      >
        <Volume2 size={18} color={colors.textPrimary} />
        <Text style={styles.rowLabel}>Test voice</Text>
      </Pressable>
    </>
  )
}

/** Rendered at the screen's root, outside the scroll view, so the drawer is not clipped. */
export function ReadAloudVoicePickers({
  state,
  picker,
  onClose
}: {
  state: SpeechOptionsState
  picker: VoicePicker | null
  onClose: () => void
}) {
  const choices = useVoiceChoices(state)
  const { options, setOptions } = state
  return (
    <PickerModal
      visible={picker === 'voice'}
      title="Voice"
      subtitle={
        state.voices === undefined
          ? 'Loading the voices…'
          : state.voices === null
            ? 'The phone did not list its voices'
            : "Offline voices in the phone's reading language"
      }
      options={voicePickerOptions(choices)}
      selected={options.voice ?? PHONE_SETTING}
      onSelect={(value) =>
        setOptions({ ...options, voice: value === PHONE_SETTING ? null : value })
      }
      onClose={onClose}
    />
  )
}
