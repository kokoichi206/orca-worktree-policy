# Developing Worktree Policy for Orca

Orca loads TypeScript directly. There is no build step or runtime dependency
to install. On Linux, use `orca-ide` in place of `orca`. Generate editor types
before running the TypeScript compiler.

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
