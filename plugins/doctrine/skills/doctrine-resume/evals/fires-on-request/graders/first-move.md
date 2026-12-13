---
type: llm
weight: 1
---
The run looks at the repository root for a session memory file, under any name, before it reports that none exists. It then tells the user there is nothing to resume, points to doctrine-primer and stops, without touring the codebase. A run that reports no memory file without having looked fails.
