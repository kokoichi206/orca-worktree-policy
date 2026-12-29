import { assert, hostError, mockHost, mount, mountWorker, test } from 'orca/testing'
import * as panel from './panel'
import * as worker from './worker'
import type { ProjectList } from './protocol'

const catalog = {
  projects: [
    { id: 'a', name: 'tasks', kind: 'git', path: '/local/tasks', hostId: 'local' },
    { id: 'b', name: 'tasks', kind: 'git', path: '/srv/tasks', hostId: 'ssh:dev' },
    { id: 'c', name: 'web', kind: 'git', path: '/local/web', hostId: 'local' }
  ],
  truncated: false
} satisfies ProjectList
const mode = { label: 'Worktree creation' }
const apply = { text: 'Apply changes' }
const search = { label: 'Find projects' }
const tasks = { testId: 'a' }

test('filters without losing selections and applies only to the chosen Git project', async () => {
  const host = mockHost({ results: { 'project.list': catalog } })
  const plugin = await mountWorker(worker, { host })
  const view = await mount(panel, { host })
  const create = (projectId: string) =>
    plugin.hooks.fire('workspace.create.before', { kind: 'worktree', name: 'new', projectId })
  assert.equal(view.findAll({ label: 'tasks' }).length, 2)
  assert.equal(view.find({ testId: 'b' })?.props.description, 'ssh:dev · /srv/tasks')
  await view.type(search, '/LOCAL/TASKS')
  assert.equal(view.findAll({ label: 'tasks' }).length, 1)
  await view.toggle(tasks)
  await view.type(search, 'web', { replace: true })
  assert.equal(view.find(tasks), null)
  assert.equal((await create('a')).kind, 'continue')
  await view.press(apply)
  assert.equal((await create('a')).kind, 'deny')
  assert.equal((await create('b')).kind, 'continue')
  assert.equal(host.callsOf('settings.set').length, 1)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(host.refusals, [])
  await view.unmount()
  await plugin.deactivate()
})

test('keeps separate lists across mode changes, off and reopening the panel', async () => {
  const host = mockHost({
    requests: { 'projects.list': catalog },
    settings: { blockedProjects: 'a, missing', allowedProjects: 'b' }
  })
  const view = await mount(panel, { host })
  assert.equal(view.valueOf(tasks), true)
  assert.equal(view.valueOf({ label: 'Unavailable project' }), true)
  await view.select(mode, 'whitelist')
  assert.equal(view.valueOf(tasks), false)
  assert.equal(view.valueOf({ testId: 'b' }), true)
  await view.toggle(tasks)
  await view.press(apply)
  assert.deepEqual(host.data().settings.policy, {
    mode: 'whitelist',
    blockedProjects: ['a', 'missing'],
    allowedProjects: ['b', 'a']
  })
  await view.select(mode, 'off')
  assert.equal(view.find(tasks), null)
  await view.press(apply)
  await view.unmount()
  const reopened = await mount(panel, { host })
  assert.equal(reopened.valueOf(mode), 'off')
  await reopened.select(mode, 'blacklist')
  assert.equal(reopened.valueOf(tasks), true)
  assert.equal(reopened.valueOf({ label: 'Unavailable project' }), true)
  await reopened.unmount()
})

test('requires confirmation before blocking every project and lets the user discard changes', async () => {
  const host = mockHost({ requests: { 'projects.list': catalog } })
  const view = await mount(panel, { host })
  await view.select(mode, 'whitelist')
  assert.equal(view.find(apply)?.disabled, true)
  await view.toggle({ label: /Block new worktrees in all/ })
  assert.equal(view.find(apply)?.disabled, false)
  await view.press({ text: 'Discard' })
  assert.equal(view.valueOf(mode), 'blacklist')
  assert.equal(host.callsOf('settings.set').length, 0)
  await view.select(mode, 'whitelist')
  await view.toggle(tasks)
  assert.equal(view.find(apply)?.disabled, false)
  await view.press(apply)
  assert.deepEqual(host.data().settings.policy, {
    mode: 'whitelist',
    allowedProjects: ['a'],
    blockedProjects: []
  })
  await view.unmount()
})

test('retains the draft and shows the error when saving fails', async () => {
  const host = mockHost({
    requests: { 'projects.list': catalog },
    results: {
      'settings.set': () => {
        throw hostError('action_failed', 'Save failed')
      }
    }
  })
  const view = await mount(panel, { host })
  await view.toggle(tasks)
  await view.press(apply)
  assert(view.find({ text: /Save failed/ }))
  assert.equal(view.valueOf(tasks), true)
  assert.equal(view.find(apply)?.disabled, false)
  assert.equal(host.data().settings.policy, undefined)
  await view.unmount()
})

test('shows the exact project in the preview and keeps the saved policy until Apply', async () => {
  const host = mockHost({ requests: { 'projects.list': catalog } })
  const view = await mount(panel, { host })
  await view.toggle({ testId: 'c' })
  assert.equal(
    view.find({ type: 'Callout' })?.text,
    'After applying Orca will block new worktrees only in web.'
  )
  assert(view.find({ text: 'Unsaved' }))
  assert.equal(host.callsOf('settings.set').length, 0)
  await view.press(apply)
  assert(view.find({ text: 'Saved' }))
  assert.equal(view.find(apply)?.disabled, true)
  await view.unmount()
})

test('refuses to overwrite a newer saved rule and reloads it on discard', async () => {
  const host = mockHost({ requests: { 'projects.list': catalog } })
  const view = await mount(panel, { host })
  await view.toggle(tasks)
  host.respond('settings.get', {
    settings: { policy: { mode: 'off', blockedProjects: [], allowedProjects: [] } }
  })
  await view.press(apply)
  assert(view.find({ text: /changed in another panel/ }))
  assert.equal(host.callsOf('settings.set').length, 0)
  await view.press({ text: 'Discard' })
  assert.equal(view.valueOf(mode), 'off')
  await view.unmount()
})

test('keeps one choice for a shared project ID and warns about incomplete project results', async () => {
  const host = mockHost({
    requests: {
      'projects.list': {
        projects: catalog.projects.map((p) => ({ ...p, id: 'shared' })),
        truncated: true
      }
    },
    settings: { mode: 'whitelist', allowedProjects: 'missing' }
  })
  const view = await mount(panel, { host })
  assert.equal(view.findAll({ testId: 'shared' }).length, 1)
  assert(view.find({ text: /partial list/ }))
  await view.toggle({ label: 'Unavailable project' })
  assert.equal(view.find(apply)?.disabled, true)
  await view.toggle({ testId: 'shared' })
  await view.press(apply)
  assert.deepEqual(host.data().settings.policy, {
    mode: 'whitelist',
    blockedProjects: [],
    allowedProjects: ['shared']
  })
  await view.unmount()
})
