import type { OrcaWorkerApi } from 'orca/worker'
import { readPolicy, type Policy } from './policy'

function denialReason(policy: Policy, projectId: string): string | undefined {
  switch (policy.mode) {
    case 'blacklist':
      if (policy.blockedProjects.includes(projectId)) {
        return 'Uncheck this project under Blocked projects'
      }
      return undefined
    case 'whitelist':
      if (!policy.allowedProjects.includes(projectId)) {
        return 'Check this project under Allowed projects'
      }
      return undefined
    case 'off':
      return undefined
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('projects.list', async () => {
    const { projects, truncated } = await orca.host.call('project.list')
    return { projects: projects.filter((project) => project.kind === 'git'), truncated }
  })

  orca.hooks.on('workspace.create.before', async (event) => {
    if (event.kind !== 'worktree') return undefined

    const policy = readPolicy(await orca.settings.get())
    const reason = denialReason(policy, event.projectId)
    if (!reason) return undefined

    // Orca rejects denial messages over 500 characters, even for longer project IDs.
    const message = `New worktrees are blocked. ${reason} in the Worktree Policy panel and apply changes.`
    const withId = `${message} Project ID: ${event.projectId}`
    return { deny: withId.length <= 500 ? withId : message }
  })
}
