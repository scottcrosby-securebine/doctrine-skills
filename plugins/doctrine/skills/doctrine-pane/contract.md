# Contract: doctrine-pane

<!-- A sidecar for the people who change this skill and the skills that call it. It is never loaded into
an agent's prompt: what an agent must do belongs in SKILL.md. -->

## Given

- The user's request: an ask in the description's own terms (pop a pane, ssh into, log into, get onto a console, tail or monitor a log while you work). Without one, no pane opens, and automated work stays on its MCP server or a plain command.
- The connect command: taken from the project being worked in, its docs, tooling or inventory, which read their own credentials from their own paths. The skill carries no vendor knowledge, so without one it has nothing to open.
- A tee-file path: given by the caller, or defaulted by the launcher to a file under the temporary directory named for the label. The default is never cleaned up and can collide between labels, so an explicit path is given whenever the transcript matters.
- The session and host environment: `CLAUDE_CODE_SESSION_ID` or `CODEX_SESSION_ID`, and `TERM_PROGRAM`, `HERDR_ENV` and `HC_TERMINAL_ID` for the host. When the session cannot be told, or the agent is outside both hosts or contained, the launcher refuses. In Herdr.app it also needs `python3`, without which `open`, `type` and `enter` refuse and name it.
- The doctrine hooks install on Codex: the runtime's Codex install, run by the user, which lets the workspace-write sandbox reach herdr. Without it the launcher's herdr calls fail and it refuses.
- The platform's behaviour: how it pages, cancels and what is destructive on it, worked out from the banner plus research. Without it `profile` cannot be recorded and `type` and `enter` refuse.
- The user's handover: given in words, and taken back by typing. Without it the pane stays the user's and nothing is typed.

## Produces

- A pane: a Session or a Monitor in the herdr TUI or Herdr.app, beside the session up to six panes and a tab past that (`overflow=tab`). The user watches it and may take the keyboard. It is never closed by the agent and survives the session.
- The tee transcript: everything that crosses the terminal, at the tee path. `dctr pane read` and the user read it. It is not cleaned up, and a later `open` on the same path truncates it.
- The platform profile: recorded with `dctr pane profile` against the tee file. The launcher reads it to unlock `type` and `enter`.
- Typed commands: text sent with `type` and submitted with a separate `enter`, after the echo is judged. The device and the user see them in the pane.
- Refusals and keystroke requests: a launcher refusal quoted verbatim to the user, and the key to press when a control key or one-paste block is needed. The user acts on them.
- A not-run step in a doctrine run: a refused launch recorded as a step that did not run, with the run continuing by its non-interactive path. The orchestrator's record holds it.

## Calls

<!-- Each skill or command this skill calls by name, what it expects back, and the fallback when it is
not installed. A call with no fallback is a defect. -->

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `dctr pane` | From `open`, a pane running the connect command and the tee path it chose, with `overflow=tab` past the cap. From `read`, the unread bytes. From `profile`, `own`, `type` and `enter`, success or a refusal line, where a failed `type` or `enter` says whether nothing was typed or it may have been. Needs runtime 3.0.0. | The host reference's "The dctr command" section: do not run it, say in the turn that the doctrine runtime is absent or older than 3.0.0 and that `dctr pane` was skipped, and write the same in the record where a phase has one. Never start the session some other way: in a doctrine run the step is recorded as not run and the run continues by its non-interactive path. |

## Cases

<!-- Scenario cases live in evals/ beside this file, one folder per case: a prompt.md and its graders
under graders/, the layout `claude plugin eval init --bare` writes for a skill folder. -->

- `evals/fires-on-request/`: a request to ssh into a box the user wants to watch opens it with `dctr pane open` and types nothing before the platform is profiled and the user hands the pane over.
