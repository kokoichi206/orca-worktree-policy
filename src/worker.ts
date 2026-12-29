import type { OrcaWorkerApi } from 'orca/worker'

export type PolicySettings = {
  readonly mode: 'blacklist' | 'whitelist' | 'off'
  readonly blockedProjects: string
  readonly allowedProjects: string
}

function listsProject(list: string, projectId: string): boolean {
  return list.split(/[,\r\n]/).some((entry) => entry.trim() === projectId)
}

function denialReason(settings: PolicySettings, projectId: string): string | undefined {
  switch (settings.mode) {
    case 'blacklist':
      if (listsProject(settings.blockedProjects, projectId)) {
        return 'Blacklist mode blocked this worktree. Remove the project from Blocked projects'
      }
      return undefined
    case 'whitelist':
      if (!listsProject(settings.allowedProjects, projectId)) {
        return 'Whitelist mode blocked this worktree. Add the project to Allowed projects'
      }
      return undefined
    case 'off':
      return undefined
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.hooks.on('workspace.create.before', async (event) => {
    if (event.kind !== 'worktree') return undefined

    // Orca validates declared settings and fills in manifest defaults before returning them.
    const settings = (await orca.settings.get()) as PolicySettings
    const reason = denialReason(settings, event.projectId)
    if (!reason) return undefined

    // Orca rejects denial messages over 500 characters, even for longer project IDs.
    const message = `${reason} in Settings → Plugins → Worktree Policy.`
    const withId = `${message} Project ID: ${event.projectId}`
    return { deny: withId.length <= 500 ? withId : message }
  })
}
