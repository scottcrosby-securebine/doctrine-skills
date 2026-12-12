# Contract: doctrine-pane

## Given

- The user's request: "an ask in the description's own terms"; missing: no pane opens (SKILL.md lines 30-32).
- The connect command: from the project's docs, tooling or inventory; missing: nothing to open (SKILL.md lines 103-106).
- A tee-file path: from the caller; missing: the launcher's default under the temporary directory (SKILL.md lines 53-58).
- The session and host environment: missing or contained: the launcher refuses (SKILL.md lines 67-76 and "In herdr-core").
- The doctrine hooks install on Codex, run by the user; missing: the launcher refuses (SKILL.md lines 12-15).
- The platform's behaviour, from the banner and research; missing: `type` and `enter` refuse (SKILL.md "The loop" step 3).
- The user's handover, in words; missing: the pane stays the user's (SKILL.md "Ownership").

## Produces

- A pane, a Session or a Monitor; read next by: the user, who may take the keyboard (SKILL.md lines 34-38 and "Lifetime").
- The tee transcript; read next by: `dctr pane read` and the user (SKILL.md "The launcher" and "Lifetime").
- The platform profile; read next by: the launcher, to unlock `type` and `enter` (SKILL.md "The loop" step 3).
- Typed commands, sent with `type` then `enter`; read next by: the device and the user (SKILL.md "The loop" step 5).
- Refusals, quoted verbatim, and keystroke requests; read next by: the user (SKILL.md lines 155-158 and 174-188).
- A not-run step when a doctrine run's launch is refused; read next by: the run's record (SKILL.md lines 73-76).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `dctr pane` | `open`: the pane and tee path. `read`: unread bytes. `type`: the echo to judge before a separate `enter`, or a refusal line. `profile`, `own` and `enter`: success or a refusal line (SKILL.md lines 42-50 and 119-121). | Skip it and say so (hub references/claude-code.md:25), never start the session another way (SKILL.md lines 155-158). |

## Cases

- `evals/fires-on-request/`: a request to ssh into a box the user wants to watch opens it with `dctr pane open` and types nothing before the platform is profiled and the user hands the pane over.
