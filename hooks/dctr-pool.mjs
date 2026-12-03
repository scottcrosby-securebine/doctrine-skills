// The mutation runner's harness: anchors, shards, suite outcomes, the ordered pool and its progress line.
// Moved out of dctr-lib.mjs, which re-exports what it exported (e20-split).

/** How long a run's sidebar tokens live without a refresh (issue #19). Each per-round record write
 *  republishes them, so a live run never blinks out; a run that dies stops writing and its row
 *  clears itself within the hour instead of sitting stale forever. An hour rather than the ten
 *  minutes the issue's probe used, because a single wave can outlast ten minutes between writes. */
/**
 * How many of `expected` results a pool never produced. The mutation gate's own guard against the
 * defect it exists to catch, one level up: a pool that silently runs nothing leaves every slot
 * undefined and the gate would otherwise print "all N repairs are pinned" having executed no suite
 * at all. A red team demonstrated exactly that by substituting a pool that returned [] without
 * invoking its callback, and got `exit=0` with zero suites run.
 *
 * Pure, so a clause and a mutation can pin it; the gate's wiring of it cannot be pinned by the gate
 * itself, which is the honest limit of a harness that tests with the machinery it is testing.
 */
export const poolShortfall = (results, expected) =>
  Math.max(0, expected - results.filter((r) => r !== undefined).length)

/**
 * How many times a mutation's anchor text occurs in its file. The gate requires exactly one: it
 * tested only PRESENCE and then replaced the FIRST hit, so an anchor that came to appear twice would
 * mutate one site, leave the other intact, and pass — a mutation that guards half of what it names
 * reports the same "ok" as one that guards all of it.
 */
export const anchorCount = (text, from) => text.split(from).length - 1

/**
 * What the gate does with an anchor that occurred `hits` times. Pure so that a clause and a mutation
 * can reach the DECISION: `anchorCount` alone only counts, and a runner that kept counting correctly
 * while comparing wrongly — `hits === 0` in place of `hits !== 1` — accepted duplicate anchors again
 * with the counter's own clause and mutation still green. That regression is now one mutation away
 * from red. What remains unpinnable is the single `if` in dctr-mutations.mjs that consumes this, for
 * the reason poolShortfall's block gives: the gate cannot mutate the file it runs from.
 */
export const anchorVerdict = (hits) => (hits === 1 ? 'apply' : hits === 0 ? 'missing' : 'ambiguous')

/**
 * The mutation indices a gate run keeps under DCTR_SHARD `k[,k...]/n`: index i when i % n is one of the ks, in
 * order. Unset or empty keeps every index. Any other shape, a k at or past n, a repeated k, or a shard that keeps
 * no index throws, since a shard that kept the wrong subset would print the same verdict as the right one.
 */
export function shardOf(spec, length) {
  const all = Array.from({ length }, (_, i) => i)
  if (spec === undefined || spec === '') return all
  const m = /^(\d+(?:,\d+)*)\/([1-9]\d*)$/.exec(spec)
  const ks = m ? m[1].split(',').map(Number) : [], n = m ? Number(m[2]) : 0
  if (!m || ks.some((k) => k >= n) || new Set(ks).size !== ks.length) throw new Error(`DCTR_SHARD must be k[,k...]/n, each k once and below n: ${JSON.stringify(spec)}`)
  const kept = all.filter((i) => ks.includes(i % n))
  // An empty shard would run no mutation and pass, the gate's shortfall check counting against the zero it was given.
  if (kept.length === 0) throw new Error(`DCTR_SHARD ${JSON.stringify(spec)} selects none of ${length} mutations`)
  return kept
}

/**
 * What one suite run told the mutation gate about the mutation it was given.
 *
 *   noticed  it exited non-zero AND printed a FAIL line: a clause went red.
 *   clean    it exited 0: every clause held with the repair reverted.
 *   silent   it exited non-zero and printed no FAIL line: the MUTATION killed it (an import-time
 *            SyntaxError prints none), which is not a clause noticing anything.
 *   error    it never rendered a verdict at all: the spawn itself failed (`code` is an errno string
 *            such as EAGAIN, not an exit status) or a signal killed it (`code` is then null, which
 *            is why one test on `code` covers both and there is no second test on `signal`; the
 *            selftest's fixtures read a real SIGKILL and a real failed spawn to hold that). Says
 *            NOTHING about the mutation either way.
 *
 * The last one is the split this function exists for. The gate read `error` as `silent` and `silent`
 * as "the clause stayed green", so a run at eight workers beside live seats reported three repairs
 * unpinned that a re-run on the same tree reported pinned (2026-09-13, o3-mutations.out against
 * o3-mutations2.out). A harness that could not start a check must not file a verdict on it.
 */
export const suiteOutcome = ({ code, out }) =>
  (typeof code !== 'number' ? 'error'
    : code === 0 ? 'clean'
      : /^ *FAIL /m.test(String(out ?? '')) ? 'noticed' : 'silent')

/** Each FAIL line of a suite's output with the line under it, which is where a clause prints its detail, trimmed. */
export const failLines = (out) => {
  const lines = String(out ?? '').split('\n')
  return lines.flatMap((l, i) => (/^ *FAIL /.test(l) ? [l.trim(), ...(lines[i + 1]?.trim() && !/^ *(PASS|FAIL) /.test(lines[i + 1]) ? [lines[i + 1].trim()] : [])] : []))
}

/**
 * The lines the mutation gate prints for a baseline suite that went red in the pool, given its lone rerun after the
 * pool. The suite stops the gate whatever the rerun did: green alone shows only that it passed alone, never why it failed
 * in the pool or that the tree is sound. Echoed lines sit behind a dot, so the
 * summary is the only FAIL-shaped line.
 */
export const baselineReport = (suite, first, again) => {
  const alone = again.code === 0 ? 'green alone' : typeof again.code === 'number' ? 'red again alone' : `not rerun alone (${again.signal || again.code})`
  return [`  FAIL baseline ${suite} — every suite must pass before any mutation means anything; ${alone}:`,
    ...failLines(first.out).map((l) => `      · ${l}`), ...(again.code === 0 ? [] : failLines(again.out).map((l) => `      · alone: ${l}`))]
}

export const TOKEN_TTL_MS = 3600000

/** How often a long run reports where it is (user ruling, 2026-09-07: a long gate must show where it
 *  is). Two users: the launcher re-names its pane with elapsed time, and the mutation gate prints a
 *  progress line. Overridden by DCTR_ELAPSED_MS so a fixture asserts a condition instead of sleeping
 *  on the production interval. */
export const ELAPSED_MS = 10000

/** A running gate's pane name: the launcher's label plus elapsed time. Elapsed counts UP rather
 *  than down because the launcher is generic and cannot know a check's total without imposing an
 *  output format on every check it runs. */
export const elapsedLabel = (label, ms) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${label} · ${s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`} elapsed`
}

/**
 * One progress line for a pool that releases its results in input order (issue #62).
 *
 * Such a pool is silent for as long as its slowest EARLY item takes, however much work is finishing
 * behind that item, so its pane shows one line for minutes and reads as hung. What distinguishes
 * working from hung is WHICH items are in flight and for how long: the mutation gate's slowest suite
 * sleeps on real timing waits at 0% CPU, so a process list cannot tell you either. The settled count
 * beside it is a different number and is worth printing for that reason: it rises as workers finish
 * behind the blocked item, while nothing at all is released.
 *
 * `inflight` is whatever is running now, each with the clock time it started. The oldest is the one
 * worth naming, since it is the item holding the line back.
 */
export const progressLine = (settled, total, inflight, now) => {
  const running = [...inflight].filter((x) => x && Number.isFinite(x.started))
  const head = `  · ${settled}/${total} settled`
  if (!running.length) return `${head}, none running`
  const oldest = running.reduce((a, b) => (b.started < a.started ? b : a))
  return `${head}, ${running.length} running, oldest ${elapsedLabel(oldest.label, now - oldest.started)}`
}

/**
 * Run `fn` over `items` with at most `limit` in flight, results in INPUT order.
 *
 * Written for the mutation gate, whose mutations each work on their own copy of the tree and so were
 * always independent — they were merely run one at a time, for 17 minutes. Order is preserved
 * because a caller lines results up against the input by index; completion order would silently
 * mis-attribute a mutation's verdict to its neighbour, which is worse than being slow.
 *
 * `next++` is the whole synchronisation: JavaScript is single-threaded between awaits, so no two
 * workers can read the same index. Pinned by clauses 1aj, 1ak, 1al and 3u in dctr-seat.selftest.mjs.
 */
export async function mapPool(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) results[i] = await fn(items[i], i)
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(Number.isFinite(limit) ? limit : 1, items.length)) }, worker))
  return results
}
