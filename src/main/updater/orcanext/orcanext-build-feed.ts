import { runProcess } from '@orca/process-host'
import { app, net } from 'electron'
import { createWriteStream, watch } from 'node:fs'
import { access, mkdir, readFile, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { rm } from '../../filesystem/asar-transparent-fs'
import { compareVersions } from '../releases/updater-fallback'

/**
 * OrcaNext fork: the update feed is the newest of the local build and the newest GitHub release.
 * The orcanext-update skill writes `resources/orcanext-build.json` into each build, points
 * `%LOCALAPPDATA%\OrcaNext\latest-build.json` at it and releases it on tomaszklin/OrcaNext with the
 * same file as an asset; an installed build whose own file is older (or missing) offers the newer one.
 */
export type OrcaNextBuild = {
  id: string
  version: string
  commit: string
  builtAt: string
  /** The build's `win-unpacked` folder. */
  path: string
  /** The skill's install-and-restart.ps1, which swaps the install folder once Orca has quit. */
  script: string
  /** Plugin folders to reinstall once the new build runs. */
  plugins: string[]
  /** A GitHub release's installer URL; empty for a local build. */
  installer: string
}

const LATEST = join(process.env.LOCALAPPDATA ?? '', 'OrcaNext', 'latest-build.json')
const DOWNLOADS = join(process.env.LOCALAPPDATA ?? '', 'OrcaNext', 'downloads')
const RELEASES = 'https://github.com/tomaszklin/OrcaNext/releases'
const TASK = 'OrcaNext-update'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function readJson(path: string): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = JSON.parse(await readFile(path, 'utf8'))
    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

async function readLocalBuild(): Promise<OrcaNextBuild | null> {
  const latest = await readJson(LATEST)
  if (!latest || !text(latest.id) || !text(latest.path) || !text(latest.script)) {
    return null
  }
  const build: OrcaNextBuild = {
    id: text(latest.id),
    version: text(latest.version),
    commit: text(latest.commit),
    builtAt: text(latest.builtAt),
    path: text(latest.path),
    script: text(latest.script),
    // Windows PowerShell writes a one-item array as its item.
    plugins: [latest.plugins].flat().filter((p) => typeof p === 'string'),
    installer: ''
  }
  try {
    await access(join(build.path, 'Orca.exe'))
    await access(build.script)
  } catch {
    return null
  }
  return build
}

async function readGitHubBuild(): Promise<OrcaNextBuild | null> {
  try {
    const response = await net.fetch(`${RELEASES}/latest/download/orcanext-build.json`, {
      signal: AbortSignal.timeout(30_000)
    })
    const latest: unknown = response.ok ? await response.json() : null
    if (!isRecord(latest) || !text(latest.id) || !/^v[\w.+-]+$/.test(text(latest.tag))) {
      return null
    }
    return {
      id: text(latest.id),
      version: text(latest.version),
      commit: text(latest.commit),
      builtAt: text(latest.builtAt),
      path: '',
      script: '',
      plugins: [],
      installer: `${RELEASES}/download/${text(latest.tag)}/orcanext-windows-setup.exe`
    }
  } catch {
    return null
  }
}

/** The newest published build when it is newer than this one, else null. */
export async function findNewerOrcaNextBuild(): Promise<OrcaNextBuild | null> {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) {
    return null
  }
  const [own, local, remote] = await Promise.all([
    readJson(join(process.resourcesPath, 'orcanext-build.json')),
    readLocalBuild(),
    readGitHubBuild()
  ])
  const ownBuiltAt = Date.parse(text(own?.builtAt))
  const newer = [local, remote].filter(
    (build): build is OrcaNextBuild =>
      build !== null &&
      build.id !== text(own?.id) &&
      !(Date.parse(build.builtAt) <= ownBuiltAt) &&
      // Why: Orca's databases only migrate forward, so never offer an older Orca release.
      !(build.version && compareVersions(build.version, app.getVersion()) < 0)
  )
  // The local copy of the same build needs no download, so it wins a tie.
  return newer.sort((a, b) => Date.parse(b.builtAt) - Date.parse(a.builtAt))[0] ?? null
}

function installerFile(build: OrcaNextBuild): string {
  return join(DOWNLOADS, `orcanext-${build.id.replace(/[^\w.-]/g, '_')}.exe`)
}

/** Downloads a GitHub build's installer once; a finished file is reused. */
export async function downloadOrcaNextInstaller(
  build: OrcaNextBuild,
  onPercent: (percent: number) => void
): Promise<void> {
  const file = installerFile(build)
  if (
    await access(file).then(
      () => true,
      () => false
    )
  ) {
    return
  }
  // Only the newest installer is kept; each is about 200 MB.
  await rm(DOWNLOADS, { recursive: true, force: true })
  await mkdir(DOWNLOADS, { recursive: true })
  const response = await net.fetch(build.installer)
  const body = response.body
  if (!response.ok || !body) {
    throw new Error(`GitHub answered ${response.status}`)
  }
  const total = Number(response.headers.get('content-length')) || 0
  let received = 0
  let reported = 0
  await pipeline(
    async function* () {
      const reader = body.getReader()
      for (let read = await reader.read(); !read.done; read = await reader.read()) {
        received += read.value.length
        const percent = total ? Math.floor((received / total) * 100) : 0
        if (percent > reported) {
          reported = percent
          onPercent(percent)
        }
        yield read.value
      }
    },
    createWriteStream(`${file}.part`)
  )
  await rename(`${file}.part`, file)
}

/** Calls back once the skill (re)publishes `latest-build.json`, so a new build shows at once. */
export function watchOrcaNextBuilds(onPublish: () => void): void {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) {
    return
  }
  const folder = dirname(LATEST)
  let settle: ReturnType<typeof setTimeout> | undefined
  void mkdir(folder, { recursive: true })
    .then(() => {
      const watcher = watch(folder, (_event, file) => {
        if (file && file.toLowerCase() !== 'latest-build.json') {
          return
        }
        // Why: one publish writes the file in several events.
        clearTimeout(settle)
        settle = setTimeout(onPublish, 1000)
      })
      watcher.on('error', () => watcher.close())
      watcher.unref()
    })
    .catch(() => undefined)
}

/**
 * Starts the install in a scheduled task, outside Orca's process tree: the skill's folder swap for
 * a local build, or a GitHub build's installer run the way Orca's own NSIS updater runs it.
 */
export async function startOrcaNextInstall(build: OrcaNextBuild): Promise<void> {
  const quote = (value: string) => `'${value.replace(/'/g, "''")}'`
  const [execute, args] = build.installer
    ? [installerFile(build), '--updated /S --force-run']
    : [
        'conhost.exe',
        `--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${build.script}" -Now -Source "${build.path}" -PluginDir "${build.plugins.join(';')}"`
      ]
  const command = [
    `$action = New-ScheduledTaskAction -Execute ${quote(execute)} -Argument ${quote(args)}`,
    '$settings = New-ScheduledTaskSettingsSet -MultipleInstances Parallel -ExecutionTimeLimit ([TimeSpan]::Zero)',
    `Register-ScheduledTask -TaskName '${TASK}' -Action $action -Settings $settings -Force | Out-Null`,
    `Start-ScheduledTask -TaskName '${TASK}'`
  ].join('; ')
  const result = await runProcess({
    program: 'powershell.exe',
    args: ['-NoProfile', '-NonInteractive', '-Command', command],
    timeoutMs: 60_000
  })
  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || `PowerShell exited with ${result.code}`)
  }
}
