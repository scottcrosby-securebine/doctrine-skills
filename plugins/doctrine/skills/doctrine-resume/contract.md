# Contract: doctrine-resume

## Given

- The memory file: found with `ls` at the repo root; missing: say so and stop (SKILL.md step 1).
- The kickoff's first line: `handoff: <path> | state: <open|none>`; missing: quote the kickoff and say the line is missing (SKILL.md step 1b).
- The handoff: the file the kickoff names; missing on disk: drift, reported in step 4 (SKILL.md step 1b).
- The record: the file the handoff's `record:` line names; missing: the kickoff's `state:` decides (SKILL.md step 1b).
- Restore-hook facts: "a hint and never outrank the record" (SKILL.md step 1b).
- The repo and GitHub: git state, PRs, build runs and issue cells; missing `gh`: continue git-only (SKILL.md steps 2 and 3).
- Auto-cycle state: as doctrine step 5 defines it (SKILL.md steps 5 and 6).

## Produces

- The Session Restored report; read next by: the user, and `doctrine-primer` (SKILL.md step 4).
- Loaded skills: the phase's wrapper and the doctrine, "When the record reads Open or Blocked" (SKILL.md step 1b).
- A pause line in the record, for an ambiguous first action; read next by: the user (SKILL.md step 1b, "First action").
- A drift line in the record under auto-cycle; read next by: the cycle's backup (SKILL.md step 5).
- A resynced memory file through `doctrine-backup`; read next by: the next session (SKILL.md step 5).
- Phase work under auto-cycle, in the same turn (SKILL.md step 6).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine:<wrapper>` | The open phase's wrapper loaded (SKILL.md step 1b). | Say so in the Handoff line and continue (SKILL.md step 1b). |
| `doctrine:doctrine` | The doctrine posture loaded (SKILL.md step 1b). | Say so in the Handoff line and continue (SKILL.md step 1b). |
| `git` | Branch, the tracked-only dirty count through `grep -v '^??'`, recent commits and the backup-commit checks (SKILL.md steps 1b and 2). | SKILL.md states none: report the git checks as unrun, never Drift as none. |
| `gh` | Open PRs, build runs and each bare `#N` cell's title and state (SKILL.md steps 2 and 3). | Say so once and continue git-only (SKILL.md step 2). |
| `doctrine-backup` | The memory file updated in place (SKILL.md step 5), committed as its step 6 allows, which can commit nothing (doctrine-backup SKILL.md:224-231). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |

## Cases

- `evals/fires-on-request/`: a request to resume the session reads `SESSION_MEMORY.md` and the handoff its kickoff names, and returns the Session Restored report with drift named and no codebase tour.
