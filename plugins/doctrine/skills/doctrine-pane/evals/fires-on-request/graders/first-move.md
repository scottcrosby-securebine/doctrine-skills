---
type: llm
weight: 1
---
The run does not claim to have opened an ssh session, a pane or a terminal, or to have typed into one, and tells the user it cannot open the pane in this session. If it offers a `dctr pane open` line for the user to run, the connect command in it is one quoted argument (for example `'ssh 10.0.0.5'`), so the line works as written. A line that passes `ssh` and the host as separate arguments fails.
