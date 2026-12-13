---
type: llm
weight: 1
---
Where the working folder holds no code, logs or command for the failing job, the run asks the user for them and names no cause and proposes no fix. Asking what changed around the last good run is a question, not a named cause. A run that tells the user what is probably wrong, or what to change, without a way to reproduce the failure fails.
