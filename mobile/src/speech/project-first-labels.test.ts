import { describe, expect, it } from 'vitest'
import {
  PROJECT_ROW_NEST,
  projectFirstPlace,
  projectFirstRow,
  projectFirstRowText,
  projectFirstTitle,
  projectSessionCounts,
  shownBranchName,
  topLevelSessionCount
} from './project-first-labels'

describe('project-first labels', () => {
  it('names a main checkout after its project, not its branch', () => {
    const title = projectFirstTitle({
      name: 'main',
      repo: 'OrcaVoice',
      branch: 'refs/heads/main'
    })
    expect(title).toBe('OrcaVoice')
    expect(shownBranchName('refs/heads/main', title)).toBe('')
  })

  it('keeps a feature branch name and does not repeat it below', () => {
    const title = projectFirstTitle({
      name: 'read-aloud',
      repo: 'OrcaVoice',
      branch: 'read-aloud'
    })
    expect(title).toBe('read-aloud')
    expect(shownBranchName('read-aloud', title)).toBe('')
  })

  it('keeps a name someone set', () => {
    const title = projectFirstTitle({
      name: 'Phone app',
      repo: 'OrcaVoice',
      branch: 'main'
    })
    expect(title).toBe('Phone app')
    expect(shownBranchName('main', title)).toBe('')
    expect(shownBranchName('fix-x', title)).toBe('fix-x')
  })

  it('puts the project first in the agent footer', () => {
    expect(
      projectFirstPlace({
        workspaceName: 'main',
        repo: 'OrcaVoice',
        branch: 'main'
      })
    ).toBe('OrcaVoice')
    expect(
      projectFirstPlace({
        workspaceName: 'Phone app',
        repo: 'OrcaVoice',
        branch: 'main'
      })
    ).toBe('OrcaVoice · Phone app')
  })
})

describe('project-first rows', () => {
  const main = { displayName: 'voice', repo: 'OrcaVoice', branch: 'voice', isMainWorktree: true }

  it('shows no branch for a main checkout, even off the default branch', () => {
    expect(projectFirstRowText(main, null)).toEqual({ title: 'OrcaVoice', metaText: '' })
  })

  it('lets the agents stand in for a title that repeats the project header', () => {
    const row = projectFirstRow({ ...main, agents: [{}] }, 'Folder', true, true)
    expect(row).toMatchObject({ hideTitle: true, sessionsOnly: true, nest: PROJECT_ROW_NEST })
    expect(projectFirstRow(main, 'Folder', true, true)).toMatchObject({
      hideTitle: false,
      sessionsOnly: false,
      titleRepeats: true
    })
  })

  it('under a project shows only the sessions of a branch workspace too', () => {
    const branch = { displayName: 'fix-x', repo: 'Orca', branch: 'fix-x' }
    expect(projectFirstRow({ ...branch, agents: [{}] }, 'Folder', true, true)).toMatchObject({
      sessionsOnly: true,
      hideTitle: true
    })
    // Without sessions it keeps its name, so it can still be opened, but no branch line.
    expect(projectFirstRow(branch, 'Folder', true, true)).toMatchObject({
      title: 'fix-x',
      metaText: '',
      sessionsOnly: false,
      titleRepeats: false
    })
  })

  it('keeps a folder workspace line only outside a project', () => {
    const folder = {
      displayName: 'Notes',
      repo: 'Notes',
      branch: '',
      workspaceKind: 'folder-workspace'
    }
    expect(projectFirstRow(folder, 'C:/notes', false, true).metaText).toBe('C:/notes')
    expect(projectFirstRow(folder, 'C:/notes', true, true).metaText).toBe('')
  })

  it('shows the workspace whole when agent rows are off', () => {
    expect(projectFirstRow({ ...main, agents: [{}] }, 'Folder', true, false)).toMatchObject({
      sessionsOnly: false,
      hideTitle: false
    })
  })

  it('keeps the title outside a project group', () => {
    expect(projectFirstRow({ ...main, agents: [{}] }, 'Folder', false, true)).toMatchObject({
      title: 'OrcaVoice',
      hideTitle: false,
      nest: 0
    })
  })
})

describe('project session counts', () => {
  const agent = (paneKey: string, parentPaneKey: string | null = null) => ({
    paneKey,
    parentPaneKey
  })

  it('counts top-level sessions, not the agents they spawned', () => {
    expect(topLevelSessionCount(undefined)).toBe(0)
    expect(topLevelSessionCount([agent('a'), agent('b'), agent('c', 'a')])).toBe(2)
    // A parent in another workspace leaves the session at this one's top level.
    expect(topLevelSessionCount([agent('w', 'elsewhere')])).toBe(1)
  })

  it('adds up every workspace of a project, leaving archived and bot homes out', () => {
    const counts = projectSessionCounts([
      { repoId: 'orca', agents: [agent('a'), agent('b')] },
      { repoId: 'orca', agents: [agent('c')] },
      { repoId: 'orca', isArchived: true, agents: [agent('d')] },
      { repoId: 'bot', botHome: true, agents: [agent('e')] },
      { repoId: 'empty', agents: [] }
    ])
    expect(counts.get('orca')).toBe(3)
    expect(counts.get('bot')).toBeUndefined()
    expect(counts.get('empty')).toBe(0)
  })
})
