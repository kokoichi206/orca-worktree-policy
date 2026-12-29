import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import type { PluginHooks } from 'orca/worker'
import type { Policy } from './policy'
import * as worker from './worker'

const hook = 'workspace.create.before'
const worktree = {
  kind: 'worktree',
  projectId: 'abc',
  name: 'feature',
  branch: 'feature/abc',
  base: 'main'
} satisfies PluginHooks[typeof hook]['event']

const defaults = { mode: 'blacklist', allowedProjects: [], blockedProjects: [] } satisfies Policy

async function decide(changes: Partial<Policy>, projectId = worktree.projectId) {
  const host = mockHost({ settings: { policy: { ...defaults, ...changes } } })
  const plugin = await mountWorker(worker, { host })
  const decision = await plugin.hooks.fire(hook, { ...worktree, projectId })
  await plugin.deactivate()
  return decision
}

test('starts unrestricted and preserves the old comma and newline settings until the first save', async () => {
  const host = mockHost()
  const plugin = await mountWorker(worker, { host })
  assert.deepEqual(await plugin.hooks.fire(hook, worktree), { kind: 'continue', event: worktree })
  const legacy = { blockedProjects: 'first, ,\r\n  abc  \nlast,', allowedProjects: 'other' }
  host.respond('settings.get', { settings: legacy })
  assert.equal((await plugin.hooks.fire(hook, worktree)).kind, 'deny')
  host.respond('settings.get', { settings: { ...legacy, mode: 'whitelist' } })
  assert.equal((await plugin.hooks.fire(hook, worktree)).kind, 'deny')
  host.respond('settings.get', { settings: { ...legacy, policy: defaults } })
  assert.equal((await plugin.hooks.fire(hook, worktree)).kind, 'continue')
  await plugin.deactivate()
})

test('lists Git projects only and preserves the host truncation flag', async () => {
  const git = { name: 'tasks', path: '/tasks', hostId: 'local', kind: 'git', id: 'abc' }
  const folder = { ...git, kind: 'folder', id: 'def' }
  const host = mockHost({ results: { 'project.list': { projects: [folder, git], truncated: true } } })
  const plugin = await mountWorker(worker, { host })
  assert.deepEqual(await plugin.request('projects.list'), { projects: [git], truncated: true })
  assert.deepEqual(plugin.refusals, [])
  await plugin.deactivate()
})

test('allows worktrees by default and uses only the blacklist until the mode changes', async () => {
  assert.deepEqual(await decide({}), { kind: 'continue', event: worktree })
  assert.equal((await decide({ blockedProjects: ['abc'] })).kind, 'deny')
  assert.equal((await decide({ allowedProjects: ['other'] })).kind, 'continue')
})

test('blocks only exact IDs from the active block list', async () => {
  const settings = {
    mode: 'blacklist',
    blockedProjects: ['first', 'abc', 'last'],
    allowedProjects: ['abc']
  } satisfies Policy

  for (const id of ['first', 'abc', 'last']) {
    const decision = await decide(settings, id)
    assert(decision.kind === 'deny')
    assert.match(decision.reason, /Blocked projects/)
    assert(decision.reason.includes(`Project ID: ${id}`))
  }
  for (const id of ['ab', 'abcd', 'ABC']) {
    assert.equal((await decide(settings, id)).kind, 'continue')
  }
})

test('whitelist blocks every project when empty and allows only exact matches', async () => {
  const settings = { mode: 'whitelist', allowedProjects: [], blockedProjects: ['abc'] } satisfies Policy
  const decision = await decide(settings)
  assert(decision.kind === 'deny')
  assert.match(decision.reason, /Allowed projects/)
  assert.equal((await decide({ ...settings, allowedProjects: ['abcd'] })).kind, 'deny')
  assert.deepEqual(await decide({ ...settings, allowedProjects: ['first', 'abc', 'last'] }), {
    kind: 'continue',
    event: worktree
  })
})

test('includes the full ID at the 500-character limit and omits it above the limit', async () => {
  const deny = (id: string) => decide({ blockedProjects: [id] }, id)
  const sample = await deny('a')
  assert(sample.kind === 'deny')
  const id = 'a'.repeat(500 - sample.reason.length + 1)
  const atLimit = await deny(id)
  assert(atLimit.kind === 'deny')
  assert.equal(atLimit.reason.length, 500)
  assert(atLimit.reason.endsWith(id))

  for (const oversized of [id + 'a', 'a'.repeat(2048)]) {
    const decision = await deny(oversized)
    assert(decision.kind === 'deny')
    assert(decision.reason.length <= 500)
    assert(!decision.reason.includes('Project ID:'))
  }
})

test('off ignores both lists', async () => {
  const settings = { mode: 'off', blockedProjects: ['abc'], allowedProjects: [] } satisfies Policy
  assert.deepEqual(await decide(settings), { kind: 'continue', event: worktree })
})

test('passes folders unchanged without reading settings', async () => {
  const host = mockHost({ settings: { policy: { ...defaults, mode: 'whitelist' } } })
  const plugin = await mountWorker(worker, { host })
  const folder = { kind: 'folder', projectId: 'abc', name: 'notes' } as const
  assert.deepEqual(await plugin.hooks.fire(hook, folder), { kind: 'continue', event: folder })
  assert.deepEqual(host.callsOf('settings.get'), [])
  await plugin.deactivate()
})

test('applies settings changes on the next creation without restarting the worker', async () => {
  const host = mockHost({ settings: { policy: { ...defaults, blockedProjects: ['abc'] } } })
  const plugin = await mountWorker(worker, { host })
  assert.equal((await plugin.hooks.fire(hook, worktree)).kind, 'deny')
  host.respond('settings.get', {
    settings: { policy: { ...defaults, mode: 'off', blockedProjects: ['abc'] } }
  })
  assert.equal((await plugin.hooks.fire(hook, worktree)).kind, 'continue')
  await plugin.deactivate()
})

test('continues unchanged when Orca cannot read settings', async () => {
  const host = mockHost()
  host.respond('settings.get', () => {
    throw hostError('action_failed', 'Settings unavailable')
  })
  const plugin = await mountWorker(worker, { host })
  assert.deepEqual(await plugin.hooks.fire(hook, worktree), { kind: 'continue', event: worktree })
  assert.equal(host.callsOf('settings.get').length, 1)
  await plugin.deactivate()
})
