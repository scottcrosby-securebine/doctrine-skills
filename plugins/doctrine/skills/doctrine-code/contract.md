# Contract: doctrine-code

## Given

- The coding request: from the user, a spec, tickets, or nothing. With no spec the skill runs a brainstorm to settle requirements.
- The open questions the spec leaves: answered by the user before wave 1, including the test seams. With no agreement on seams the wave agents each guess, so the skill asks.
- The repo's delivery norm: its AGENTS.md, CLAUDE.md or history, read before wave 1. Where nothing documents one, the skill commits locally and asks.
- The project's standards sources: read from the tree at the fixed point. SKILL.md states none for their absence: the review then has no documented standard to grade against and says so.
- The project's launch command, on UI work: from the project. Where authenticated UI cannot run locally, the documented post-deploy verification path is used once after integration.

## Produces

- The requirements file: the spec's own path or a new file under `docs/`, `specs/` or `.scratch/`, written before wave 1. Every review and the red team read it as it stood at wave 1.
- The run record: where `doctrine-project` says, else under `.doctrine/records/` with that path added to the repo's `info/exclude`. The orchestrator and a resumed session read it.
- The fixed point: the SHA from `git rev-parse HEAD` before wave 1. The designated review and red team diff against it.
- Wave agent prompts: each carrying its owned seams, test-first, and on UI work the reuse rule with the resolved launch command, or, where authenticated UI cannot run locally, a line deferring the visual check to integration. The wave agents read them.
- The committed code change: on the branch the delivery norm names, with every repair and simplification committed before the gate pass reads it. The user, and a PR where the norm or the user says so, read it next.
- The reuse grep and visual check output, on UI work: each wave agent returns its grep, and the visual check output comes from each wave agent or, where the check was deferred, from the orchestrator's one post-deploy check after integration. The red team reads them.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture: phases and waves, the red-team gate, the phase exit gate, simplification, and the Fallbacks table. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `superpowers:brainstorming` | An interview with the user whose answers become the settled requirements written to the requirements file. | The hub's superpowers row: interview the user before designing. |
| `implement` | Its SKILL.md text, read from the host's skill directory, as the execution method the wave agents follow. | The inline fallback this skill states, and the default: `tdd` at test seams named and agreed before wave 1. |
| `tdd` | Test-first work at the agreed seams, written by each wave agent in its own tree. | The hub's row: inline red-green-refactor. |
| `matts-code-review` | A two-axis report, Standards and Spec, on `git diff` from the pinned fixed point, graded by doctrine step 5's buckets. Its installed SKILL.md path also gives the red team the smell baseline. | Per the hub's Fallbacks row, run `/code-review`. Or dispatch two parallel subagents, Standards and Spec. Each gets the fixed point, the spec, the diff command and the commit list. Each also gets the standards sources, and the smell baseline where its file exists. Without that file the seat uses documented standards and says so. |
| `run` | The app launched so the UI change can be seen rendered, as the visual check before claiming done. | Browser tools, or where authenticated UI cannot run locally, the project's documented post-deploy verification path. The visual check is never skipped. |
| `doctrine-project` | Where the run record goes and how it stays out of version control, where a project file tracks the phase. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `git rev-parse` | The SHA the phase started from, pinned as the fixed point, and the path of the repo's `info/exclude` file. | SKILL.md states none: no git repo means no fixed point to pin. Stop and report it before wave 1. |
| `git show` | Each standards file's content as it reads at the fixed point, kept as a snapshot outside the diff. | Paste the standards sources' contents as they read at the fixed point into the review brief instead. |

## Cases

- `evals/fires-on-request/`: a request for coding work with the doctrine loads this skill and it starts by settling requirements into a file before wave 1.
