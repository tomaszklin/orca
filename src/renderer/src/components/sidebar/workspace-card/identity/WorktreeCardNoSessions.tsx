import { useTranslate } from '@/i18n/use-translate'

/** OrcaNext: what a card whose name its project row already shows says when it has no session. */
export function WorktreeCardNoSessions(): React.JSX.Element {
  const t = useTranslate()
  return (
    <span className="ms-1 flex h-6 min-w-0 items-center gap-2 px-1 text-xs text-muted-foreground">
      <span className="size-2 shrink-0 rounded-full bg-muted-foreground/50" />
      <span className="truncate">{t('orcanext.workspaceCard.noSessions', 'No sessions')}</span>
    </span>
  )
}
