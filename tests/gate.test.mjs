import test from "node:test"
import assert from "node:assert/strict"
import { TurnGate } from "../docs/stream.mjs"
import { Race } from "../docs/race.mjs"
import { run, ask, approvedPress, unique } from "../bin/agent.mjs"

test("bounded buffer, one inference per scene and one use per proposal", () => {
  const g = new TurnGate({ capacity: 3, settle: 2, cooldownMs: 0 })
  g.observe("a", 1, 1)
  assert.equal(g.begin(1), null)
  for (let i = 2; i <= 10; i++) g.observe("a", i, i)
  const t = g.begin(10)
  assert.deepEqual(
    t.frames.map((f) => f.payload),
    [8, 9, 10],
  )
  assert.equal(g.begin(11), null)
  g.observe("a", 11, 12)
  assert.equal(g.finish(t, 12), "current")
  assert.equal(g.finish(t, 12), "cancelled")
  assert.equal(g.begin(13), null)
})
test("A → B → A still invalidates the first action", () => {
  const g = new TurnGate({ settle: 1 })
  g.observe("a", 1, 1)
  const t = g.begin(1)
  g.observe("b", 2, 2)
  g.observe("a", 3, 3)
  assert.equal(g.finish(t, 3), "stale")
  assert.equal(g.begin(4), null)
  assert.equal(g.begin(101).id, 2)
})
test("no commit without a fresh observation or after TTL", () => {
  const g = new TurnGate({ settle: 1, cooldownMs: 0, ttlMs: 5 })
  g.observe("a", 1, 1)
  assert.equal(g.finish(g.begin(1), 1), "expired")
  const t = g.begin(2)
  g.observe("a", 8, 8)
  assert.equal(g.finish(t, 8), "expired")
  assert.throws(() => g.begin(2))
  assert.throws(() => new TurnGate({ capacity: 1 }))
})
test("steering invalidates old work and stop releases frames", () => {
  const g = new TurnGate({ settle: 1 })
  g.observe("a", 1, 1)
  const old = g.begin(1)
  g.redirect()
  g.observe("a", 2, 2)
  const fresh = g.begin(2)
  assert.equal(g.finish(old, 2), "cancelled")
  g.stop()
  g.observe("c", 3, 3)
  assert.equal(g.size, 0)
  assert.equal(g.finish(fresh, 3), "stopped")
  assert.equal(g.begin(4), null)
})
test("race compares identical latency and layout, no real side effects", () => {
  for (const [latency, swap, before, drops] of [
    [900, true, "Delete", 1],
    [120, true, "Keep", 0],
    [900, false, "Keep", 0],
    [400, true, "Delete", 1],
  ]) {
    const r = new Race({ latency, autoSwap: swap })
    for (let n = 0; n < 100 && !r.done; n++) r.tick()
    assert.deepEqual([r.baseline, r.result, r.drops], [before, "Keep", drops])
  }
})
test("manual swap midway through an unchanging run invalidates old turn", () => {
  const r = new Race({ autoSwap: false })
  for (let i = 0; i < 6; i++) r.tick()
  r.swap()
  r.tick()
  r.stop()
  for (let i = 0; i < 100; i++) r.tick()
  assert.equal(r.result, undefined)
  assert.equal(r.gate.size, 0)
})
const label = (text = "Next", x = 40) => ({ text, x, y: 110 })
const frame = (...labels) => ({ labels, width: 200, height: 180 })
test("sensor keeps sampling while a slow inference is in flight", async () => {
  const c = new AbortController()
  let i = 0,
    res
  const out = await run({
    capture: async () => frame(label("Next", ++i > 2 ? 80 : 40)),
    target: "Next",
    signal: c.signal,
    decide: (frames) =>
      i === 2
        ? new Promise((r) => {
            res = r
          })
        : frames.at(-1).payload.labels[0].x,
    clock: () => i * 200,
    pause: async () => {
      if (i === 4) res(40)
    },
  })
  assert.equal(out.answer, 80)
  assert.equal(out.turns, 2)
  assert.equal(out.dropped, 1)
})
test("ambiguity fails closed within the budget", async () => {
  let i = 0
  const f = frame(label(), label("Next", 80))
  assert.equal(unique(f, "Next"), null)
  await assert.rejects(
    run({
      capture: async () => {
        i++
        return f
      },
      target: "Next",
      signal: new AbortController().signal,
      clock: () => i * 50,
      pause: async () => {},
      budgetMs: 250,
      decide: () => assert.fail(),
    }),
    /Budget/,
  )
})
test("only ordered images reach local inference, and output is text", async () => {
  const c = new AbortController()
  const result = await ask({
    question: "What changed?",
    model: "example",
    signal: c.signal,
    frames: ["a", "b", "c", "d"].map((jpeg) => ({ payload: { jpeg } })),
    request: async (url, opts) => {
      assert.equal(url, "http://127.0.0.1:11434/api/chat")
      assert.equal(opts.redirect, "error")
      assert.deepEqual(JSON.parse(opts.body).messages[1].images, ["a", "c", "d"])
      return Response.json({ message: { content: "x\u001by" } })
    },
  })
  assert.equal(result, "xy")
})
for (const scenario of ["approve", "decline", "moved", "already shown", "missing", "interrupted"]) {
  test("press " + scenario + " · at most once", async () => {
    let presses = 0
    const c = new AbortController()
    const driver = async (action, ...args) => {
      if (action === "inspect") return { pid: 21 }
      if (action === "press") {
        presses++
        assert.equal(args[3], 21)
        return
      }
      if (presses) return scenario === "missing" ? frame() : frame(label("Welcome"))
      return scenario === "already shown"
        ? frame(label(), label("Welcome"))
        : frame(label("Next", scenario === "moved" ? 70 : 40))
    }
    const task = approvedPress({
      target: "Next",
      expected: "Welcome",
      at: label(),
      driver,
      confirm: async () => {
        if (scenario === "interrupted") c.abort()
        return scenario !== "decline"
      },
      signal: c.signal,
      pause: async () => {},
    })
    if (scenario === "approve") assert.equal((await task).status, "observed")
    else await assert.rejects(task)
    assert.equal(presses, ["approve", "missing"].includes(scenario) ? 1 : 0)
  })
}
