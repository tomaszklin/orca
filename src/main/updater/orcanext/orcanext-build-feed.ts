import { runProcess } from '@orca/process-host'
import { watch } from 'node:fs'
import { access, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/**
 * OrcaNext fork: the update feed is the newest local build. The orcanext-update skill writes
 * `resources/orcanext-build.json` into each build and points `%LOCALAPPDATA%\OrcaNext\latest-build.json`
 * at it; an installed build whose own file is older (or missing) offers the newer one.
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
}

const LATEST = join(process.env.LOCALAPPDATA ?? '', 'OrcaNext', 'latest-build.json')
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

/** The newest published build when it is newer than this one, else null. */
export async function findNewerOrcaNextBuild(): Promise<OrcaNextBuild | null> {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) {
    return null
  }
  const [own, latest] = await Promise.all([
    readJson(join(process.resourcesPath, 'orcanext-build.json')),
    readJson(LATEST)
  ])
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
    plugins: [latest.plugins].flat().filter((p) => typeof p === 'string')
  }
  if (build.id === text(own?.id) || Date.parse(build.builtAt) <= Date.parse(text(own?.builtAt))) {
    return null
  }
  try {
    await access(join(build.path, 'Orca.exe'))
    await access(build.script)
  } catch {
    return null
  }
  return build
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

/** Starts the swap in a scheduled task, outside Orca's process tree; it waits for Orca to quit. */
export async function startOrcaNextInstall(build: OrcaNextBuild): Promise<void> {
  const quote = (value: string) => `'${value.replace(/'/g, "''")}'`
  const args = `--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${build.script}" -Now -Source "${build.path}" -PluginDir "${build.plugins.join(';')}"`
  const command = [
    `$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument ${quote(args)}`,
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
