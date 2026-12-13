import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { readRuntimeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import type { RuntimeFileReadArgs } from '@/runtime/files/runtime-file-client-types'
import type { DiffContent } from './editor-panel-content-types'

/** OrcaNext: what a plugin's `editor.openDiff` compares a file with, by workspace and path. Memory
 *  only, so a restored tab cannot load until the plugin opens it again. */
const bases = new Map<string, string>()
const keyOf = (worktreeId: string, relativePath: string): string => `${worktreeId}\n${relativePath}`

export function setPluginDiffBase(worktreeId: string, relativePath: string, base: string): void {
  bases.set(keyOf(worktreeId, relativePath), base)
}

/** The working-tree diff of a file a plugin gave the base of, read like Git's: base vs. disk. */
export function readPluginBaseDiff(
  file: OpenFile,
  read: Pick<RuntimeFileReadArgs, 'target' | 'connectionId'>
): Promise<DiffContent> | null {
  const base =
    file.mode === 'diff' && file.diffSource === 'unstaged'
      ? bases.get(keyOf(file.worktreeId, file.relativePath))
      : undefined
  if (base === undefined) {
    return null
  }
  return readRuntimeFileContent({
    ...read,
    filePath: file.filePath,
    relativePath: file.relativePath,
    worktreeId: file.worktreeId
  }).then((current) =>
    current.isBinary
      ? {
          kind: 'binary',
          originalContent: '',
          modifiedContent: '',
          originalIsBinary: false,
          modifiedIsBinary: true
        }
      : {
          kind: 'text',
          originalContent: base,
          modifiedContent: current.content,
          originalIsBinary: false,
          modifiedIsBinary: false
        }
  )
}
