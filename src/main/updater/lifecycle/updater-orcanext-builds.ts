import { app } from 'electron'
import type {
  InstallReadiness,
  QuitAndInstallAdmission,
  UpdateCheckOptions
} from '../../../shared/updater/update-status-types'
import {
  findNewerOrcaNextBuild,
  startOrcaNextInstall,
  type OrcaNextBuild
} from '../orcanext/orcanext-build-feed'
import { releaseSessionsForInstaller } from './updater-installer-session-release'
import { upstreamUpdatesBlocked } from './updater-status'
import { UpdaterDownloadInstall } from './updater-download-install'
import type { UpdateInstallTrigger } from './updater-state'

const CHECK_EVERY_MS = 10 * 60_000
const FIRST_CHECK_MS = 30_000

/**
 * OrcaNext fork: Orca's own update card offers the newest local OrcaNext build (see
 * orcanext-build-feed.ts). Update marks it downloaded at once (it is already on disk), and the
 * restart hands the install folder swap to the skill's script, which waits for Orca to quit.
 */
export abstract class UpdaterOrcaNextBuilds extends UpdaterDownloadInstall {
  private orcaNextBuild: OrcaNextBuild | null = null
  private orcaNextTimer: ReturnType<typeof setInterval> | null = null

  protected startOrcaNextBuildChecks(): void {
    if (!upstreamUpdatesBlocked() || process.platform !== 'win32' || this.orcaNextTimer) {
      return
    }
    setTimeout(() => void this.checkOrcaNextBuild(false), FIRST_CHECK_MS)
    this.orcaNextTimer = setInterval(() => void this.checkOrcaNextBuild(false), CHECK_EVERY_MS)
  }

  private orcaNextLabel(build: OrcaNextBuild): string {
    return `${build.version || app.getVersion()} (${build.commit.slice(0, 7)})`
  }

  private async checkOrcaNextBuild(userInitiated: boolean): Promise<void> {
    const state = this.currentStatus.state
    if (state === 'downloading' || state === 'downloaded' || this.quittingForUpdate) {
      return
    }
    const build = await findNewerOrcaNextBuild().catch(() => null)
    if (!build) {
      this.orcaNextBuild = null
      if (userInitiated || state === 'available') {
        this.sendStatus({ state: 'not-available', userInitiated })
      }
      return
    }
    // A background check must not reopen a card the person already closed for this build.
    if (build.id === this.orcaNextBuild?.id && !userInitiated) {
      return
    }
    this.orcaNextBuild = build
    this.sendStatus(
      { state: 'available', version: this.orcaNextLabel(build), changelog: null, source: 'local' },
      { force: userInitiated }
    )
  }

  protected checkForUpdatesFromMenu(options?: UpdateCheckOptions): void {
    if (!upstreamUpdatesBlocked()) {
      super.checkForUpdatesFromMenu(options)
      return
    }
    this.sendStatus({ state: 'checking', userInitiated: true })
    void this.checkOrcaNextBuild(true)
  }

  protected downloadUpdate(automatic = false): void {
    const build = this.orcaNextBuild
    if (!upstreamUpdatesBlocked() || !build || automatic) {
      super.downloadUpdate(automatic)
      return
    }
    this.sendStatus({ state: 'downloaded', version: this.orcaNextLabel(build), source: 'local' })
  }

  getInstallReadiness(expectedVersion?: string): InstallReadiness {
    const build = this.orcaNextBuild
    if (!upstreamUpdatesBlocked() || !build) {
      return super.getInstallReadiness(expectedVersion)
    }
    return expectedVersion === undefined || expectedVersion === this.orcaNextLabel(build)
      ? { ok: true }
      : { ok: false, reason: 'version-mismatch' }
  }

  protected quitAndInstall(
    trigger: UpdateInstallTrigger,
    isCurrentTeamRestart?: () => boolean
  ): QuitAndInstallAdmission {
    const build = this.orcaNextBuild
    if (!upstreamUpdatesBlocked() || !build || this.currentStatus.state !== 'downloaded') {
      return super.quitAndInstall(trigger, isCurrentTeamRestart)
    }
    if (this.quittingForUpdate) {
      return { accepted: true, deferred: true }
    }
    this.quittingForUpdate = true
    const version = this.orcaNextLabel(build)
    this.sendStatus({ state: 'downloaded', version, installing: true, source: 'local' })
    void (async () => {
      await this.runBeforeUpdateQuitCleanup()
      await startOrcaNextInstall(build)
      releaseSessionsForInstaller()
      app.quit()
    })().catch((error: unknown) => {
      this.quittingForUpdate = false
      this.sendInstallFailureStatus({
        state: 'error',
        message: `Could not start the OrcaNext install: ${error instanceof Error ? error.message : String(error)}`,
        version,
        source: 'local'
      })
    })
    return { accepted: true }
  }
}
