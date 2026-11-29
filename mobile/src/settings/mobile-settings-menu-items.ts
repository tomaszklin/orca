import { Platform } from 'react-native'
import {
  Bell,
  Car,
  Gamepad2,
  Globe,
  Info,
  LifeBuoy,
  MessageSquare,
  Mic,
  Shield,
  SunMoon,
  Terminal,
  Volume2,
  Wrench
} from 'lucide-react-native'
import type { MobileSettingsMenuItem } from './mobile-settings-menu'
import type { Translate } from '../i18n/mobile-i18n'

/** Settings' rows in three groups: how the app looks and sounds, its surfaces, then help. */
export function mobileSettingsMenuGroups({
  push,
  openExternal,
  appearanceValue,
  aboutValue,
  t
}: {
  push: (route: string) => void
  openExternal: (url: string) => void
  appearanceValue?: string
  aboutValue?: string
  t: Translate
}): [MobileSettingsMenuItem[], MobileSettingsMenuItem[], MobileSettingsMenuItem[]] {
  return [
    [
      {
        id: 'appearance',
        label: t('settings.menuItems.appearance', 'Appearance'),
        icon: SunMoon,
        value: appearanceValue,
        onPress: () => push('/appearance-settings')
      },
      {
        id: 'notifications',
        label: t('settings.menuItems.notifications', 'Notifications'),
        icon: Bell,
        onPress: () => push('/notifications')
      },
      {
        id: 'voice',
        label: t('settings.menuItems.voice', 'Voice'),
        icon: Mic,
        onPress: () => push('/voice-settings')
      },
      {
        id: 'readAloud',
        label: t('settings.menuItems.readAloud', 'Read aloud'),
        icon: Volume2,
        onPress: () => push('/read-aloud-settings')
      }
    ],
    [
      {
        id: 'terminal',
        label: t('settings.menuItems.terminal', 'Terminal'),
        icon: Terminal,
        onPress: () => push('/terminal-settings')
      },
      {
        id: 'nativeChat',
        label: t('settings.menuItems.chat', 'Chat'),
        icon: MessageSquare,
        onPress: () => push('/native-chat-settings')
      },
      {
        id: 'browser',
        label: t('settings.menuItems.browser', 'Browser'),
        icon: Globe,
        onPress: () => push('/browser-settings')
      },
      // Orca Voice fork: Orca's car screens, and the Puck, the Garmin watch and the headset
      // (their gestures, log and test mode). Android only.
      ...(Platform.OS === 'android'
        ? [
            {
              id: 'androidAuto',
              label: t('settings.menuItems.androidAuto', 'Android Auto'),
              icon: Car,
              onPress: () => push('/android-auto-settings')
            },
            {
              id: 'remoteControls',
              label: t('settings.menuItems.remoteControls', 'Remote controls'),
              icon: Gamepad2,
              onPress: () => push('/remote-control-settings')
            }
          ]
        : [])
    ],
    [
      {
        id: 'troubleshoot',
        label: t('settings.menuItems.troubleshooting', 'Troubleshooting'),
        icon: Wrench,
        onPress: () => push('/troubleshoot')
      },
      {
        id: 'about',
        label: t('settings.menuItems.about', 'About'),
        icon: Info,
        value: aboutValue,
        onPress: () => push('/about')
      },
      {
        id: 'privacyPolicy',
        label: t('settings.menuScreen.privacyPolicy', 'Privacy policy'),
        icon: Shield,
        external: true,
        onPress: () => openExternal('https://orca.dev/privacy')
      },
      {
        id: 'support',
        label: t('settings.menuScreen.support', 'Support'),
        icon: LifeBuoy,
        external: true,
        onPress: () => openExternal('https://github.com/stablyai/orca/issues')
      }
    ]
  ]
}
