# Worktree Policy for Orca

Choose which projects can create Git worktrees in Orca. The default blacklist
is empty, so installing the plugin leaves all projects free to create worktrees.

## Install

Requires Orca 1.4.248 or later. Run the following command and review the access
request. To approve, run the exact command Orca prints with its fingerprint.

```sh
orca plugin install kokoichi206/orca-worktree-policy --json
```

The plugin runs as a trusted Node.js worker under your user account. It requests
only `settings:own` to read its configuration and registers the
`workspace.create.before` hook.

## Configure

1. Run `orca repo list --json`. Find the project by its path and copy the full
   `id` from `result.repos[]`.
2. Open **Settings → Plugins → Worktree Policy** in Orca.
3. To block worktrees in just that project, keep **Blacklist** selected and
   paste its ID into **Blocked projects**.

| Mode | Active list | If the list is empty |
| --- | --- | --- |
| Blacklist (default) | Only IDs in **Blocked projects** are blocked. | Allow all |
| Whitelist | Only IDs in **Allowed projects** are allowed. | Block all |
| Off | Both lists are ignored. | Allow all |

Use commas or new lines between IDs. Surrounding whitespace is ignored.
Matching is exact and case-sensitive. Names, paths and ID prefixes won't match.
Orca keeps both lists when you switch modes. Fill **Allowed projects** before
switching to **Whitelist** if you want to keep creating worktrees in those projects.
Saved changes apply on the next creation request.

## Scope and failures

The policy applies to new Git worktrees created through Orca. Folder workspaces,
existing worktrees and direct `git worktree add` commands are unaffected.

This is a workflow aid. If the worker fails to start, throws an error (including
a failed settings read), or exceeds Orca's two-second timeout, Orca continues
without this plugin's decision (`onError: "pass"`). Other plugins can still
refuse the request.

## Develop

Orca loads TypeScript directly. There is no build step or runtime dependency to
install. Generate the editor types before running the TypeScript compiler.

```sh
orca plugin types . --json
npx --yes --package=typescript@5.9.3 tsc -p .
orca plugin test . --json
orca plugin check . --json
orca plugin validate . --json
orca plugin inspect . --json
```

To exercise the worker in Orca, run `orca plugin dev load . --json` and review
the approval request. The following command checks a decision without creating
a worktree. With default settings, expect `continue`. Add `sample-id` to
**Blocked projects** and run it again to see `deny`.

```sh
orca plugin dev hook . workspace.create.before --data '{"kind":"worktree","projectId":"sample-id","name":"feature"}' --json
```

Remove the sample ID and run `orca plugin dev unload . --json` when finished.

## License

[MIT](LICENSE)
