import { Linking } from 'react-native'
import { useRouter } from 'expo-router'
import SettingsMenuScreen from '../src/settings/settings-menu-screen'
import { PendingCredentialCleanupCard } from '../src/settings/pending-credential-cleanup-card'
import { SettingsAppUpdateSection } from '../src/settings/settings-app-update-section'
import { installedAppVersion, useAppUpdateState } from '../src/app-update/app-update-runtime'
import { useMobileTranslation } from '../src/i18n/use-mobile-translation'

export default function NativeSettingsRoute() {
  const router = useRouter()
  const t = useMobileTranslation()
  const update = useAppUpdateState()
  return (
    <SettingsMenuScreen
      push={(route) => router.push(route)}
      openExternal={(url) => Linking.openURL(url)}
      aboutValue={
        update.available
          ? t('settings.menuItems.updateAvailable', 'Update available')
          : (installedAppVersion ?? undefined)
      }
    >
      <PendingCredentialCleanupCard />
      {/* Orca Voice fork: the build and its update on the first Settings screen, not under About. */}
      <SettingsAppUpdateSection />
    </SettingsMenuScreen>
  )
}
