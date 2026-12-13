import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** OrcaNext: a folder with a P4CONFIG file at its top is a Perforce workspace, never a Git project, whatever .git it holds. */
export function isPerforceRoot(path: string): boolean {
  return ['.p4config', process.env.P4CONFIG].some((name) => !!name && existsSync(join(path, name)))
}
