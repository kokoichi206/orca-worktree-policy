# Worktree Policy for Orca

Choose where Orca can create new Git worktrees. Search for a Git project and
select its row in the sidebar. No project IDs are needed. Initially, all
projects allow new worktrees.

## Install

Requires Orca 1.4.259 or later for the project picker. Run the following
command and review the access request. To approve, run the exact command
Orca prints with its fingerprint.

```sh
orca plugin install kokoichi206/orca-worktree-policy --json
```

The plugin runs as a trusted Node.js worker under your user account. It uses
`workspace:read` to list projects and `settings:own` to read and save the rule.
Orca grants broader read access to workspace and terminal metadata with
`workspace:read`. The worker only requests the project list.

## Block new worktrees in one project

1. Open **Worktree Policy** in the right sidebar. You can also run
   `orca plugin open kokoichi206.worktree-policy --panel policy --json`
   for a GitHub install.
2. Choose **Block in selected projects**.
3. Search **Blocked projects** by project name or path. For example, if your
   main workspace is named `tasks-main` and its Git project is `tasks`, search
   for `tasks`. Use the path to identify the right copy.
4. Click anywhere on the project row to select it. A check mark and a
   highlighted row indicate selection. Click again to remove it. Review
   **After applying**, then click
   **Apply changes**. The badge changes from **Unsaved** to **Saved**.

| Worktree creation | Result |
| --- | --- |
| Block in selected projects | Orca blocks new worktrees only in selected projects. An empty list allows all. |
| Allow only in selected projects | Orca blocks new worktrees everywhere except selected projects. Confirm explicitly to apply an empty list. |
| Allow in all projects (off) | The plugin allows all projects and keeps both lists. |

Switching modes shows a separate list. **Apply changes** saves the mode and
both lists together. Searching never clears a selection. **Discard** reloads
the saved rule. Use the refresh button to pick up newly registered projects.
Settings from version 0.1 are read automatically on the same installation.

## Scope and failures

The rule applies to the entire Git project, independent of the starting branch
or workspace. Existing worktrees, folder workspaces and direct
`git worktree add` commands are unaffected.

Orca identifies a project by ID in `workspace.create.before`. If multiple hosts
share the same ID, one row controls them together. A selected project
missing from the list remains selected until you remove it. If Orca returns
a partial list, the panel shows a warning. The rule still applies to projects
outside that list.

If the worker fails to start, throws an error (including a failed settings
read), or exceeds Orca's two-second timeout, Orca continues without this
plugin's decision (`onError: "pass"`). Other plugins can still refuse a request.

## Develop

Orca loads TypeScript directly. There is no build step or runtime dependency
to install. Generate editor types before running the TypeScript compiler.

```sh
orca plugin types . --json
npx --yes --package=typescript@5.9.3 tsc -p .
orca plugin test . --json
orca plugin check . --json
orca plugin validate . --json
orca plugin inspect . --json
```

From the repository root, run `orca plugin dev load . --json` and review
the approval request. A development folder uses the publisher `local`.
Open the panel with this command.

```sh
orca plugin open local.worktree-policy --panel policy --json
```

To test the decision without creating a worktree, get the project's full
`id` from `result.repos[]` in `orca repo list --json`. Substitute it for
`PROJECT_ID` below. Expect `continue` with default settings and `deny` after
blocking the project and applying the change.

```sh
orca plugin dev hook . workspace.create.before --data '{"kind":"worktree","projectId":"PROJECT_ID","name":"feature"}' --json
```

Run `orca plugin dev unload . --json` to remove the development folder.

## License

[MIT](LICENSE)
