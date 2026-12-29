import { defineCheck } from 'orca/testing'
import type { ProjectList } from './protocol'

const catalog = {
  projects: [
    { id: 'one', name: 'tasks', kind: 'git', path: '/Users/me/Projects/tasks', hostId: 'local' },
    { id: 'two', name: 'website', kind: 'git', path: '/srv/website', hostId: 'ssh:dev' },
    { id: 'three', name: 'tasks', kind: 'git', path: '/srv/tasks', hostId: 'ssh:dev' },
    { id: 'four', name: 'notes', kind: 'folder', path: '/notes', hostId: 'local' }
  ],
  truncated: false
} satisfies ProjectList
const results = { 'project.list': catalog }

export default defineCheck({
  fresh: { results },
  blocked: {
    results,
    settings: { policy: { mode: 'blacklist', blockedProjects: ['one'], allowedProjects: [] } }
  },
  restricted: { results, settings: { mode: 'whitelist' } },
  off: { results, settings: { mode: 'off' } },
  partial: {
    results: { 'project.list': { ...catalog, truncated: true } },
    settings: { blockedProjects: 'missing' }
  }
})
