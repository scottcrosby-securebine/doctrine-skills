# Contract: doctrine-gauntlet

## Given

- The design request: web design or front-end visual work; application logic is `doctrine-code`'s (SKILL.md line 8).
- The repo and its siblings, read-only: the design system, the reference and a harness; not writable: the scratchpad-and-diff route (SKILL.md flow step 9, line 38).
- The user's step 2 answers: the mode asked every run, and the last three never inferred; read next by: the ledger (SKILL.md lines 27-29).
- The reference; missing: step 4 creates the DNA from concept comps (SKILL.md flow steps 3 and 4, "The reference").
- The bound design system; missing: the brief governs (SKILL.md "Binding the design system").
- Renders, and on the round's gate the floor report; no renders: stop and tell the user (SKILL.md line 348); no floor report at a step-6 section review: no gap (SKILL.md lines 120 and 129).
- The project's documented gates, run as documented (SKILL.md line 14 and flow step 6).

## Produces

- The page, committed to the deliverable repo per its norms, parallel builders each in a worktree with dependencies copied by `cp -al` (SKILL.md line 40); read next by: the user at delivery (SKILL.md flow steps 6 and 9).
- The ledger at `docs/design-ledger.md` or the fallback location; read next by: every seat but the blind comparison critic (SKILL.md "The ledger", "The comparison").
- The DNA at `docs/design-dna.md` or the fallback location; read next by: builders and briefed critics (SKILL.md flow step 4).
- The polish docket: an existing one in either repo, else `docs/design-docket.md`, else the scratchpad; read next by: the user at delivery, with the diff and renders; taste calls go to the arbiter instead (SKILL.md lines 38 and 308).
- Renders and crops; read next by: the critics and the red team (SKILL.md "The red team brief").
- Round reports, carrying each builder's returned inventory `grep` where a system is bound (SKILL.md line 70); read next by: the user. Where a structural contract was found, each round also greps the diff against it (SKILL.md lines 36 and 231).
- A Claude Design sync, only where a Design project is bound; read next by: the user (SKILL.md flow step 9, line 359).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture this skill maps onto (SKILL.md lines 10-16). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `doctrine-write` | The ledger's general form (SKILL.md line 48). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `node harness/floor.mjs` | Renders, report lines and a verdict exit code (floor.md "Output"). | Use the project's harness, else stop and tell the user (SKILL.md lines 328 and 348). |
| `harness/round.workflow.mjs` | Through the Workflow tool, a run id with the round's result (workflow.md "Invocation"). | The prose flow is the round (SKILL.md line 42). |
| `node harness/round.codex.mjs` | Exit 3 with pending files, or exit 0 with the round's result (workflow.md "On Codex"). | The prose flow is the round (SKILL.md line 42). |
| `dctr gate` running `claude -p` | On Codex, the visual red team's review of the renders, in the out-file (tools.md "Codex — as a visual red team", hub references/codex.md:39-42). It runs under `env -u`, with `claude -p` in `sh -c` (codex.md:39, 46). | No `dctr`: hub references/claude-code.md:24. No Claude: same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `codex exec` | Generated image files, and on Claude Code the visual red team's review (tools.md "Codex — generating images", "On Claude Code"). | Native art or the user's assets, and the hub Fallbacks red team (SKILL.md line 358). |
| `DesignSync` | Project discovery at ladder rung 4, and at sync the write sequence (SKILL.md line 197, tools.md:113-117), deleting only as tools.md:119-126 allows. | Skip the sync and deliver from git (SKILL.md line 359). |

## Cases

- `evals/fires-on-request/`: a request to restyle a page with the gauntlet loads this skill, and where it finds no page it asks for one, choosing no mode itself, before building.
