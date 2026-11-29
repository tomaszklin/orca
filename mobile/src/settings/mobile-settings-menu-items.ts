import { Platform } from 'react-native'
import {
  Bell,
  Car,
  Gamepad2,
  Globe,
  Info,
  MessageSquare,
  Mic,
  SunMoon,
  Terminal,
  Volume2,
  Wrench
} from 'lucide-react-native'
import type { MobileSettingsMenuItem } from './mobile-settings-menu'
import { translate } from '../i18n/mobile-i18n'

export function mobileSettingsMenuItems(push: (route: string) => void): MobileSettingsMenuItem[] {
  return [
    {
      id: 'appearance',
      label: translate('settings.menuItems.appearance', 'Appearance'),
      icon: SunMoon,
      onPress: () => push('/appearance-settings')
    },
    {
      id: 'terminal',
      label: translate('settings.menuItems.terminal', 'Terminal'),
      icon: Terminal,
      onPress: () => push('/terminal-settings')
    },
    {
      id: 'nativeChat',
      label: translate('settings.menuItems.chatUi', 'Chat UI'),
      icon: MessageSquare,
      onPress: () => push('/native-chat-settings')
    },
    {
      id: 'browser',
      label: translate('settings.menuItems.browser', 'Browser'),
      icon: Globe,
      onPress: () => push('/browser-settings')
    },
    {
      id: 'voice',
      label: translate('settings.menuItems.voice', 'Voice'),
      icon: Mic,
      onPress: () => push('/voice-settings')
    },
    {
      id: 'readAloud',
      label: translate('settings.menuItems.readAloud', 'Read aloud'),
      icon: Volume2,
      onPress: () => push('/read-aloud-settings')
    },
    // Orca Voice fork: Orca's car screens, Android only.
    ...(Platform.OS === 'android'
      ? [
          {
            id: 'androidAuto',
            label: translate('settings.menuItems.androidAuto', 'Android Auto'),
            icon: Car,
            onPress: () => push('/android-auto-settings')
          },
          // The Puck, the Garmin watch and the headset: their log and a test mode.
          {
            id: 'remoteControls',
            label: translate('settings.menuItems.remoteControls', 'Remote controls'),
            icon: Gamepad2,
            onPress: () => push('/remote-control-settings')
          }
        ]
      : []),
    {
      id: 'notifications',
      label: translate('settings.menuItems.notifications', 'Notifications'),
      icon: Bell,
      onPress: () => push('/notifications')
    },
    {
      id: 'troubleshoot',
      label: translate('settings.menuItems.troubleshooting', 'Troubleshooting'),
      icon: Wrench,
      onPress: () => push('/troubleshoot')
    },
    {
      id: 'about',
      label: translate('settings.menuItems.about', 'About'),
      icon: Info,
      onPress: () => push('/about')
    }
  ]
}
