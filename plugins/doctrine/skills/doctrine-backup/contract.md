# Contract: doctrine-backup

## Given

- The existing memory file: `SESSION_MEMORY.md` at the repo root, found with `ls`; missing: step 0's rename and ask rules apply (SKILL.md step 0, "Memory file").
- Handoffs: markdown files as step 0 defines them; missing: the kickoff reads `handoff: none` (SKILL.md step 0, "Handoffs", and step 3).
- The record the current handoff names: its last state and `wrapper:` lines; missing: the `state:` rule applies (SKILL.md step 3, `state:`).
- Repo and GitHub state: `doctrine-resume` step 2's batch and the open-issue count; missing: record the `gh` error (SKILL.md step 1).
- The session's own work and the project's documented law: pasted into the red team's brief; missing: the brief says so (SKILL.md step 5).
- The plan: the epic record or the open issues the work touches; missing: the brief says so (SKILL.md step 5).
- Role and auto-cycle: `DCTR_ROLE` and the record's auto-cycle line; auto-cycle off or no record: ask (SKILL.md lines 16-25).

## Produces

- `SESSION_MEMORY.md`: the memory file with its machine-shaped kickoff line; read next by: `doctrine-resume` and `doctrine-primer` (SKILL.md step 3).
- A conformed repo: memory file and handoffs at the standard paths, moved with `git mv`, or plain `mv` when untracked; read next by: the next backup and the loaders (SKILL.md step 0).
- A handoff, when Gotchas overflow and this run wrote none; read next by: the next session (SKILL.md step 2).
- A pause line in the record, in place of a question under auto-cycle; read next by: the user (SKILL.md lines 21-25).
- The red-team report: findings, fixes and rejections; read next by: the user (SKILL.md step 5).
- A local commit by pathspec, never pushed, checked first with `wc`, `grep` and `head -1`; its paths are as SKILL.md:224-231 names them (SKILL.md step 6).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine-resume` | Its step 2 batch and its rules (SKILL.md step 1). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `doctrine-handoff` | Steps 1 to 3 write a handoff, and its standards go to the red team (SKILL.md steps 2 and 5). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `doctrine` | Step 5's header-line parse rule and auto-cycle definition (SKILL.md lines 21-25 and step 5). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `handoff` | Its `handoff/SKILL.md`, handed whole to the red team where found (SKILL.md step 5). | Hand the seat the rest without it (SKILL.md step 5, "where it finds one"). |
| `gh` | Repo visibility, the open-issue count and issue text (SKILL.md steps 0, 1 and 5). | Treat the repo as public, record the error, or hand the seat the issue numbers (SKILL.md steps 0, 1 and 5). |
| `codex:codex-rescue` | On Claude Code, its job record and result (hub references/claude-code.md:29-37). | Same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `dctr gate` running `claude -p` | On Codex, the out-file and `exit=N` result. The launcher writes both (hub references/codex.md:39-42). It runs under `env -u`, with `claude -p` in `sh -c` (codex.md:39, 46). | No `dctr`: hub references/claude-code.md:24. No Claude: same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `git` | The repo root, moves, ignore checks, the log since the last backup and a pathspec commit (SKILL.md steps 0, 5 and 6). | Outside a git repo, stop with "NOT A GIT REPO" (SKILL.md step 6). |

## Cases

- `evals/fires-on-request/`: a request to back up the session updates `SESSION_MEMORY.md` with a machine-shaped kickoff line, red-teams it with a fresh-context seat and commits it locally without pushing, its paths being neither ignored nor someone else's.
