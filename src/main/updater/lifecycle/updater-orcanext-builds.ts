import { app } from 'electron'
import type {
  InstallReadiness,
  QuitAndInstallAdmission,
  UpdateCheckOptions
} from '../../../shared/updater/update-status-types'
import {
  downloadOrcaNextInstaller,
  findNewerOrcaNextBuild,
  startOrcaNextInstall,
  watchOrcaNextBuilds,
  type OrcaNextBuild
} from '../orcanext/orcanext-build-feed'
import { releaseSessionsForInstaller } from './updater-installer-session-release'
import { upstreamUpdatesBlocked } from './updater-status'
import { UpdaterDownloadInstall } from './updater-download-install'
import type { UpdateInstallTrigger } from './updater-state'

const FIRST_CHECK_MS = 30_000
// GitHub releases have no push signal: recheck when the person returns to Orca, at most this often.
const RECHECK_MS = 30 * 60_000

/**
 * OrcaNext fork: Orca's own update card offers the newest OrcaNext build, local or on GitHub (see
 * orcanext-build-feed.ts). Update marks a local build downloaded at once (it is already on disk) or
 * downloads a GitHub build's installer; the restart hands the install to a scheduled task.
 */
export abstract class UpdaterOrcaNextBuilds extends UpdaterDownloadInstall {
  private orcaNextBuild: OrcaNextBuild | null = null
  private orcaNextWatching = false
  private orcaNextCheckedAt = 0

  protected startOrcaNextBuildChecks(): void {
    if (!upstreamUpdatesBlocked() || process.platform !== 'win32' || this.orcaNextWatching) {
      return
    }
    this.orcaNextWatching = true
    setTimeout(() => void this.checkOrcaNextBuild(false), FIRST_CHECK_MS)
    app.on('browser-window-focus', () => {
      if (Date.now() - this.orcaNextCheckedAt >= RECHECK_MS) {
        void this.checkOrcaNextBuild(false)
      }
    })
    watchOrcaNextBuilds(() => void this.checkOrcaNextBuild(false))
  }

  private orcaNextLabel(build: OrcaNextBuild): string {
    return `${build.version || app.getVersion()} (${build.commit.slice(0, 7)})`
  }

  private async checkOrcaNextBuild(userInitiated: boolean): Promise<void> {
    const state = this.currentStatus.state
    if (state === 'downloading' || state === 'downloaded' || this.quittingForUpdate) {
      return
    }
    this.orcaNextCheckedAt = Date.now()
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
    const version = this.orcaNextLabel(build)
    if (!build.installer) {
      this.sendStatus({ state: 'downloaded', version, source: 'local' })
      return
    }
    this.sendStatus({ state: 'downloading', percent: 0, version, source: 'local' })
    void downloadOrcaNextInstaller(build, (percent) => {
      if (this.orcaNextBuild === build) {
        this.sendStatus({ state: 'downloading', percent, version, source: 'local' })
      }
    }).then(
      () => this.sendStatus({ state: 'downloaded', version, source: 'local' }),
      (error: unknown) =>
        this.sendStatus({
          state: 'error',
          message: `Could not download OrcaNext ${version}: ${error instanceof Error ? error.message : String(error)}`,
          failurePhase: 'download',
          version,
          source: 'local'
        })
    )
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
