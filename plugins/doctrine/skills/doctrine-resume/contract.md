# Contract: doctrine-resume

<!-- A sidecar for the people who change this skill and the skills that call it. It is never loaded into
an agent's prompt: what an agent must do belongs in SKILL.md. -->

## Given

- The memory file: `SESSION_MEMORY.md` at the repo root, or the one other name `ls` shows, the unqualified one where several exist. When none exists, the skill says so and stops, pointing at `doctrine-primer`.
- The kickoff's first line: `handoff: <path> | state: <open|none>` in the memory file's Next Session Kickoff. A kickoff with no such line is quoted and the missing line named.
- The handoff: the file the kickoff's first line names, read in full by that path. A named handoff missing on disk is reported as drift.
- The record: the file the handoff's `record:` header line names, resolved as written, then from the repo root, then from its parent. Its last `State:` line and last `wrapper:` line decide what loads. When none resolves, the kickoff's `state:` decides instead and the Handoff line says why.
- Restore-hook facts: anything a restore hook put in the session's context. They are a hint and never outrank the record.
- The repo and GitHub: git state, open PRs, the build workflow's runs and the Active Work table's issue numbers. When `gh` errors, the drift check continues git-only.
- Auto-cycle state: on or off as doctrine step 5 defines it. When on, the drift question is not asked and the turn carries on with the phase.

## Produces

- The Session Restored report: step 4's skeleton with Resume and Kickoff verbatim, the Handoff line, Drift and the hydrated Active Work table. The user reads it, and `doctrine-primer` puts it at the top of its reply.
- Loaded skills: the phase's wrapper and then `doctrine:doctrine` when the record reads Open or Blocked. The session then works under them.
- A pause line in the record: `- auto-cycle paused: first action ambiguous: ...` appended when the handoff's first action may already have run. The auto-cycle hooks and the user read it.
- A drift line in the record: with auto-cycle on, one prose line naming the drift in the orchestrator-only part. The backup the cycle's handoff runs reads it.
- A resynced memory file: through `doctrine-backup` when the user says yes to a resync, or without asking in the interrupted-backup case. The next session reads it.
- Phase work under auto-cycle: the first action taken when due, or the phase continued from where the record and handoff place it, in the same turn.

## Calls

<!-- Each skill or command this skill calls by name, what it expects back, and the fallback when it is
not installed. A call with no fallback is a defect. -->

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine:<wrapper>` | The open phase's wrapper loaded, the one the record's last `wrapper:` line names, so the session resumes under its task shape and it in turn loads the doctrine. | Step 1b: say in the Handoff line that the skill is not installed and continue. The handoff's Suggested skills section names what to load instead. |
| `doctrine:doctrine` | The doctrine posture loaded before any other call when the record reads Open or Blocked, or the kickoff reads `state: open` with no record read. | Step 1b: say in the Handoff line that the doctrine is not installed and continue, using what the handoff's Suggested skills section names. |
| `git` | Branch and ahead/behind, the tracked-only dirty list, recent commits, and for the backup checks the memory file's diff against HEAD, its tracked status, ancestry of the recorded SHA and the files in HEAD. | SKILL.md states none. Without git no drift check and no interrupted-backup check can run: report Drift as unrun with that reason instead of none, and still quote the memory file and handoff. |
| `gh` | Open PRs, the workflow list and the build workflow's last runs with `headSha` and `conclusion`, and each bare `#N` cell's issue title and state. | Step 2: if `gh` errors, say so once and continue git-only. Active Work cells then go unhydrated and are named as skipped. |
| `doctrine-backup` | The memory file rewritten in place, carrying forward Gotchas and unresolved 🔴 rows, and committed locally: steps 3 to 6 in the interrupted case, the whole skill on a resync. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it, leaving the drift named in the report. |

## Cases

<!-- Scenario cases live in evals/ beside this file, one folder per case: a prompt.md and its graders
under graders/, the layout `claude plugin eval init --bare` writes for a skill folder. -->

- `evals/fires-on-request/`: a request to resume the session reads `SESSION_MEMORY.md` and the handoff its kickoff names, and returns the Session Restored report with drift named and no codebase tour.
