import React, { useCallback } from 'react'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import type { WorktreeCardProperty } from '../../../../../../shared/ui-chrome/ui-chrome-types'
import { getWorkspaceCardPropertiesValue } from '../../../../../../shared/workspace-view/workspace-view-options'
import {
  AGENT_ACTIVITY_DISPLAY_OPTIONS,
  CARD_LAYOUT_OPTIONS,
  PROPERTY_OPTIONS
} from '../../worktree-list/controls/sidebar-workspace-option-items'
import { useTranslate } from '@/i18n/use-translate'

type CardMenuItemProps = {
  preserveWorkspaceBoardOpen: boolean
}

function boardAttr(preserveWorkspaceBoardOpen: boolean): '' | undefined {
  return preserveWorkspaceBoardOpen ? '' : undefined
}

const getAppStoreState = (): ReturnType<typeof useAppStore.getState> => useAppStore.getState()

function useToggleCardProperty(): (property: WorktreeCardProperty, checked: boolean) => void {
  const worktreeCardProperties = useAppStoreKey('worktreeCardProperties')
  return useCallback(
    (property, checked) => {
      const next = checked
        ? [...worktreeCardProperties, property]
        : worktreeCardProperties.filter((candidate) => candidate !== property)
      getAppStoreState().setWorktreeCardProperties(next)
    },
    [worktreeCardProperties]
  )
}

export function AgentModelProperty({
  children
}: {
  children?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const showAgentModels = useAppStoreKey('showAgentModels', (value) => value === true)
  const persistedUIReady = useAppStoreKey('persistedUIReady')
  return (
    <DropdownMenuCheckboxItem
      checked={showAgentModels}
      disabled={!persistedUIReady}
      onCheckedChange={(checked) => getAppStoreState().setShowAgentModels(checked === true)}
      onSelect={(e) => e.preventDefault()}
    >
      {children ?? t('sidebar.cardProperties.agentModel', 'Agent model')}
    </DropdownMenuCheckboxItem>
  )
}

/** OrcaNext: the agent rows' icon, model, name-only and project-sessions toggles. */
export function AgentDisplayProperties({
  modelLabel
}: {
  modelLabel?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const showAgentIcons = useAppStoreKey('showAgentIcons')
  const persistedUIReady = useAppStoreKey('persistedUIReady')
  const nameOnly = useAppStoreKey('settings', (settings) => settings?.agentRowNameOnly === true)
  const compactRows = useAppStoreKey('agentActivityDisplayMode') !== 'full'
  const projectSessions = useAppStoreKey(
    'settings',
    (settings) => settings?.sidebarProjectSessions !== false
  )
  return (
    <>
      <DropdownMenuCheckboxItem
        checked={showAgentIcons}
        disabled={!persistedUIReady}
        onCheckedChange={(checked) => getAppStoreState().setShowAgentIcons(checked === true)}
        onSelect={(e) => e.preventDefault()}
      >
        {t('sidebar.cardProperties.agentIcon', 'Agent icon')}
      </DropdownMenuCheckboxItem>
      <AgentModelProperty>{modelLabel}</AgentModelProperty>
      <DropdownMenuCheckboxItem
        checked={nameOnly}
        disabled={!compactRows}
        onCheckedChange={(checked) =>
          void getAppStoreState().updateSettings({ agentRowNameOnly: checked === true })
        }
        onSelect={(e) => e.preventDefault()}
      >
        {t('sidebar.cardProperties.sessionNameOnly', 'Session name only')}
      </DropdownMenuCheckboxItem>
      <DropdownMenuCheckboxItem
        checked={projectSessions}
        onCheckedChange={(checked) =>
          void getAppStoreState().updateSettings({ sidebarProjectSessions: checked === true })
        }
        onSelect={(e) => e.preventDefault()}
      >
        {t('sidebar.cardProperties.projectSessions', 'Only sessions under projects')}
      </DropdownMenuCheckboxItem>
    </>
  )
}

export function WorktreeCardLayoutMenuItem({
  preserveWorkspaceBoardOpen
}: CardMenuItemProps): React.JSX.Element {
  const t = useTranslate()
  const compact = useAppStoreKey('settings', (settings) => settings?.compactWorktreeCards === true)
  const cardLayout = compact ? 'compact' : 'detailed'
  const cardLayoutLabel =
    CARD_LAYOUT_OPTIONS.find((opt) => opt.id === cardLayout)?.label ?? 'Detailed'
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <span className="flex flex-1 items-center justify-between">
          <span>
            {t('auto.components.sidebar.SidebarWorkspaceOptionsMenu.320b675c9a', 'Card layout')}
          </span>
          <span className="text-[11px] font-medium text-muted-foreground">{cardLayoutLabel}</span>
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        className="w-44"
        data-workspace-board-preserve-open={boardAttr(preserveWorkspaceBoardOpen)}
      >
        <DropdownMenuRadioGroup
          value={cardLayout}
          onValueChange={(value) => {
            // Apply layout presets so menu selection stays aligned with card-property defaults.
            getAppStoreState().setWorktreeCardMode(value === 'compact' ? 'Compact' : 'Default')
          }}
        >
          {CARD_LAYOUT_OPTIONS.map((opt) => (
            <DropdownMenuRadioItem key={opt.id} value={opt.id} onSelect={(e) => e.preventDefault()}>
              {opt.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

/** "Show properties", with the agent activity layout below the property rows. */
export function WorktreeCardPropertiesMenuItem({
  preserveWorkspaceBoardOpen
}: CardMenuItemProps): React.JSX.Element {
  const t = useTranslate()
  const worktreeCardProperties = useAppStoreKey('worktreeCardProperties')
  const compact = useAppStoreKey('settings', (settings) => settings?.compactWorktreeCards === true)
  const agentActivityDisplayMode = useAppStoreKey('agentActivityDisplayMode')
  const setAgentActivityDisplayMode = getAppStoreState().setAgentActivityDisplayMode
  const toggleProperty = useToggleCardProperty()
  const value = getWorkspaceCardPropertiesValue(worktreeCardProperties, compact)
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <span className="flex flex-1 items-center justify-between">
          <span>
            {t('auto.components.sidebar.SidebarWorkspaceOptionsMenu.ba87080fb7', 'Show properties')}
          </span>
          {value === null ? null : (
            <span className="text-[11px] font-medium text-muted-foreground">
              {value === 'hover'
                ? t('auto.components.sidebar.SidebarWorkspaceOptionsMenu.3d4b9c4997', 'Hover')
                : value}
            </span>
          )}
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        className="w-48"
        data-workspace-board-preserve-open={boardAttr(preserveWorkspaceBoardOpen)}
      >
        {PROPERTY_OPTIONS.map((opt) => (
          <DropdownMenuCheckboxItem
            key={opt.id}
            checked={worktreeCardProperties.includes(opt.id)}
            onCheckedChange={(checked) => toggleProperty(opt.id, checked === true)}
            onSelect={(e) => e.preventDefault()}
          >
            {opt.label}
          </DropdownMenuCheckboxItem>
        ))}
        <AgentDisplayProperties />
        <DropdownMenuSeparator />
        <DropdownMenuLabel>
          {t(
            'auto.components.sidebar.SidebarWorkspaceOptionsMenu.95c9754653',
            'Agent activity layout'
          )}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={agentActivityDisplayMode}
          onValueChange={(value) => {
            const next = AGENT_ACTIVITY_DISPLAY_OPTIONS.find((opt) => opt.id === value)
            if (next) {
              setAgentActivityDisplayMode(next.id)
            }
          }}
        >
          {AGENT_ACTIVITY_DISPLAY_OPTIONS.map((opt) => (
            <DropdownMenuRadioItem key={opt.id} value={opt.id} onSelect={(e) => e.preventDefault()}>
              {opt.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
