import { TurnGate } from "./stream.mjs"

// A deterministic moving-target experiment. A "click" evaluates a value only.
// Both controllers receive the same clock, layout, goal and model delay.
export class Race {
  constructor({ latency = 900, autoSwap = true } = {}) {
    this.gate = new TurnGate({ capacity: 8, settle: 3, cooldownMs: 0, ttlMs: 4000 })
    this.latency = latency
    this.autoSwap = autoSwap
    this.time = -50
    this.layout = ["Keep", "Delete"]
    this.goal = "Keep"
    this.frames = 0
    this.turns = 0
    this.drops = 0
    this.log = []
    this.done = false
  }
  event(kind, text) {
    this.log.push({ at: Math.max(0, this.time), kind, text })
  }
  swap() {
    if (this.done) return
    this.layout.reverse()
    this.event("change", "Buttons swapped")
    this.observe()
  }
  observe() {
    this.gate.observe(this.layout.join("|"), this.layout.indexOf(this.goal), this.time)
    this.frames++
  }
  stop() {
    if (this.done) return
    this.gate.stop()
    this.done = true
    this.event("stop", "Stopped · pending action cancelled")
    this.flight = null
  }
  tick() {
    if (this.done) return
    this.time += 50
    if (this.time === 0) this.event("start", "Goal · Keep the draft")
    if (this.autoSwap && this.time === 500) this.swap()
    else this.observe()
    if (this.flight && this.time >= this.flight.due) {
      const { ticket, slot } = this.flight
      const outcome = this.gate.finish(ticket, this.time)
      if (!this.baseline) {
        this.baseline = this.layout[slot]
        this.event("baseline", "One snapshot → " + this.baseline)
      }
      if (outcome === "current") {
        this.result = this.layout[slot]
        this.event(this.result === this.goal ? "pass" : "fail", "Read-back → " + this.result)
        this.done = true
        this.gate.stop()
      } else {
        this.drops++
        this.event("drop", "Dropped " + outcome + " turn #" + ticket.id)
      }
      this.flight = null
    }
    if (!this.done && !this.flight) {
      const ticket = this.gate.begin(this.time)
      if (ticket) {
        this.turns++
        this.flight = { ticket, slot: ticket.frames.at(-1).payload, due: this.time + this.latency }
        this.firstSlot ??= this.flight.slot
        this.event(
          "infer",
          "Turn #" + ticket.id + " · " + (this.flight.slot ? "right" : "left") + " button",
        )
      }
    }
  }
}
