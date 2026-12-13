# Contract: doctrine-primer

## Given

- The repo: the working directory, its shape found with `ls` (SKILL.md step 2).
- The project instruction files: the one the host loaded and the other where present (SKILL.md lines 12-14).
- The memory file and its kickoff, read through `doctrine-resume`; missing: SKILL.md lines 23-27.
- `README.md` and any `docs/` index: read where they exist (SKILL.md step 2).

## Produces

- The reply's head: `doctrine-resume`'s report, kickoff quoted or its absence flagged; read next by: the user (SKILL.md step 1, "Done when").
- The project explanation: the step 3 bullets; read next by: the user and the agent (SKILL.md step 3).
- A build-workflow note: the workflow the drift check picked, or ambiguous (SKILL.md lines 42-44).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine-resume` | Its steps 1 to 4 run, giving its report, and step 5 where it applies (SKILL.md step 1). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `gh` | The open-issue count, and titles for the issues the kickoff names (SKILL.md lines 35-37). | SKILL.md states none: report the issue count as unknown. |
| `tree` | A directory tree, only after `command -v tree` finds it (SKILL.md line 34). | Skip the tree and rely on the `ls` listings (SKILL.md lines 33-34). |

## Cases

- `evals/fires-on-request/`: a request to prime on a repo whose saved state it cannot restore says so first, then explains only what looking at the folder really shows.
