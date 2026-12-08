# Project guidelines

The maintainers load a shared way of working for all Bingle repositories (issues, security bugs, worktrees and the pull request flow) from their own Claude settings. This file holds what is specific to this repository, including the code and test conventions every contributor follows (see also `CONTRIBUTING.md`). It wins where the two differ.

## Code and test conventions

- Put jest tests in `__tests__/`, one `<name>.test.ts` or `.test.tsx` per module. The folder is flat: it doesn't mirror `src/`.
- Keep state in a component, hook, context or class, not module-level mutable state, except in very special cases: ask first.
- Check that a value that may be `undefined` or `null` is present before using it.
- Don't link to or name private repositories or personal accounts in issues, PRs, code or docs.
- Don't prefix an in-use parameter name with `_`: that prefix marks a parameter as intentionally unused.
- Don't use Title Case in comments.
- Expand acronyms on first use in documents.
- Any shell command you write, in docs, PRs or issues, must be a single line with no backslash continuations, so it can be copied, pasted and run as-is.

## Worktrees

- The root checkout sits detached at `origin/staging`, because `staging`, the only long-lived branch, is checked out in the prime working checkout, `.claude/worktrees/staging`.
- App Store builds are made from a separate overlay repository that pins a commit of this one. Build the generic flavour from `.claude/worktrees/staging`.

## Before creating a PR

1. Run jest and verify all unit tests pass with no warnings.
2. Ensure `scripts/run_quality_checks.sh --strict` passes.
3. If the PR leaves a check that needs a released build, add it to `POST_RELEASE_CHECKS.md`.

Skip the first two for a doc-only PR, one that changes only Markdown (`*.md`) files: jest doesn't read them, and the quality checks don't cover them.
