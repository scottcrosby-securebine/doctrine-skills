# Contract: doctrine-gauntlet

## Given

- The design request: web design or front-end visual work, a page, hero, landing page or design-system card. Application logic behind the page belongs to `doctrine-code`.
- The repo and its siblings: read-only in step 1 for the design system (the sweep, then the ladder), the reference, a harness that can render the deliverable, and whether the work may be written where it lands.
- The user's step 2 answers: the mode, the page's one job and audience, the comparison target and whether to exceed or match it, the destination repo and delivery norm, how many themes the project ships, whether the deliverable is a fragment, and whether it will be printed. These are asked every run and never inferred. They are recorded in the ledger.
- The reference: the predecessor or an aspirational target, established in step 3 with its recorded floor failures. With none, step 4 creates the DNA from concept comps and the run records that it has no external reference.
- The bound design system: its law by path, its instrument, any harness, review doctrine, published artifact or structural contract the capability inventory finds, and its ruled-versus-default verdicts. Where none binds, the brief governs.
- Renders and the floor report: from the harness beside this skill or the project's own harness. If nothing can render the page, the skill stops and tells the user.
- The project's documented gates: every check its `CLAUDE.md`, README, review doc or task runner lists, run in the form the documentation gives. A gate that fails for an absent dependency is recorded as unrun.

## Produces

- The page: built and committed to the deliverable repo per its norms. Where the work cannot be written there, it is built in the scratchpad and handed over as a diff with the renders and the docket.
- The ledger: `docs/design-ledger.md` in the deliverable repo, or the bound system's docs location, or the scratchpad. It carries the facts the page may assert with their sources, step 2's answers, the ruled-versus-default verdicts, the settled list, and a trailing `## Run state (orchestrator only)` block with the record's `wrapper:` and state lines. Every builder, comp agent, critic, direction adversary and red team gets what is above the run state.
- The DNA: `docs/design-dna.md`, or the bound system's own location, or the scratchpad. Every builder and critic is prompted from it.
- The docket: `docs/design-docket.md` with each item marked PROPOSED or RULED, landed at delivery.
- Renders and crops: one PNG per theme and width, and any `--crop` shots, handed to the critics and the red team.
- Round reports: each round's number, what got bolder, what the critics rejected, every counter the mode uses, escalations spent and docket ages, shown to the user and written to the ledger's run state.
- A Claude Design sync: only where a Design project is bound, pushed at delivery and optionally each round.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture: phase, wave, native checks, the red team rule, the record, alarms, simplification and delivery. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `doctrine-write` | The general form of the ledger, every fact and number with its source line, which this skill reads there rather than re-deriving. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `harness/floor.mjs` | Renders at 360, 768, 1440 and 2560 in the themes asked for, `[JUDGE]` and `[UNMEASURED]` lines, and a verdict line with exit 0 for PASS, 1 for failing configurations, 3 for NOT CLEAN and 2 for CANNOT RUN. | Ships beside this skill. Use the project's own harness where it renders the deliverable. Where axe cannot be obtained, accessibility is `[UNMEASURED]` and only the user can waive it. Where nothing can render the page, stop and tell the user, or use a documented preview or post-deploy path with the user's go-ahead. |
| `harness/round.workflow.mjs` | One fused-gate round run as journaled script through the host's Workflow tool, returning a run id, the round's verdict and the updated counters. | Where the host has no workflow runner, or the round needs a judgment the script does not model, the prose flow is the round, unchanged. |
| `harness/round.codex.mjs` | The same round run through `node`, exit 3 with pending message and answer files to dispatch, exit 0 with the round's `result.json`, exit 2 naming what it refused. | Where it cannot run, the prose flow is the round, unchanged, with the red team dispatched to the other family's seat by hand. |
| `codex exec` | For images, a file at the named path inside the repo given with `-C`, checked by exit code, `ls -l` and a look. As the visual red team on Claude Code, a read-only review of every render attached with its own `-i`, returning the red team's roll call and findings. | With no Codex, or a generation seat that failed both retries: native art in CSS, SVG or canvas under the same critic loop, or assets from the user, and say which happened. The red team falls back to the hub's Fallbacks row, a fresh-context subagent that can see the screenshots, recorded as same-model. If no adversary can see the images, red-team the diff and the critic reports and report the gate as weaker. |
| `list_projects` | The Claude Design projects on the account, so ladder rung 4 can resolve a project back to the repo it renders. | Skip rung 4 entirely when Claude Design is not available. |
| `Claude Design` | The write sequence in `tools.md`, ending with a re-list that shows the pushed files. | Unavailable, unauthenticated or no project attached: git is the system either way. Say the sync was skipped and deliver from git. |
| `cp -al` | Each builder's or comp's worktree with its dependencies hardlinked rather than symlinked. | Serialize the builders, or the comps, one at a time in one tree, as the parallelism rule allows. |

## Cases

- `evals/fires-on-request/`: a request to build or restyle a page with the gauntlet loads this skill and asks the mode before building.
