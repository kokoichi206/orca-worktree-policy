import type { JsonValue } from 'orca/worker'

export type Policy = {
  readonly mode: 'blacklist' | 'whitelist' | 'off'
  readonly blockedProjects: string[]
  readonly allowedProjects: string[]
}

export const policyKey = 'policy'

type LegacySettings = {
  readonly mode?: Policy['mode']
  readonly blockedProjects?: string
  readonly allowedProjects?: string
}

function projectIds(list = ''): string[] {
  return [
    ...new Set(
      list
        .split(/[,\r\n]/)
        .map((id) => id.trim())
        .filter(Boolean)
    )
  ]
}

function isProjectList(value: JsonValue | undefined): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string')
}

// Orca validates undeclared settings as JSON only. Do not overwrite a malformed saved rule.
function isPolicy(value: JsonValue): value is Policy {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value.mode === 'blacklist' || value.mode === 'whitelist' || value.mode === 'off') &&
    isProjectList(value.blockedProjects) &&
    isProjectList(value.allowedProjects)
  )
}

export function readPolicy(settings: Record<string, JsonValue>): Policy {
  // The panel saves both lists and the mode atomically. Until its first save,
  // existing installations still use the three independent settings from v0.1.
  const stored = settings[policyKey]
  if (stored !== undefined) {
    if (!isPolicy(stored)) throw new Error('Invalid saved rule. Check the Worktree Policy settings.')
    return {
      mode: stored.mode,
      blockedProjects: [...new Set(stored.blockedProjects)],
      allowedProjects: [...new Set(stored.allowedProjects)]
    }
  }

  const legacy = settings as LegacySettings
  return {
    mode: legacy.mode ?? 'blacklist',
    blockedProjects: projectIds(legacy.blockedProjects),
    allowedProjects: projectIds(legacy.allowedProjects)
  }
}
