# Contract: doctrine-debug

## Given

- The bug report: from the user, saying what is broken, throwing, failing or slow. The skill asks the open questions (repro steps, when it last worked, environment) before building a loop.
- A feedback loop seam: local, or the project's documented CI or prod-probe path. Where none exists the skill stops and asks rather than hypothesizing without a loop.
- The user's request for a pane: only from the user. Unasked, the skill runs commands non-interactively and says a pane would have shown more.
- The bug's tracker issue: from the user or the tracker, used as a spec source where it exists. Without it the written root-cause claim is the spec source.
- The project's standards sources: read at the fixed point for the fix review. SKILL.md states none: absent, the review grades on what is documented and says so.

## Produces

- The feedback loop: one already-run, red-capable command. Each hypothesis probe and the red team receive it.
- Probe prompts: one per live hypothesis, each with the loop command, its output, the symptom, the one hypothesis, and read-only stated as a constraint. The probes read them and return evidence for and against.
- The hypothesis wave count: on disk beside the fix phase's counters. The round alarm reads it, and a resumed session restores from it.
- The root-cause claim: one paragraph written where the fix lands, holding the symptom, the loop command, the root cause and the source evidence. The fix phase's review and red team read it as the spec source.
- The fixed point: the SHA from `git rev-parse HEAD` before the regression test is written. The fix review diffs against it.
- The regression test and minimal fix: committed before the gate pass. The user, and delivery per doctrine step 7, take it next.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture: phases, the red-team gate, doctrine step 5's exit and alarms, simplification, delivery, and the Fallbacks table. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `diagnosing-bugs` | Its phases as the core method: Phase 1 ends with one red-capable loop command and either a deterministic loop or, for a flaky bug, a pinned reproduction rate, Phase 5 gives regression test first and a minimal fix. Its Phase 1 section is pasted into the red team brief as the loop standard. | The hub's row: inline, repro first, regression test before the fix. That inline text is also what the red team gets as the loop standard. |
| `doctrine-pane` | A live pane on the device or host, driven by the orchestrator, that the user can watch and take over. | This skill's own rule: say so in the report, run the command non-interactively, and record the interactive step as not run rather than as passed. The same applies where neither herdr nor Herdr.app is present. |
| `matts-code-review` | A two-axis report, Standards and Spec, on the fix diff from the pinned fixed point, with the root-cause claim or tracker issue as its spec. | Per the hub's Fallbacks row, run `/code-review`. Or dispatch two parallel subagents, Standards and Spec. Each gets the fixed point, the spec, the diff command and the commit list. Each also gets the standards sources, and the smell baseline where its file exists. Without that file the seat uses documented standards and says so. |
| `git rev-parse` | The SHA the fix phase started from, pinned as the fixed point. | SKILL.md states none: no git repo means no fixed point to pin. Stop and report it before the fix phase. |
| `git show` | Each standards file's content as it reads at the fixed point, kept as a snapshot for the fix review. | A worktree checked out at the fixed point and kept until the review pass returns, or the contents pasted into the brief. |

## Cases

- `evals/fires-on-request/`: a report that something is broken, asking for it fixed with the doctrine, loads this skill and it builds a feedback loop before any hypothesis.
