import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { inspectFolderToGitConversion } from '../workspaces/catalog/folder-repo-git-conversion'
import {
  inspectGitRepoAccessAsync,
  inspectGitRepoForRegistrationAsync
} from '../git/repositories/discovery/repo-detection'

let root: string | undefined

afterEach(() => {
  if (root) {
    rmSync(root, { recursive: true, force: true })
  }
})

it('never treats a Perforce workspace root as a Git project, even with a working .git', async () => {
  root = mkdtempSync(join(tmpdir(), 'orca-perforce-root-'))
  execFileSync('git', ['init', '--quiet'], { cwd: root })
  expect((await inspectGitRepoAccessAsync(root)).isRepo).toBe(true)

  writeFileSync(join(root, '.p4config'), 'P4CLIENT=test\n')
  expect((await inspectGitRepoAccessAsync(root)).isRepo).toBe(false)
  expect((await inspectGitRepoForRegistrationAsync(root)).isRepo).toBe(false)
  expect((await inspectFolderToGitConversion(root)).conversion).toBeNull()
})
