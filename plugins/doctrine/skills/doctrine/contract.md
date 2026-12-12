# Contract: doctrine

<!-- A sidecar for the people who change this skill and the skills that call it. It is never loaded into
an agent's prompt: what an agent must do belongs in SKILL.md. -->

## Given

- The request: the user's own words for what the work is for and how it is judged, from the invoking wrapper or the user. When nothing needs asking, the request's own words are the anchor. A direction question left unanswered blocks the phase.
- The wrapper: a `doctrine-*` skill that sends the session here first, supplying the task shape, the core discipline, the designated review, the red team's axes and where the record lives. When there is none, the record goes beside the work in the target repo, the record says `wrapper: none`, and a fresh-context review of the deliverable against the anchor fills the designated review slot.
- The host reference: `references/claude-code.md` or `references/codex.md` beside SKILL.md, read in full before the first seat. It says how the host loads a skill, dispatches a seat, waits on a file, notifies the user and runs `dctr`, and which seat is the cross-model red team. Each ships in this skill's folder, so a missing one means a broken install.
- The project's documented gates: AGENTS.md, CLAUDE.md, README, the review checklist and the task runner of the target repo, read at the fixed point. A repo that documents none still runs its existing tests and the docs-only check where the diff is prose.
- `docs/PROJECT.md` and the epic's Done means items: where the target repo carries the project file, the phase follows `doctrine-project`'s lifecycle and its anchor carries the items it serves. Without the file there is no epic and no lifecycle procedure.
- The user's bounds and rulings: the round count and time budget, gate choices under step 2, and rulings on questions and alarms. Unstated bounds take step 5's defaults (4 rounds, two hours), and an unanswered gate proposal runs the standard gate.
- An existing record on resume: the record a handoff or the session's anchor names. It is authoritative for phase state, counters, open waves and findings. With none, the phase opens a new one.

## Produces

- The record: a file on disk where the wrapper says, else beside the work and excluded from version control and every reviewer's diff. It holds the anchor and `wrapper:` line in its first part and the run-state lines (`wave:`, `round:`, `finding:`, `ruling:`, `alarm:`, `question:`, `relay:`, `State:`, `auto-cycle:`) in its orchestrator-only part. A resuming session, `doctrine-handoff`, `doctrine-backup`, the restore hook and the runtime's `dctr-record.mjs` read it next.
- Gate files: per gate, `<out-file>.cmd`, the transcript `<out-file>` and the verdict `<out-file>.result` opening `exit=N`, at a durable path the record names. The orchestrator waits on the result file, and a resumed session reads it instead of re-running the check.
- Seat briefs: each dispatched seat's assembled prompt, with the anchor, the artifact, the blocking definition, the axes and the closed questions. The dispatched builders, finders, reviewers and red teams read them.
- Sidebar counters: `dctr token` calls inside herdr, published with each round line. The user reads them in the herdr sidebar. They are display only, never the record.
- Handoff header lines: the `phase:`, `record:` and `wrapper:` lines and `invoke doctrine:doctrine first`, which step 5 defines for `doctrine-handoff` to write. The restore hook and loading sessions parse them.
- The auto-cycle pause notification: text exactly `<phase>: doctrine auto-cycle paused, <reason>`, sent the way the host reference gives. The user reads it.
- The report and delivery line: at step 7, the certification line first, then open blockers, the deferred list and where each request item landed. The user reads it, and the work lands by the repo's delivery norm.

## Calls

<!-- Each skill or command this skill calls by name, what it expects back, and the fallback when it is
not installed. A call with no fallback is a defect. -->

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `superpowers:dispatching-parallel-agents` | A wave of parallel seats, each run on its own assembled prompt, whose returns come back to the orchestrator. | The Fallbacks superpowers row: parallel seat dispatches through the host's dispatch action, each prompt assembled per step 2 rather than summarized into a task line. |
| `superpowers:using-git-worktrees` | A separate worktree for each mutating seat, so no seat moves the orchestrator's branch or shares its build directory. | Step 2 names `git worktree add` as the alternative, with dependencies hardlinked by `cp -al` and copied tool caches deleted. |
| `git worktree add` | A worktree of its own for a mutating seat, with its own output directory and port, its dependencies then hardlinked by `cp -al`. | SKILL.md states none: without git there are no worktrees, so run mutating seats one at a time in one tree. |
| `superpowers:verification-before-completion` | A wave's done claim backed by pasted check output that the orchestrator can re-run on the integrated tree. | The Fallbacks superpowers row: the seat pastes its checks and the orchestrator re-runs the gate's checks itself (step 3). |
| `dctr gate` | The check run to completion with its transcript at `<out-file>` and its verdict at `<out-file>.result` opening `exit=N`, plus a watchable pane inside herdr. Needs runtime 3.0.0. | The host reference's "The dctr command" section: remove any old `<out-file>.result`, write the argv as a JSON array to `<out-file>.cmd`, run the check with stdout and stderr to `<out-file>` under `bash -o pipefail -c`, then write `exit=N` to a temporary file and rename it to `<out-file>.result`. |
| `dctr token` | The round, exit count and round-alarm count shown in the herdr sidebar. On Claude Code, the round line passing `dctr-roundguard.mjs`. Needs runtime 3.0.0. | With the runtime absent or older, do not run it: say in the turn that the runtime is absent and that `dctr token` was skipped, and write the same in the record. A failure of the call itself is noted in one line and ignored. |
| `PushNotification` | On Claude Code, the auto-cycle pause text delivered to the user as a notification. | Claude Code reference: say in the turn that the herdr alert alone is relied on, or in herdr-core that nothing alerts the user beyond the turn. |
| `dctr notify` | On Codex, the pause text shown as a herdr notification. Needs runtime 3.0.0. | Codex reference: where it stands down or herdr refuses, say in the turn that no notification was sent. Runtime absent: skip and name it. |
| `herdr --skill` | herdr's own text on driving the herdr TUI, followed whenever the session starts, reads, messages or waits on an agent or pane through herdr itself. | Claude Code reference: where `herdr` is missing, tell the user, start nothing through herdr, and dispatch and wait on seats as the Actions table says. |
| `hc --skill` | In herdr-core, the text for starting, reading, messaging and waiting on agents and programs the user will watch. | Claude Code reference: where `hc` is missing, tell the user and never fall back to `herdr`. |
| `herdr-app --skill` | In herdr-core, the text for what the person sees in the Herdr.app window. | Claude Code reference: where `herdr-app` is missing, tell the user and never fall back to `herdr`. |
| `codex:codex-rescue` | On Claude Code, the cross-model red team's findings separated into blocking and non-blocking with an attack list, read from its job record (status, result, workspaceRoot, createdAt). | The Fallbacks row for the red-team seat: a fresh-context subagent prompted to refute, with the verify-from-source rule in its brief, recorded as a same-model red team and named in the exit statement. |
| `claude -p` | On Codex, the cross-model red team's return in `<out-file>`, with `<out-file>.result` reading `exit=0` and the output holding findings or an attack list. | The Codex reference's routing: a missing `claude` command is substituted at once, and a sign-in, network or sandbox failure or a missed deadline is retried, then substituted, by a same-model red team the record names as such. |
| `/ponytail-review` | A simplification review of the phase's diff before the pass expected to certify the shipping revision. | The Fallbacks ponytail row: `/simplify`, or a manual YAGNI pass over the own diff. For code not being edited, a manual YAGNI and dead-code read that reports and changes nothing. |
| `/simplify` | Over-engineering and dead code removed from the phase's own diff, as a change that lands before the certifying pass. | A manual YAGNI pass (step 6): delete over-engineering, dead branches and speculative abstractions by hand. Never used for an audit lens over code not being edited. |
| `matts-code-review` | The designated review's Standards and Spec findings, read from the spec path and the diff command it is handed. | The Fallbacks row: `/code-review`, or two parallel subagents (Standards, Spec) handed the fixed point, the spec or anchor, the diff command and commit list, the repo's standards sources and the smell baseline where its file is on disk. |
| `/code-review` | Review findings on the phase's diff, filling the designated review slot in place of `matts-code-review`. | Two parallel subagents, Standards and Spec, handed the inputs the Fallbacks `matts-code-review` row lists. Absent the named skill's file, they run on documented standards alone and the report says so. |
| `tdd` | A red-green-refactor cycle for a phase whose wrapper builds test-first: a failing test before the fix and its passing run after. | The Fallbacks row: inline red-green-refactor. |
| `diagnosing-bugs` | A diagnosis loop for a phase whose wrapper debugs a failure: a reproduction, and a regression test written before the fix. | The Fallbacks row: inline, repro first, with a regression test before the fix. |
| `implement` | Its procedure, which is not model-invocable even when installed, read for a phase that needs it. | The Fallbacks row: read its SKILL.md from the host's skill directory (host reference) if present, otherwise the wrapper states the inline fallback, as `doctrine-code` step 2 does: `tdd` at seams agreed before wave 1. |
| `improve-codebase-architecture` | Its architecture procedure, read from its SKILL.md since the model cannot invoke it, for a phase that needs it. | The Fallbacks row it shares with `implement`: where the host's skill directory holds no SKILL.md for it, the wrapper states the inline fallback, as `doctrine-audit` does: file the refactor as a tracker issue. |
| `doctrine-project` | The lifecycle procedure for a phase in a repo with `docs/PROJECT.md`, including what follows a reopen of a phase that served an epic's items. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `doctrine-handoff` | A new handoff under `docs/handoffs/` whose header lines name this phase's record, so the gauge finds the record when auto-cycle is switched on or the gauge warns. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it, and do not append the `auto-cycle: ready` line, since no handoff carries the phase. |

## Cases

<!-- Scenario cases live in evals/ beside this file, one folder per case: a prompt.md and its graders
under graders/, the layout `claude plugin eval init --bare` writes for a skill folder. -->

- `evals/fires-on-request/`: a request for work done "with the doctrine" loads this skill, which opens a record holding the user's words verbatim as the anchor before it dispatches any seat.
