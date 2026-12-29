import { settings } from 'orca'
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
  assert.equal(view.find({ testId: 'b' })?.text, 'tasks ssh:dev · /srv/tasks')
  await view.type(search, '/LOCAL/TASKS')
  await view.press({ testId: 'blacklist' })
  assert.equal(view.findAll({ label: 'tasks' }).length, 1)
  await view.press(tasks)
  await view.type(search, 'web', { replace: true })
  assert.equal(view.find(tasks), null)
  assert(view.find({ type: 'Callout', text: /tasks \(\/local\/tasks\)/ }))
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
  assert.equal(view.find(tasks)?.props.current, true)
  assert.equal(view.find({ label: 'Unavailable project' })?.props.current, true)
  await view.press({ testId: 'whitelist' })
  assert.equal(view.find(tasks)?.props.current, false)
  assert.equal(view.find({ testId: 'b' })?.props.current, true)
  await view.press(tasks)
  await view.press(apply)
  assert.deepEqual(host.data().settings.policy, {
    mode: 'whitelist',
    blockedProjects: ['a', 'missing'],
    allowedProjects: ['b', 'a']
  })
  await view.press({ testId: 'off' })
  assert.equal(view.find(tasks), null)
  await view.press(apply)
  await view.unmount()
  const reopened = await mount(panel, { host })
  assert.equal(reopened.find({ testId: 'off' })?.props.current, true)
  await reopened.press({ testId: 'blacklist' })
  assert.equal(reopened.find(tasks)?.props.current, true)
  assert.equal(reopened.find({ label: 'Unavailable project' })?.props.current, true)
  await reopened.unmount()
})

test('requires confirmation before blocking every project and lets the user discard changes', async () => {
  const host = mockHost({ requests: { 'projects.list': catalog } })
  const view = await mount(panel, { host })
  await view.press({ testId: 'whitelist' })
  assert.equal(view.find(apply)?.disabled, true)
  await view.toggle({ label: /Block new worktrees in all/ })
  assert.equal(view.find(apply)?.disabled, false)
  await view.press({ text: 'Discard' })
  assert.equal(view.find({ testId: 'blacklist' })?.props.current, true)
  assert.equal(host.callsOf('settings.set').length, 0)
  await view.press({ testId: 'whitelist' })
  await view.press(tasks)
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
  await view.press(tasks)
  await view.press(apply)
  assert(view.find({ text: /Save failed/ }))
  assert.equal(view.find(tasks)?.props.current, true)
  assert.equal(view.find(apply)?.disabled, false)
  assert.equal(host.data().settings.policy, undefined)
  await view.unmount()
})

test('shows the exact project in the preview and keeps the saved policy until Apply', async () => {
  const host = mockHost({ requests: { 'projects.list': catalog } })
  const view = await mount(panel, { host })
  await view.press({ testId: 'c' })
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
  await view.press(tasks)
  host.respond('settings.get', {
    settings: { policy: { mode: 'off', blockedProjects: [], allowedProjects: [] } }
  })
  await view.press(apply)
  assert(view.find({ text: /changed in another panel/ }))
  assert.equal(host.callsOf('settings.set').length, 0)
  await view.press({ text: 'Discard' })
  assert.equal(view.find({ testId: 'off' })?.props.current, true)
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
  assert.equal(view.find({ label: /Block new worktrees in all/ }), null)
  assert(view.find({ text: /Unavailable projects stay selected/ }))
  await view.press({ label: 'Unavailable project' })
  assert.equal(view.find(apply)?.disabled, true)
  await view.press({ testId: 'shared' })
  await view.press(apply)
  assert.deepEqual(host.data().settings.policy, {
    mode: 'whitelist',
    blockedProjects: [],
    allowedProjects: ['shared']
  })
  await view.unmount()
})

test('keeps rows in place while editing and pins applied choices', async () => {
  const host = mockHost({ requests: { 'projects.list': catalog } })
  const view = await mount(panel, { host })
  const order = () =>
    view
      .findAll({ type: 'ListItem' })
      .map((row) => row.key)
      .slice(-3)
  assert.deepEqual(order(), ['a', 'b', 'c'])
  await view.press({ testId: 'c' })
  assert.deepEqual(order(), ['a', 'b', 'c'])
  await view.press(tasks)
  assert.deepEqual(order(), ['a', 'b', 'c'])
  await view.press(apply)
  assert.deepEqual(order(), ['a', 'c', 'b'])
  assert.deepEqual(view.warnings, [])
  await view.unmount()
})

test('shows a load error instead of replacing invalid host settings', async () => {
  const host = mockHost({ requests: { 'projects.list': catalog }, settings: { policy: null } })
  const view = await mount(panel, { host })
  assert(view.find({ text: /Invalid saved rule/ }))
  assert.equal(view.find(apply), null)
  assert.equal(host.callsOf('settings.set').length, 0)
  await view.unmount()
})

test('keeps the draft editable when an external change is reverted', async () => {
  const host = mockHost({ requests: { 'projects.list': catalog } })
  const view = await mount(panel, { host })
  await view.press(tasks)
  const original = { mode: 'blacklist', blockedProjects: [], allowedProjects: [] }
  await settings.set('policy', { ...original, mode: 'off' })
  await view.settled()
  assert(view.find({ text: /changed in another panel/ }))
  assert.equal(view.find(apply)?.disabled, true)
  await settings.set('policy', original)
  await view.settled()
  assert.equal(view.find(apply)?.disabled, false)
  assert.equal(view.find(tasks)?.props.current, true)
  await view.press(apply)
  assert.deepEqual(host.data().settings.policy, { ...original, blockedProjects: ['a'] })
  await view.unmount()
})

test('counts a repeated project ID in stored settings only once', async () => {
  const host = mockHost({
    requests: { 'projects.list': catalog },
    settings: { policy: { mode: 'blacklist', blockedProjects: ['a', 'a'], allowedProjects: [] } }
  })
  const view = await mount(panel, { host })
  assert(view.find({ type: 'Badge', text: '1' }))
  assert.equal(view.find({ text: /Unavailable projects stay selected/ }), null)
  await view.unmount()
})

test('suspends an open panel until invalid external settings are repaired', async () => {
  const host = mockHost({ requests: { 'projects.list': catalog } })
  const view = await mount(panel, { host })
  const original = { mode: 'blacklist', blockedProjects: [], allowedProjects: [] }
  await settings.set('policy', null)
  await view.settled()
  assert(view.find({ text: /Invalid saved rule/ }))
  assert.equal(view.find({ text: 'Saved' }), null)
  assert.equal(view.find({ text: /Current rule/ }), null)
  assert.equal(view.find(tasks), null)
  await settings.set('policy', original)
  await view.settled()
  assert(view.find({ text: 'Saved' }))
  await view.press(tasks)
  await settings.set('policy', null)
  await view.settled()
  assert.equal(view.find(apply), null)
  host.respond('settings.get', { settings: { policy: original } })
  await view.press({ text: 'Retry' })
  assert.equal(view.find(tasks)?.props.current, true)
  assert.equal(view.find(apply)?.disabled, false)
  await view.unmount()
})
