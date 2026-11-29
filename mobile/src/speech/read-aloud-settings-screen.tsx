import { useState, type ReactNode } from 'react'
import { View, Text, Pressable, ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { ChevronLeft } from 'lucide-react-native'
import { ListRow } from '../components/list/ListGroup'
import { MobileSwitch } from '../components/controls/MobileSwitch'
import { readAloudScreenStylesSheet } from './read-aloud-screen-styles'
import { spacing } from '../theme/mobile-theme'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { useThemedStyles } from '../theme/themed-styles'
import { useAnnounceWaits } from './agent-wait-announcement'
import { useOtherTurnReplies } from './user-turn-guard'
import { useAutoReadRepliesPreference } from './auto-read-preference'
import { useBuiltInPagePreference } from './built-in-page-preference'
import { useBackgroundReadingPreference } from './background-reading'
import {
  CHIME_MODES,
  FILE_READINGS,
  LINK_READINGS,
  PROJECT_NAME_MODES,
  READ_SCOPES,
  TABLE_READINGS
} from './read-aloud-choices'
import { ChoiceDrawer } from './read-aloud-choice-drawer'
import { ChoiceRow, SwitchRow, type Option } from './read-aloud-setting-rows'
import { readAloudStylesSheet } from './read-aloud-settings-styles'
import {
  ReadAloudVoiceGroup,
  ReadAloudVoicePickers,
  ScreenRecordingRow,
  type VoicePicker
} from './read-aloud-voice-settings'
import { useChimeMode, useProjectNameMode } from './project-name-announcement'
import { useReadScopePreference } from './read-scope-preference'
import { playChimeSample } from './reader-samples'
import {
  useFileReading,
  useHeadphonesOnly,
  useLinkReading,
  useTableReading
} from './reading-preferences'
import {
  speakFileSample,
  speakLinkSample,
  speakTableSample,
  useSpeechOptions
} from './speech-options'
import { voiceNativeModule } from './voice-native-module'

type ChoiceKey = 'links' | 'files' | 'tables' | 'scope' | 'projectName' | 'chime'

type Choice = {
  label: string
  /** Shown at the top of the drawer, above the options. */
  note?: string
  options: readonly Option<string>[]
  selected: string
  // Method syntax: each choice takes its own narrower value type.
  onSelect(value: string): void
  /** One more setting, in the drawer below the options. */
  footer?: ReactNode
}

function selectedLabel(choice: Choice): string {
  return choice.options.find((option) => option.value === choice.selected)?.label ?? ''
}

/** Orca Voice fork: the list choices of the screen, each picked in a drawer like Terminal → Text size. */
function useChoices(): Record<ChoiceKey, Choice> {
  const { value: linkReading, setValue: setLinkReading } = useLinkReading()
  const { value: tableReading, setValue: setTableReading } = useTableReading()
  const { value: fileReading, setValue: setFileReading } = useFileReading()
  const { readScope, setReadScope } = useReadScopePreference()
  const { value: projectNameMode, setValue: setProjectNameMode } = useProjectNameMode()
  const { value: chimeMode, setValue: setChimeMode } = useChimeMode()
  const { value: otherTurnReplies, setValue: setOtherTurnReplies } = useOtherTurnReplies()
  return {
    links: {
      label: 'Links',
      note: 'Examples for “Here is the source: WHO report”, with a link to who.int.',
      options: LINK_READINGS,
      selected: linkReading,
      onSelect: (mode: (typeof LINK_READINGS)[number]['value']) => {
        setLinkReading(mode)
        speakLinkSample(mode)
      }
    },
    tables: {
      label: 'Tables',
      note: 'Examples for a table with the columns Day and Run.',
      options: TABLE_READINGS,
      selected: tableReading,
      onSelect: (mode: (typeof TABLE_READINGS)[number]['value']) => {
        setTableReading(mode)
        speakTableSample(mode)
      }
    },
    files: {
      label: 'File paths',
      note: 'Examples for “The plan is in the file docs/plans/training-plan.md”.',
      options: FILE_READINGS,
      selected: fileReading,
      onSelect: (mode: (typeof FILE_READINGS)[number]['value']) => {
        setFileReading(mode)
        speakFileSample(mode)
      }
    },
    scope: {
      label: 'What to read',
      options: READ_SCOPES,
      selected: readScope,
      onSelect: setReadScope,
      footer: (
        <ListRow
          title="Replies you did not ask for"
          subtitle="For example, when a background task ends."
          accessory={
            <MobileSwitch
              accessibilityLabel="Replies you did not ask for"
              value={otherTurnReplies === 'on'}
              onValueChange={(on) => setOtherTurnReplies(on ? 'on' : 'off')}
            />
          }
        />
      )
    },
    projectName: {
      label: 'Read project name',
      note: 'Said before a message.',
      options: PROJECT_NAME_MODES,
      selected: projectNameMode,
      onSelect: setProjectNameMode
    },
    chime: {
      label: 'Sound before a message',
      options: CHIME_MODES,
      selected: chimeMode,
      onSelect: (mode: (typeof CHIME_MODES)[number]['value']) => {
        setChimeMode(mode)
        if (mode !== 'off') {
          playChimeSample()
        }
      }
    }
  }
}

function ChoiceRows({
  choices,
  keys,
  onOpen,
  disabled = false
}: {
  choices: Record<ChoiceKey, Choice>
  keys: ChoiceKey[]
  onOpen: (key: ChoiceKey) => void
  disabled?: boolean
}) {
  const styles = useThemedStyles(readAloudScreenStylesSheet)
  return (
    <View style={[styles.section, styles.sectionTopGap]}>
      {keys.map((key, index) => (
        <View key={key}>
          {index > 0 ? <View style={styles.separator} /> : null}
          <ChoiceRow
            label={choices[key].label}
            value={selectedLabel(choices[key])}
            disabled={disabled}
            onPress={() => onOpen(key)}
          />
        </View>
      ))}
    </View>
  )
}

/** Orca Voice fork: every option of auto-read but the switch itself, greyed out while it is off. */
function AutoReadOptions({
  enabled,
  choices,
  onOpenChoice
}: {
  enabled: boolean
  choices: Record<ChoiceKey, Choice>
  onOpenChoice: (key: ChoiceKey) => void
}) {
  const styles = useThemedStyles(readAloudScreenStylesSheet)
  const { backgroundReading, setBackgroundReading } = useBackgroundReadingPreference()
  const { value: announceWaits, setValue: setAnnounceWaits } = useAnnounceWaits()
  const { value: headphonesOnly, setValue: setHeadphonesOnly } = useHeadphonesOnly()
  const disabled = !enabled
  // Why: screen-off reading and headphones-only need the Android reader; elsewhere they do nothing.
  const nativeReader = voiceNativeModule() !== null

  return (
    <View style={disabled && styles.disabled}>
      <View style={[styles.section, styles.sectionTopGap]}>
        {nativeReader ? (
          <SwitchRow
            label="Keep reading with the screen off"
            sublabel="Uses more battery."
            value={backgroundReading}
            onValueChange={setBackgroundReading}
            disabled={disabled}
          />
        ) : null}
        {nativeReader ? <View style={styles.separator} /> : null}
        <SwitchRow
          label="Say when an agent waits for you"
          sublabel="Says when an agent asks a question or needs permission."
          value={announceWaits === 'on'}
          onValueChange={(on) => setAnnounceWaits(on ? 'on' : 'off')}
          disabled={disabled}
        />
        {nativeReader ? <View style={styles.separator} /> : null}
        {nativeReader ? (
          <SwitchRow
            label="Only with headphones or a car"
            accessibilityLabel="Auto-read only with headphones or a car"
            value={headphonesOnly === 'on'}
            onValueChange={(on) => setHeadphonesOnly(on ? 'on' : 'off')}
            disabled={disabled}
          />
        ) : null}
      </View>

      <ChoiceRows
        choices={choices}
        keys={['scope', 'projectName', 'chime']}
        onOpen={onOpenChoice}
        disabled={disabled}
      />
    </View>
  )
}

/** Orca Voice fork: every read-aloud option in one menu (Settings → Read aloud). */
export default function ReadAloudSettingsScreen() {
  const styles = useThemedStyles(readAloudScreenStylesSheet)
  const readAloudStyles = useThemedStyles(readAloudStylesSheet)
  const colors = useMobileColors()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { autoRead, setAutoRead } = useAutoReadRepliesPreference()
  const { builtInPage, setBuiltInPage } = useBuiltInPagePreference()
  const speechOptions = useSpeechOptions()
  const [picker, setPicker] = useState<VoicePicker | null>(null)
  const choices = useChoices()
  const [openChoice, setOpenChoice] = useState<ChoiceKey | null>(null)
  // Why: the drawer keeps its last choice while it slides away, so its content does not jump.
  const [lastChoice, setLastChoice] = useState<ChoiceKey>('links')
  const openChoiceDrawer = (key: ChoiceKey) => {
    setLastChoice(key)
    setOpenChoice(key)
  }
  const drawerChoice = choices[lastChoice]

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <ChevronLeft size={22} color={colors.textSecondary} />
        </Pressable>
        <Text style={styles.heading}>Read aloud</Text>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.lg }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.groupHeading}>READ BUTTON</Text>
        <View style={[styles.section, styles.sectionTopGap]}>
          <SwitchRow
            label="Read button"
            sublabel="Shows a Read button below each message."
            value={builtInPage}
            onValueChange={setBuiltInPage}
          />
        </View>

        <ReadAloudVoiceGroup state={speechOptions} onOpenPicker={setPicker} />

        <Text style={[styles.groupHeading, readAloudStyles.groupGap]}>LINKS, FILES AND TABLES</Text>
        <ChoiceRows
          choices={choices}
          keys={['links', 'files', 'tables']}
          onOpen={openChoiceDrawer}
        />

        <Text style={[styles.groupHeading, readAloudStyles.groupGap]}>AUTO-READ</Text>
        <Text style={readAloudStyles.groupDescription}>
          Reads new messages from all agents when they arrive.
        </Text>
        <View style={[styles.section, styles.sectionTopGap]}>
          <SwitchRow label="Auto-read new messages" value={autoRead} onValueChange={setAutoRead} />
        </View>
        <AutoReadOptions enabled={autoRead} choices={choices} onOpenChoice={openChoiceDrawer} />

        {voiceNativeModule() !== null ? (
          <>
            <Text style={[styles.groupHeading, readAloudStyles.groupGap]}>DEVELOPMENT</Text>
            <View style={[styles.section, styles.sectionTopGap]}>
              <ScreenRecordingRow />
            </View>
          </>
        ) : null}
      </ScrollView>

      <ReadAloudVoicePickers
        state={speechOptions}
        picker={picker}
        onClose={() => setPicker(null)}
      />
      {/* At the screen's root, outside the scroll view, so the drawer is not clipped. */}
      <ChoiceDrawer
        visible={openChoice !== null}
        title={drawerChoice.label}
        note={drawerChoice.note}
        options={drawerChoice.options}
        selected={drawerChoice.selected}
        onSelect={(value) => drawerChoice.onSelect(value)}
        onClose={() => setOpenChoice(null)}
        footer={drawerChoice.footer}
      />
    </View>
  )
}
