import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Checkbox,
  EmptyState,
  Heading,
  IconButton,
  Input,
  plugin,
  List,
  ListItem,
  read,
  Row,
  Separator,
  set,
  settings,
  Spinner,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import { policyKey, readPolicy, type Policy } from './policy'
import type { Project, ProjectList } from './protocol'

const modes = [
  { value: 'blacklist', label: 'Block in selected projects' },
  { value: 'whitelist', label: 'Allow only in selected projects' },
  { value: 'off', label: 'Allow in all projects (off)' }
] as const satisfies readonly { value: Policy['mode']; label: string }[]

type Editor = {
  readonly saved: Policy
  readonly draft: Policy
  readonly catalog: ProjectList
}

const editor = atom<Editor | null>(null)
const search = atom('')
const busy = atom(false)
const error = atom('')
const confirmAll = atom(false)
const stale = atom(false)

function samePolicy(a: Policy, b: Policy): boolean {
  return (
    a.mode === b.mode &&
    (['blockedProjects', 'allowedProjects'] as const).every(
      (key) => a[key].length === b[key].length && a[key].every((id) => b[key].includes(id))
    )
  )
}

async function run(action: () => Promise<void>): Promise<void> {
  set(busy, true)
  set(error, '')
  try {
    await action()
  } catch (cause) {
    set(error, cause instanceof Error ? cause.message : String(cause))
  } finally {
    set(busy, false)
  }
}

async function fetchPolicy() {
  // A failed read must not leave the previous rule labeled as saved.
  set(stale, true)
  const saved = readPolicy(await settings.get())
  set(stale, false)
  return saved
}

function load() {
  return run(async () => {
    const catalog = await plugin.request('projects.list')
    const saved = await fetchPolicy()
    set(editor, { saved, draft: saved, catalog })
    set(confirmAll, false)
  })
}

function apply(state: Editor) {
  return run(async () => {
    const current = await fetchPolicy()
    if (!samePolicy(current, state.saved)) {
      set(stale, true)
      return
    }
    await settings.set(policyKey, state.draft)
    set(editor, { ...state, saved: state.draft })
    set(confirmAll, false)
  })
}

function refreshPolicy(state: Editor) {
  return run(async () => {
    const saved = await fetchPolicy()
    if (samePolicy(state.saved, state.draft) || samePolicy(saved, state.draft)) {
      set(editor, { ...state, saved, draft: saved })
      set(confirmAll, false)
    } else {
      set(stale, !samePolicy(saved, state.saved))
    }
  })
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    settings.onDidChange(({ key }) => {
      const state = read(editor)
      if (key !== policyKey || read(busy) || !state) return
      void refreshPolicy(state)
    })
  )
  void load()
}

function edit(state: Editor, draft: Policy): void {
  set(editor, { ...state, draft })
  set(confirmAll, false)
  set(error, '')
}

function projectRows(projects: readonly Project[], ids: readonly string[], savedIds: readonly string[]) {
  // The creation hook carries only projectId, so hosts sharing an ID share one decision.
  const groups = new Map<string, Project[]>()
  for (const project of projects) {
    const group = groups.get(project.id)
    if (group) group.push(project)
    else groups.set(project.id, [project])
  }
  const selected = new Set(ids)
  const pinned = new Set(savedIds)
  const names = projects.map((p) => p.name)
  const rows = [...groups].map(([id, group]) => {
    const name = [...new Set(group.map((p) => p.name))].join(' / ')
    const locations = group.map((p) => {
      const parts = p.path.split(/[\\/]/)
      const duplicate = names.indexOf(p.name) !== names.lastIndexOf(p.name)
      const path = duplicate || parts.length <= 3 ? p.path : '…/' + parts.slice(-2).join('/')
      return p.hostId && p.hostId !== 'local' ? `${p.hostId} · ${path}` : path
    })
    return {
      id,
      name,
      location: locations.join(' · '),
      paths: group.map((p) => p.path),
      checked: selected.has(id),
      missing: false
    }
  })
  for (const id of pinned) {
    if (!groups.has(id)) {
      rows.push({
        id,
        name: 'Unavailable project',
        location: id,
        paths: [],
        checked: selected.has(id),
        missing: true
      })
    }
  }
  // Keep rows under the pointer while editing. Only applied choices move to the top.
  return rows.sort(
    (a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)) || a.name.localeCompare(b.name)
  )
}

export default function Panel() {
  const state = read(editor)
  const disabled = read(busy) || read(stale)
  const problem = read(error)
  if (!state || (read(stale) && problem)) {
    return problem ? (
      <Stack>
        <Callout tone="danger" title="Could not load policy">
          {problem}
        </Callout>
        <Button onPress={() => (state ? refreshPolicy(state) : load())}>Retry</Button>
      </Stack>
    ) : (
      <Spinner label="Loading projects" />
    )
  }

  const { draft, saved, catalog } = state
  const conflict = read(stale) && !read(busy)
  const dirty = conflict || !samePolicy(saved, draft)
  const off = draft.mode === 'off'
  const blocking = draft.mode === 'blacklist'
  const list = blocking ? 'blockedProjects' : 'allowedProjects'
  const ids = draft[list]
  const rows = projectRows(catalog.projects, ids, saved[list])
  const query = read(search).trim().toLowerCase()
  const visible = rows.filter((row) =>
    [row.name, row.location, ...row.paths].some((value) => value.toLowerCase().includes(query))
  )
  const selected = rows.filter((row) => row.checked && !row.missing)
  const blockAll = draft.mode === 'whitelist' && ids.length === 0
  const only = selected[0]
  const target =
    ids.length === 1 && only
      ? rows.some((row) => row.id !== only.id && row.name === only.name)
        ? `${only.name} (${only.location})`
        : only.name
      : 'the selected projects'
  const summary =
    off || (blocking && ids.length === 0)
      ? 'Orca can create worktrees in all projects.'
      : blockAll
        ? 'New worktrees are blocked in every project.'
        : blocking
          ? `Orca will block new worktrees only in ${target}.`
          : `Orca can create worktrees only in ${target}.`

  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>Worktree creation</Heading>
        <Badge tone={dirty ? 'warning' : 'success'}>{dirty ? 'Unsaved' : 'Saved'}</Badge>
      </Row>
      <Text muted size="sm">
        Only new Git worktrees in Orca. Existing worktrees and folders stay unchanged.
      </Text>
      <List label="Worktree creation">
        {modes.map(({ value, label }) => (
          <ListItem
            key={value}
            title={label}
            icon={draft.mode === value ? 'check' : 'branch'}
            current={draft.mode === value}
            disabled={disabled}
            onPress={() => {
              if (draft.mode === value) return
              edit(state, { ...draft, mode: value })
              set(search, '')
            }}
          />
        ))}
      </List>
      <Callout tone={blockAll ? 'warning' : 'neutral'} title={dirty ? 'After applying' : 'Current rule'}>
        {summary}
      </Callout>
      {blockAll && dirty && (
        <Checkbox
          label="Block new worktrees in all projects"
          checked={read(confirmAll)}
          disabled={disabled}
          onChange={(checked) => set(confirmAll, checked)}
        />
      )}
      {conflict && (
        <Callout tone="warning">
          The rule changed in another panel. Discard your draft to reload it.
        </Callout>
      )}
      {problem && (
        <Callout tone="danger" title="Could not update policy">
          {problem}
        </Callout>
      )}
      <Row gap="xs" wrap>
        <Button
          size="sm"
          disabled={!dirty || disabled || (blockAll && !read(confirmAll))}
          onPress={() => apply(state)}
        >
          Apply changes
        </Button>
        <Button size="sm" variant="ghost" disabled={!dirty || read(busy)} onPress={load}>
          Discard
        </Button>
        <IconButton
          icon="refresh"
          size="sm"
          label="Reload projects and policy"
          variant="ghost"
          disabled={disabled || dirty}
          onPress={load}
        />
      </Row>
      {!off && (
        <Stack gap="sm">
          <Separator />
          <Row justify="between">
            <Heading level={2}>{blocking ? 'Blocked projects' : 'Allowed projects'}</Heading>
            <Badge>{ids.length}</Badge>
          </Row>
          {catalog.truncated && (
            <Callout tone="warning">Orca returned a partial list. Unlisted selections are kept.</Callout>
          )}
          {selected.length < ids.length && (
            <Text tone="warning" size="sm">
              Unavailable projects stay selected until you remove them.
            </Text>
          )}
          <Input
            type="search"
            label="Find projects"
            labelHidden
            placeholder="Search by project name or path"
            value={read(search)}
            onChange={(value) => set(search, value)}
          />
          {visible.length === 0 && (
            <EmptyState
              title={query ? 'No matching projects' : 'No Git projects'}
              description="Use the Git project name or path. Workspace names can be different."
            />
          )}
          {/* Orca's List has no row gap, so adjacent selected backgrounds would merge. */}
          <Box maxHeight={440} scroll="y" gap="xs">
            {visible.map((row) => (
              <List key={`project-${row.id}`}>
                <ListItem
                  key={row.id}
                  title={row.name}
                  icon={row.checked ? 'check' : 'add'}
                  current={row.checked}
                  disabled={disabled}
                  onPress={() =>
                    edit(state, {
                      ...draft,
                      [list]: row.checked ? ids.filter((id) => id !== row.id) : [...ids, row.id]
                    })
                  }
                >
                  <Text muted size="xs">
                    {row.location}
                  </Text>
                </ListItem>
              </List>
            ))}
          </Box>
        </Stack>
      )}
    </Stack>
  )
}
