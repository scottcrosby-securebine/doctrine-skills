# Contract: doctrine-backup

<!-- A sidecar for the people who change this skill and the skills that call it. It is never loaded into
an agent's prompt: what an agent must do belongs in SKILL.md. -->

## Given

- The existing memory file: `SESSION_MEMORY.md` at the repo root, or one other memory file that step 0 renames to it. Several candidates make the skill ask which is current, or pause under auto-cycle. With none, the file is written fresh and the red team is told there was no previous file.
- Handoffs: markdown files with a line reading `supersedes: none` or `supersedes: <path>.md` among their first five lines, or the file a kickoff names, wherever they sit. Run records, plans and notes are not handoffs and stay put. Step 0 moves them under `docs/handoffs/`. With none, the kickoff reads `handoff: none` unless this run writes one.
- The record the current handoff names: its last state line and last `wrapper:` line. The kickoff's `state:` is read from it. When the handoff names none the state is `none`, and when the record is not on this host the previous state word is kept and the gap said.
- Repo and GitHub state: `doctrine-resume` step 2's batch plus the open-issue count and repo visibility. When `gh` errors, the count is recorded as unavailable and the repo is treated as public.
- The session's own work: its commits, changed files, and the decisions and work changes it recorded at the time. The red team checks the files against them.
- The project's documented law: `CLAUDE.md`, `AGENTS.md` and the review checklist, each whole. Where the repo has none, the brief says so.
- The plan: the epic record the handoff's plan section names in a doctrine-tracked repo, else the open issues the work touches. When `gh` errors, the issue numbers the files name.
- Role and auto-cycle: `DCTR_ROLE` set to `orchestrator` raises the word limit to 700 and copies the waiting questions from `waiting-questions.md`. Auto-cycle on, as doctrine step 5 defines it, turns every question into a pause line.

## Produces

- `SESSION_MEMORY.md`: the updated memory file at the repo root, with its machine-shaped kickoff line `handoff: ... | state: ...`. `doctrine-resume`, `doctrine-primer` and the restore hook read it next.
- A conformed repo: memory file and handoffs moved under the standard names, path references rewritten, and `docs/handoffs/` added to `.gitignore` in a public or installer-copied repo. The next backup and loaders rely on the layout.
- A handoff, when needed: written through `doctrine-handoff` steps 1 to 3 when true Gotchas overflow the memory file's three and this run wrote none. The next session reads it.
- A pause line: `- auto-cycle paused: question: ...` appended to the record's orchestrator-only part in place of asking the user. The auto-cycle hooks and the user read it.
- The red-team report: what the seat found, what was fixed and each rejected finding with its reason, naming a same-family reviewer where one stood in. The user reads it.
- A local commit: `docs(session): ...` by pathspec, naming only what this run wrote, edited or moved, never pushed. Ignored paths and files it did not touch are dropped, and when nothing remains it names them and stops with no commit. The user pushes when ready.

## Calls

<!-- Each skill or command this skill calls by name, what it expects back, and the fallback when it is
not installed. A call with no fallback is a defect. -->

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine-resume` | Its step 2 batch and rules: branch and ahead/behind, the tracked-only dirty count, recent commits, open PRs and the build's last runs. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `doctrine-handoff` | Steps 1 to 3 writing a handoff under `docs/handoffs/` to hold the Gotchas the memory file cannot, and its step 2 and step 3 standards read from `../doctrine-handoff/SKILL.md` for the red team's brief. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it, since a true Gotcha is never dropped. |
| `doctrine` | The header-line parse rule, the sentence in step 5 opening "A doctrine handoff's header lines", read from `../doctrine/SKILL.md` and pasted into the red team's brief, and step 5's definition of when auto-cycle is on. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `gh` | Repo visibility from `gh repo view`, the open-issue count from `gh issue list`, and issue text from `gh issue view` for the plan. | Step 0: when `gh` errors, treat the repo as public. Step 1: record the error rather than a count. Step 5: say so and hand the seat the issue numbers the files name. |
| `codex:codex-rescue` | On Claude Code, the red team's read-only findings on the memory file and any handoff, each quoting its line and citing evidence. | Step 5: a fresh-context subagent of this family, named in the report as the reviewer. |
| `claude -p` | On Codex, the same red-team return in its out-file, through the hub's Codex reference. | As the `codex:codex-rescue` row: a same-family fresh-context seat, named in the report. |
| `git` | The repo root, file moves with `git mv`, ignore checks, the diff and log since the last backup, the tracked-only dirty count, and a local pathspec commit. | Step 6: outside a git repo, stop with "NOT A GIT REPO". An untracked file is moved with plain `mv` and needs `git add` of its new path only. |

## Cases

<!-- Scenario cases live in evals/ beside this file, one folder per case: a prompt.md and its graders
under graders/, the layout `claude plugin eval init --bare` writes for a skill folder. -->

- `evals/fires-on-request/`: a request to back up the session updates `SESSION_MEMORY.md` with a machine-shaped kickoff line, red-teams it with a fresh-context seat and commits it locally without pushing, its paths being neither ignored nor someone else's.
