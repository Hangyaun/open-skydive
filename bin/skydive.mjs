#!/usr/bin/env node
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { fileURLToPath } from "node:url"
import { createInterface } from "node:readline/promises"
import { setTimeout as sleep } from "node:timers/promises"
import { Race } from "../docs/race.mjs"
import { approvedPress, ask, run, unique } from "./agent.mjs"

const helper = fileURLToPath(new URL("../.build/screen", import.meta.url))
const controller = new AbortController()
const signal = controller.signal
const abort = () => controller.abort()
process.once("SIGINT", abort)
const usage = [
  "Open Skydive · node bin/skydive.mjs",
  "  demo                            local moving-target simulation",
  "  file image.png                  inspect an image (macOS)",
  '  find "Settings"                  wait for one exact on-screen OCR label',
  '  ask "What changed?" model-name  query a LOCAL Ollama vision model',
  '  press "Next" "Welcome"           confirm one accessible button and check a new label',
  "Mac commands require npm run build:mac. Ctrl+C cancels pending work.",
].join("\n")
async function driver(...args) {
  try {
    const { stdout } = await promisify(execFile)(helper, args.map(String), {
      maxBuffer: 10 * 1024 * 1024,
      timeout: 60000,
      signal,
    })
    return JSON.parse(stdout)
  } catch (e) {
    if (e.code === "ENOENT") throw Error("Run npm run build:mac first")
    throw Error(e.stderr?.trim() || "Screen helper stopped")
  }
}
async function main() {
  const [mode = "demo", arg, last, ...extra] = process.argv.slice(2)
  if (mode === "demo") {
    const race = new Race()
    while (!race.done) race.tick()
    for (const e of race.log) console.log(e.at + " ms", e.text)
    console.log("Simulated ·", race.frames, "frames ·", race.turns, "turns ·", race.drops, "stale")
    if (race.result !== "Keep" || race.drops !== 1) throw Error("Unexpected replay")
    return
  }
  if (["-h", "--help"].includes(mode)) return console.log(usage)
  if (
    !["file", "find", "ask", "press"].includes(mode) ||
    !arg?.trim() ||
    extra.length ||
    (["ask", "press"].includes(mode) ? !last?.trim() : last !== undefined)
  )
    throw Error(usage)
  if (process.platform !== "darwin") throw Error("Live commands currently require macOS")
  if (mode === "file") return console.log(JSON.stringify(await driver("file", arg), null, 2))
  if (
    mode === "press" &&
    (!process.stdin.isTTY ||
      !process.stdout.isTTY ||
      arg === last ||
      /[\x00-\x1f\x7f-\x9f]/.test(arg + last))
  )
    throw Error("Press needs a TTY and two distinct, printable labels")
  const target = mode === "ask" ? null : arg
  console.error(
    mode === "ask"
      ? "Sending main-display frames to local Ollama. Switch windows within 3s."
      : "Reading main-display OCR locally in 3s. Ctrl+C to cancel.",
  )
  await sleep(3000, undefined, { signal })
  const stats = await run({
    target,
    signal,
    capture: () => driver("snapshot", ...(target ? [] : ["--jpeg"])),
    decide: (frames, signal) =>
      target ? target : ask({ question: arg, model: last, frames, signal }),
  })
  console.log("Samples:", stats.observed, "turns:", stats.turns, "discarded:", stats.dropped)
  if (!target) return console.log(stats.answer)
  const at = unique(stats.frame, target)
  if (!at) throw Error("No unique target")
  console.log(JSON.stringify(at))
  if (mode === "press") {
    const confirm = async (pid) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout })
      rl.on("SIGINT", abort)
      try {
        return (
          (await rl.question(
            "Check PID " +
              pid +
              " and the visible button. Type PRESS to press once, then switch back within 3s: ",
            { signal },
          )) === "PRESS" && (await sleep(3000, true, { signal }))
        )
      } finally {
        rl.close()
      }
    }
    console.log(await approvedPress({ target, expected: last, at, driver, confirm, signal }))
  }
}
main()
  .catch((e) => {
    console.error(signal.aborted ? "Interrupted" : e.message)
    process.exitCode = 1
  })
  .finally(abort)
