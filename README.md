# Worktree Policy for Orca

Block new Git worktrees in selected projects, or allow them only in projects
you choose. By default, the plugin allows worktree creation everywhere.

If a rule blocks a request, Orca stops creating the workspace. To keep working
on your current branch, open a new chat or terminal tab in the existing
workspace. The plugin never redirects a blocked request to another checkout.

![Demo showing how to block worktrees in website, allow them only in backend, then turn the rule off](assets/worktree-policy.gif)

The demo pairs the Orca sidebar on the right with a table showing how the
saved rule affects four example projects. The table is part of the demo.
[Compare the two modes in a still image](assets/comparison.webp).

## Install

Requires Orca 1.4.259 or later. On Linux, use `orca-ide` in place of `orca`.

```sh
orca plugin install kokoichi206/orca-worktree-policy --json
```

Orca returns `approval_required` before installing the plugin. Review the
publisher, repository and permissions. If you trust the plugin, run the
command in `error.data.command` with the fingerprint Orca supplied.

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
   main workspace is named `website-main` and its Git project is `website`,
   search for `website`. Use the path to identify the right copy.
4. Click the project row to select it. Click again to clear it.
5. Review **After applying**, then click **Apply changes**. The badge
   changes from **Unsaved** to **Saved**.

## Modes

| Worktree creation | Result |
| --- | --- |
| Block in selected projects | Orca blocks new worktrees only in selected projects. An empty list allows all. |
| Allow only in selected projects | Orca blocks new worktrees everywhere except selected projects. Confirm explicitly to apply an empty list. |
| Allow in all projects (off) | The plugin allows all projects and keeps both lists. |

The block and allow modes keep separate lists. **Apply changes** saves the mode and
both lists together. Searching never clears a selection. **Discard** reloads
the saved rule. Use the refresh button to pick up newly registered projects.
Settings from version 0.1 are read automatically on the same installation.

## When a request is blocked

**Dismiss** closes the failed request. To create the worktree, change the
rule in **Worktree Policy**, click **Apply changes**, then click **Retry**
or start a new request if you already dismissed it.

## Scope and limitations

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

## License

[MIT](LICENSE)
