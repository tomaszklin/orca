import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { SettingsSwitchRow } from '../../form-controls/SettingsFormControls'
import { AGENT_PERMISSIONS_SECTION_ID } from '../agents-search'
import { AGENT_DEFAULT_SECTION_ID } from './default-agent-search'

export function AgentLaunchDefaultsGroup({
  description,
  defaultAgent,
  showEmptyWorkspaceSetting = false,
  permissions
}: {
  description?: string
  defaultAgent: React.ReactNode
  /** This desktop's own choice; paired hosts' pages omit it. */
  showEmptyWorkspaceSetting?: boolean
  permissions: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const openTabInEmptyWorkspace = useAppStore(
    (state) => state.settings?.openTabInEmptyWorkspace !== false
  )
  return (
    <SettingsGroup
      title={t('settings.agents.newAgentsTitle', 'New agents')}
      description={
        description ??
        t('settings.agents.hostDefaults', 'Defaults for new agents on the selected host.')
      }
    >
      <div id={AGENT_DEFAULT_SECTION_ID} data-settings-row="" className="py-3">
        {defaultAgent}
      </div>
      {showEmptyWorkspaceSetting ? (
        <SettingsSwitchRow
          label={t('settings.agents.openTabInEmptyWorkspace', 'Open a tab in empty workspaces')}
          description={t(
            'settings.agents.openTabInEmptyWorkspaceDescription',
            'Opening a workspace with no tabs starts a terminal or the default agent. Off shows a picker instead.'
          )}
          checked={openTabInEmptyWorkspace}
          onChange={(checked) =>
            void useAppStore.getState().updateSettings({ openTabInEmptyWorkspace: checked })
          }
        />
      ) : null}
      <div id={AGENT_PERMISSIONS_SECTION_ID} data-settings-row="" className="py-3">
        {permissions}
      </div>
    </SettingsGroup>
  )
}
