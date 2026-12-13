# Contract: doctrine

## Given

- The request: the user's own words, from the user or the invoking wrapper; missing: "when nothing needs asking it is the request's own words" (SKILL.md:28).
- The wrapper: a `doctrine-*` skill that sends the session here (SKILL.md:8); missing: the record says `wrapper: none` (SKILL.md:28).
- The host reference: `references/claude-code.md` or `references/codex.md`, read before the first seat (SKILL.md:12); missing: SKILL.md states none, and both ship beside SKILL.md.
- The project's documented gates: the target repo's documented checks, read at the fixed point (SKILL.md step 3, line 38).
- `docs/PROJECT.md`: missing: no `doctrine-project` lifecycle applies (SKILL.md:28).
- The epic's Done means items, for a phase in an epic: carried in the anchor; no epic: none (SKILL.md:28).
- The user's bounds and rulings: round count, time budget and gate choice; missing: step 5's defaults and the standard gate (SKILL.md:28, 32).
- An existing record on resume: authoritative for phase state (SKILL.md:80).

## Produces

- The record: at the wrapper's path, else beside the work (SKILL.md:28), in the line forms of SKILL.md:86; read next by: a resuming session and the restore hook (SKILL.md:28, 82).
- Gate files: `<out-file>.cmd`, `<out-file>` and `<out-file>.result` (SKILL.md:40); read next by: the orchestrator and a resumed session (SKILL.md:40).
- Seat briefs: each seat's assembled prompt (SKILL.md:34, 54-62); read next by: the seat.
- Sidebar counters: from `dctr token`, display only (SKILL.md:80); read next by: the user.
- Handoff header lines: as step 5 defines them (SKILL.md:82); read next by: `doctrine-handoff` and the restore hook.
- The auto-cycle pause notification: its exact text (SKILL.md:88); read next by: the user.
- The report and delivery line: at step 7 (SKILL.md:104); read next by: the user.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `superpowers:dispatching-parallel-agents` | The returns of a wave of parallel seats (SKILL.md:34). | Parallel seat dispatches, each prompt assembled (SKILL.md Fallbacks: superpowers). |
| `superpowers:using-git-worktrees` | A worktree for each mutating seat (SKILL.md:36). | Use `git worktree add` (SKILL.md:36). |
| `git worktree add` | A worktree of its own, dependencies hardlinked with `cp -al` (SKILL.md:36). | SKILL.md states none: report the prerequisite unmet and dispatch no mutating seat (SKILL.md:36). |
| `superpowers:verification-before-completion` | A done claim with pasted check output, and on a rule change a `grep` of the tests for the old rule (SKILL.md:46). | Re-run the gate's checks yourself (SKILL.md Fallbacks: superpowers). |
| `dctr gate` | The transcript `<out-file>` and `<out-file>.result` opening `exit=N` (SKILL.md:40). | Write the gate files by hand (references/claude-code.md:24). |
| `dctr token` | The round counters in the herdr sidebar (SKILL.md:80). | Skip it and name it in the turn and record (references/claude-code.md:25). |
| `PushNotification` | On Claude Code, the pause text shown to the user (references/claude-code.md:58). | Say in the turn what alerts the user instead (references/claude-code.md:58). |
| `dctr notify` | On Codex, the pause text as a herdr notification (references/codex.md:23). | Say in the turn that no notification was sent (references/codex.md:23). |
| `codex:codex-rescue` | On Claude Code, its job record and result (references/claude-code.md:29-37). | Same-model red team (SKILL.md Fallbacks: red-team seat from the other model family). |
| `dctr gate` running `claude -p` | On Codex, the out-file and `exit=N` result. The launcher writes both (references/codex.md:39-42). It runs under `env -u`, with `claude -p` in `sh -c` (references/codex.md:39, 46). | No `dctr`: references/claude-code.md:24. Otherwise retry or substitute as routed (references/codex.md:76), then the SKILL.md Fallbacks row. |
| `/ponytail-review` | A simplification review before the certifying pass (SKILL.md:102). | `/simplify` or a manual YAGNI pass (SKILL.md Fallbacks: ponytail). |
| `/simplify` | Over-engineering removed from the phase's own diff (SKILL.md:102). | A manual YAGNI pass (SKILL.md:102). |
| `matts-code-review` | Standards and Spec findings, handed the spec path (SKILL.md:82). | `/code-review` or two parallel subagents (SKILL.md Fallbacks: matts-code-review). |
| `/code-review` | Review findings filling the designated review slot (SKILL.md Fallbacks: matts-code-review). | Two parallel subagents, Standards and Spec (SKILL.md Fallbacks: matts-code-review). |
| `tdd` | A red-green-refactor cycle (SKILL.md Fallbacks: Matt's `tdd`). | Inline red-green-refactor (SKILL.md Fallbacks: Matt's `tdd`). |
| `diagnosing-bugs` | A diagnosis loop (SKILL.md Fallbacks: Matt's `diagnosing-bugs`). | Inline, repro first (SKILL.md Fallbacks: Matt's `diagnosing-bugs`). |
| `implement` | Its SKILL.md, read since it is not model-invocable (SKILL.md Fallbacks: Matt's `implement`). | The wrapper states the inline fallback (SKILL.md Fallbacks: Matt's `implement`). |
| `improve-codebase-architecture` | Its SKILL.md, read since it is not model-invocable (SKILL.md Fallbacks). | The wrapper states the inline fallback (SKILL.md Fallbacks: Matt's `implement` row). |
| `doctrine-project` | The lifecycle procedure for a repo with `docs/PROJECT.md` (SKILL.md:28, 100). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `doctrine-handoff` | A handoff naming this phase's record (SKILL.md:82, 88). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |

## Cases

- `evals/fires-on-request/`: a request for work done "with the doctrine" loads this skill, which takes the user's words verbatim as the anchor, or asks what the work is for, before it writes code or dispatches any seat.
