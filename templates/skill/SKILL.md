---
name: doctrine-<name>
description: Use when the user asks for <the kind of task this skill shapes> done with the doctrine. Write it for matching: the words a user would say when this skill should fire.
---

# Doctrine <Name>

<One sentence: the kind of work this skill shapes.>

**REQUIRED BACKGROUND:** read the `doctrine` skill before this one. It sets the posture, the gate and the fallbacks; this file adds only the task shape, so point at its steps ("doctrine step 4") and never restate them.

Designated review skill for this wrapper: `<review skill>`, inside the phase gate. Its fallback, where it is not installed: <what runs instead>.

## Flow

1. <The questions only this kind of task leaves open, and where the settled answers are written.>
2. <The core discipline: the external skill invoked by name, or the inline steps where none fits.>
3. <How the work splits into phases and waves.>
4. <The phase exit: what the red team's brief carries beside what doctrine step 4 hands every reviewer, and its axes.>
5. <Delivery, per the repo's norm (doctrine step 7).>

Every skill or command this flow calls is listed in `contract.md` beside this file, with what it expects back and its fallback.

## Red flags

- <A concrete failure this kind of task has produced, and what it looked like.>
