import { access } from 'node:fs/promises'
import { join } from 'node:path'

/** OrcaNext: a folder with a P4CONFIG file at its top is a Perforce workspace, never a Git project, whatever .git it holds. */
export async function isPerforceRoot(path: string): Promise<boolean> {
  for (const name of new Set(['.p4config', process.env.P4CONFIG])) {
    if (
      name &&
      (await access(join(path, name)).then(
        () => true,
        () => false
      ))
    ) {
      return true
    }
  }
  return false
}
