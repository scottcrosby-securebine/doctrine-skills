# Contract: doctrine-research

## Given

- The research question: the user's request. Without one there is nothing to research, and the skill does not start.
- The anchor: the user's answers to step 1, meaning the decision the research informs, its success criteria, its scope bounds, and any Done means items the phase serves, written down verbatim. Whatever the request left open is asked before any engine is dispatched.
- The report destination: agreed with the user in step 1, with `docs/research/` in the current project suggested. When it is not agreed, the skill asks.
- The engine seats: engine 1 is the host's deep-research workflow where the hub's host reference names one, else a fan-out of parallel web-search seats with per-claim adversarial verification, and engine 2 is the red-team seat that reference names. When engine 2 is absent or has not returned by merge time, a fresh-context subagent with web access stands in, and the report says engine diversity was reduced.
- The destination's own gates: the checks the project documents for the directory the report lands in, read from its task runner. Where it has none, the docs-diff form alone is the native check.

## Produces

- The report: a Markdown file at the agreed path, committed per the project's norms. Its sections are Recommendation, Findings, Conflicts, Gaps and unknowns, Divergence notes and Method appendix. The user reads it.
- The dossier: one file beside the report with a `-worknotes` suffix, or in the scratchpad when the destination is not writable or the user wants no working files there. It holds the anchor, the claim table, the gap ledger, the settled section and a trailing `## Run state (orchestrator only)` block. Each consumer gets its own part pasted: the logic critique the anchor and settled section, the red team the claim table, drafted report and gap ledger, each gap-fill agent the anchor and its ledger entries. The round-1 engines see neither engine's output, and no reviewer gets the run state. At delivery the user decides whether it ships.
- The chat summary: the recommendation and anything that needs the user's judgment, for the user.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `Workflow({name: 'deep-research'})` | On Claude Code, engine 1: the stock workflow's sourced answer to the refined question, blind to engine 2. | Step 2: a fan-out of parallel web-search seats with per-claim adversarial verification, the normal Codex path. |
| `codex:codex-rescue` | On Claude Code, engine 2: a read-only, foreground answer to the same question, every claim tagged `[web]` with a fetchable URL or `[model-knowledge]`, after a check that it can search live. | Step 2: not returned by merge time, engine 2 is unavailable and the report says so. Absent, a fresh-context subagent with web access stands in, and the report notes reduced engine diversity. |
| `/codex:status` | The result of an engine 2 job that came back as a handle, then read from the job record. | A handle with no retrievable result is no answer: engine 2 counts as unavailable, as its row says. |
| `claude -p` | On Codex, engine 2: the same tagged answer from the hub's Codex red-team invocation, with WebSearch and WebFetch allowed. | As the `codex:codex-rescue` row: unavailable at merge time, or a web-capable fresh-context subagent with reduced diversity noted. |
| `doctrine` | The loaded posture: phases, the three-part gate, the red team rule, the prose-deliverable exit adopted by name in step 6, the alarms and the delivery norm. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |

## Cases

- `evals/fires-on-request/`: a request for deep, multi-source research with a grounded recommendation loads this skill rather than a plain search.
