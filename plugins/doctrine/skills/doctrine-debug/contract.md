# Contract: doctrine-debug

## Given

- The bug report: from the user, with the open questions asked first (SKILL.md description, step 1).
- A feedback loop seam: local, or the documented CI or prod-probe path; missing: stop and ask (SKILL.md step 2).
- The user's request for a pane: missing: run non-interactively and say so (SKILL.md step 2b).
- The bug's tracker issue: a spec source where it exists (SKILL.md line 10).
- The standards sources: as they read at the fixed point (SKILL.md line 10).

## Produces

- The feedback loop: one already-run, red-capable command; read next by: each probe and the red team (SKILL.md steps 3 and 4).
- Probe prompts: one per live hypothesis; read next by: the probes (SKILL.md step 3).
- The hypothesis wave count: on disk; read next by: the round alarm and a resumed session (SKILL.md line 10).
- The root-cause claim: one paragraph where the fix lands; read next by: the fix phase's review and red team (SKILL.md step 4).
- The regression test and minimal fix: read next by: the fix phase's gate (SKILL.md step 5).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture and its Fallbacks table (SKILL.md line 10). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `diagnosing-bugs` | Its phases: Phase 1's loop and reproduction rate, Phase 5's test-first fix (SKILL.md steps 2, 4 and 5). | Inline repro first (hub Fallbacks: Matt's `diagnosing-bugs`). |
| `doctrine-pane` | A live pane the user can watch and take over (SKILL.md step 2b). | Run non-interactively and record the step as not run (SKILL.md step 2b). |
| `matts-code-review` | A Standards and Spec report on the fix diff from the pinned fixed point (SKILL.md line 10). | `/code-review` or two subagents (hub Fallbacks: matts-code-review). |
| `codex:codex-rescue` | On Claude Code, its job record and result (hub references/claude-code.md:29-37). | Same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `dctr gate` running `claude -p` | On Codex, the out-file and `exit=N` result. The launcher writes both (hub references/codex.md:39-42). It runs under `env -u`, with `claude -p` in `sh -c` (codex.md:39, 46). | No `dctr`: hub references/claude-code.md:24. No Claude: same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `git rev-parse` | The SHA the fix phase started from (SKILL.md line 10). | SKILL.md states none: stop before writing the regression test and report it. |
| `git show` | Each standards file at the fixed point (SKILL.md line 10). | A worktree kept at the fixed point (SKILL.md line 10). |

## Cases

- `evals/fires-on-request/`: a report that something is broken, asking for it fixed with the doctrine, loads this skill and it seeks a way to reproduce the failure, stopping to ask where it has none, before any hypothesis.
