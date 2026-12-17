// The observer knows only a fixed expected digest and a path.
// It never trusts the controller's label or the application's success banner.
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { Race } from "../docs/race.mjs"

function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex")
}
function inspect(path, expected) {
  const actual = digest(readFileSync(path))
  return { expected, actual, accepted: actual === expected }
}
function save(path, draft, action, fault) {
  if (action !== "Keep") return "Deleted"
  if (!fault) writeFileSync(path, draft)
  return "Saved"
}

const root = join(".build", "receipts")
mkdirSync(root, { recursive: true })
const folder = mkdtempSync(join(root, "draft-"))
const draft = "Trip plan v2\nTake the train.\n"
const expected = digest(draft)
for (const fault of [false, true]) {
  const name = fault ? "lost-write" : "normal"
  const path = join(folder, name + ".txt")
  writeFileSync(path, "Trip plan v1\n", { flag: "wx" })
  const race = new Race()
  for (let i = 0; !race.done && i < 100; i++) race.tick()
  if (!race.done) throw Error("Replay budget exhausted")
  const banner = save(path, draft, race.result, fault)
  const outcome = inspect(path, expected)
  const receipt = { name, banner, action: race.result, turns: race.turns, ...outcome }
  writeFileSync(join(folder, name + ".json"), JSON.stringify(receipt, null, 2) + "\n")
  console.log(name, "· UI", banner, "· read-back", outcome.accepted ? "ACCEPT" : "REJECT")
  if (banner !== "Saved" || outcome.accepted !== !fault) process.exitCode = 1
}
console.log("Inspect both test files and receipts in", folder)
