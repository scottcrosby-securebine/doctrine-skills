# Contract: doctrine-code

## Given

- The coding request: from the user, with a spec, tickets or neither (SKILL.md description, step 1).
- The open questions and test seams: the user's answers before wave 1 (SKILL.md steps 1 and 2).
- The repo's delivery norm: read before wave 1; missing: commit locally and ask (SKILL.md steps 2 and 5).
- The standards sources: as they read at the fixed point (SKILL.md line 14).
- The project's launch command or the check's concrete steps, on UI work: from the project; where authenticated UI cannot run locally: the post-deploy path, run once after integration (SKILL.md lines 35 and 37).

## Produces

- The requirements file: the spec's path or a new file under `docs/`, `specs/` or `.scratch/`; read next by: every review and the red team (SKILL.md step 1).
- The run record: where `doctrine-project` says, else `.doctrine/records/`; read next by: a resumed session (SKILL.md step 1).
- Wave agent prompts: read next by: the wave agents (SKILL.md steps 2 and 3, "UI work").
- The committed change: on the branch the delivery norm names; read next by: the gate pass and the user (SKILL.md steps 2 and 5).
- The reuse grep and visual check output, on UI work: read next by: the red team (SKILL.md "UI work").

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture and its Fallbacks table (SKILL.md line 10). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `superpowers:brainstorming` | The interview whose answers become the requirements file (SKILL.md step 1). | Interview the user before designing (hub Fallbacks: superpowers). |
| `implement` | Its SKILL.md text as the execution method (SKILL.md step 2). | `tdd` at the agreed seams (SKILL.md step 2). |
| `tdd` | Test-first work at the agreed seams (SKILL.md step 2). | Inline red-green-refactor (hub Fallbacks: Matt's `tdd`). |
| `matts-code-review` | A Standards and Spec report on the diff from the pinned fixed point (SKILL.md lines 10-15, step 4). | `/code-review` or two subagents (hub Fallbacks: matts-code-review). |
| `codex:codex-rescue` | On Claude Code, its job record and result (hub references/claude-code.md:29-37). | Same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `dctr gate` running `claude -p` | On Codex, the out-file and `exit=N` result. The launcher writes both (hub references/codex.md:39-42). It runs under `env -u`, with `claude -p` in `sh -c` (codex.md:39, 46). | No `dctr`: hub references/claude-code.md:24. No Claude: same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `run` | The app launched, for the visual check (SKILL.md "UI work"). | Browser tools, or the documented post-deploy path (SKILL.md "UI work"). |
| `doctrine-project` | Where the run record goes (SKILL.md step 1). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `git rev-parse` | The fixed point SHA, and the path of `info/exclude` (SKILL.md lines 12 and 21). | SKILL.md states none: with no fixed point, stop before wave 1 and report it. |
| `git show` | Each standards file at the fixed point, as a snapshot (SKILL.md line 14). | Paste the standards contents into the brief instead (SKILL.md line 14). |

## Cases

- `evals/fires-on-request/`: a request for coding work with the doctrine loads this skill and it starts by settling requirements into a file before wave 1.
