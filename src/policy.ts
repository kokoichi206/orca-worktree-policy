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

export function readPolicy(settings: Record<string, JsonValue>): Policy {
  // The panel saves both lists and the mode atomically. Until its first save,
  // existing installations still use the three independent settings from v0.1.
  const stored = settings[policyKey]
  if (stored !== undefined) return stored as Policy

  const legacy = settings as LegacySettings
  return {
    mode: legacy.mode ?? 'blacklist',
    blockedProjects: projectIds(legacy.blockedProjects),
    allowedProjects: projectIds(legacy.allowedProjects)
  }
}
