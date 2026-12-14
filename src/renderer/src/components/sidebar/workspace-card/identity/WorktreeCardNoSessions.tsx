import { useTranslate } from '@/i18n/use-translate'

/** OrcaNext: what a card whose name its project row already shows says when it has no session. */
export function WorktreeCardNoSessions(): React.JSX.Element {
  const t = useTranslate()
  return (
    <span className="min-w-0 truncate text-[13px] leading-5 text-muted-foreground">
      {t('orcanext.workspaceCard.noSessions', 'No sessions')}
    </span>
  )
}
