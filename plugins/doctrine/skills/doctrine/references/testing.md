# Testing practice

This file states the outcomes testing must meet in any repo a doctrine phase works in, never the tools. Each repo has an adapter: the place where the repo documents its gate, which says how the repo meets each outcome below and what it cannot report. A repo whose tests give only an exit status can still meet all of them. A repo that compiles must show which built artifact it tested.

**A repo with no adapter.** Write nothing into the repo's gate documents unasked. Run the repo's existing tests in each round, use reviewer-written breaks for mutation, ask the owner for the test-time budget with the phase's other bounds, and name in the exit block each outcome the repo gave you no way to meet or report.

## Units

A unit is one module with four properties:

1. **A small interface.** Other units and its own tests use its exports, and nothing else reaches in.
2. **Its own tests, runnable alone.** Each test sets up what it needs and passes whether it runs alone or with the others.
3. **Dependencies that point one way.** A unit imports only units below it, and no unit imports a catch-all.
4. **A measured time.** A unit's fast tests finish in about ten seconds. A test that needs a real process, a real repository or a fake of another program goes in that unit's integration tests. A regression test that needs a process boundary is an integration test and still counts as its fix's test.

Size is a tripwire, not a law. A source file over 1,000 lines, or a unit imported by more than half the others, is reported as a finding to grade, never an automatic block, and is either justified or split.

## Three tiers, and one test-time budget per phase

A tier is defined by its bound, not by the kind of work in it.

| Tier | Holds | Needs the owner's word |
|---|---|---|
| Fast | every unit's fast tests | no |
| Phase | integration tests, and mutation on the units the phase changed | no |
| Sweep | anything larger, and anything on a second machine | yes |

The adapter states each tier's bound and the phase's test-time budget: one figure for all test and mutation time in the phase, summed over every round, queueing included. It is not the time budget the hub's time alarm reads. It is spent like this:

- **Every round, as early feedback:** the fast tier, plus the integration tests of the units the round changed and of the units that import them. This certifies nothing.
- **On the final revision:** one full run of the fast tier and every integration test. A repair that changes the code afterwards earns the new final revision its own full run.
- **Mutation on the changed units** runs once on the revision expected to be final, and again for any unit a later repair touches. Each unit's result names the revision it ran on.
- **The record totals it.** The phase record adds up the elapsed time of each run. A total over the test-time budget is stated at delivery, and the gate budget rule below applies.
- **Phase work runs on the phase's own host** and does not wait on another machine. When several lanes share a host, each lane's worker count is the host's cores divided by the lanes running there.

No check CI runs today stops running. Of the tiers, CI runs the fast tier only, and a newer push cancels the run it replaces. Code not yet split into units has no fast tests, so its existing test suite runs in each round instead and every past fix stays protected by its test.

## A fix is proven once, when it is made

1. Write the regression test first. Run it on the unfixed code and record that it fails for the expected reason: on the assertion that names the defect, not on a crash or a missing fixture.
2. Make the fix. The same test, unedited, now passes.
3. Record the proof in the phase's record: the test's name, the failing output and the revision.
4. Keep the test. It runs from then on, in the fast tier or as an integration test.

A defect a reviewer reproduces becomes such a test. A new check for a gate instrument ships with a tamper test of three clauses, written as ordinary tests in the unit's test file: break the thing and the check trips, run it on a known-good artifact and it stays quiet, and show the broken fixture carries its defect without the check.

## Mutation on what the phase changed

Old fixes are protected by their tests. Mutation asks a narrower question: do the tests for the code this phase touched really test it? New code can have tests that assert nothing, and a later edit can weaken an old test.

- **Scope.** The units whose source, tests, fixtures or test helpers the phase changed. A change to something several units read, such as a shared fixture, a configuration file, a seam contract or the runtime version, selects every unit that reads it. Where it is not known who reads a thing, every unit that could is selected.
- **What it misses.** Selection by change misses indirect effects. A change in one unit can weaken another unit's tests through a path the unit list does not show.
- **Bound.** A time cap per phase, inside the test-time budget. When the cap is hit, the run stops and reports what it did not reach.
- **Engine.** Either a mutation tool run on the changed unit, or a reviewer seat that writes a few breaks of the changed code, runs each once and records which test caught it. The adapter names which. Code not yet split into units uses the reviewer's breaks on the functions the phase changed.
- **Outcomes.** Each mutant is caught, survived, unapplied (it no longer fits the code), unviable (it does not load), timed out, not run, or unjudged (the run crashed, hung or lost a fixture). Only caught is a catch.
- **Result.** A surviving mutant is a finding the orchestrator grades. Results are evidence in the phase record. Nothing is kept as a permanent entry.

## Retiring a re-proof table

A repo that keeps a permanent table of past repairs, each re-proved by reverting it, adds no entry from the day it adopts this practice, and no phase runs the table. Each unit's old tests keep running until the unit migrates. When a unit's tests are rewritten, the oracle, a runner over the unit's new tests, retires its entries:

1. Take the entries that point into the unit.
2. On a frozen copy, run the unit's new fast and integration tests with no revert applied. They must pass.
3. Apply one entry's revert and run the same tests.
4. The entry is caught only when a test fails on an assertion. A crash, a timeout or a missing fixture is unjudged and retires nothing.
5. Record which test caught it. Where a named new test replaced the entry's old check and some other test caught it, flag it for a reviewer, who decides whether the behaviour the entry pins is really tested.
6. A survivor means the new tests lost something, and the test is fixed. An entry is graded obsolete only on separate evidence that its defect can no longer occur.
7. Record the result and delete the unit's entries.

Until then, entries follow the code, and none is retired because its code moved. A change that moves an entry's code to another file updates the entry's location in the same change, and a change that breaks an entry's text updates that entry, or retires it with a stated reason, in the same change. A cheap check that each entry's text still occurs exactly once runs on every change.

## Work across machines

Phase work stays on one host. A run that needs more, such as a large oracle run or any sweep, is in the sweep tier and needs the owner's word. Try the platform's own machine layer before building a runner. Whatever runs it:

- **One revision.** The run tests a frozen copy of one revision, whatever happens in the working tree.
- **Contained.** Everything a shard started ends with it, and a leftover is killed and its shard reported failed.
- **One heavy job per host.** A lock per host prevents overlap, and is released only when the shard's processes are gone. Time spent waiting on it is reported as waiting.
- **An honest report.** Each shard says what ran, what did not and why. The merge step states the revision, which shards completed and when. A partial run says it is partial.

## What a phase's exit says

One block in the delivery line:

- Fast tier: revision, exit status, time, and in a repo that compiles, the built artifact.
- Integration: revision, exit status, time.
- Proofs made this phase: the list from "A fix is proven once".
- Mutation on changed units: the units covered, outcomes by class, and what the cap cut off.
- Total test and mutation time for the phase, against its test-time budget.
- Sweep: the last completed one with its own revision and date, or "none". This line is history, not a claim about this revision.

The fast tier and integration lines come from one full run on the final revision. No stored result carries from one phase to the next.

## Gate changes and the gate budget

These are part of the gate. A change to any of them is reviewed against the base revision by a context that did not write it, and one that loosens or removes a check is never applied as the gate, as the hub's step 3 says:

- the test runner's configuration
- the tiers' bounds
- the oracle
- the practice text, this file included

Every repo's documented gate carries a time budget in the place it is documented. A phase that takes the gate past it reports that at delivery, and either brings it back or gets the owner's ruling.
