// This is the same scheduler in the CLI and the interactive demo.
// Keys are supplied by a sensor. Equal keys must mean equivalent action targets.
export class TurnGate {
  #frames = []
  #revision = 0
  #stable = 0
  #ticket = null
  #lastTime = -Infinity
  #used = false
  #closed = false
  #started = -Infinity
  #epoch = 0
  constructor({ capacity = 8, settle = 2, cooldownMs = 100, ttlMs = 5000 } = {}) {
    if (
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      !Number.isInteger(settle) ||
      settle < 1 ||
      settle > capacity ||
      !Number.isFinite(cooldownMs) ||
      cooldownMs < 0 ||
      !Number.isFinite(ttlMs) ||
      ttlMs <= 0
    )
      throw new RangeError("Invalid buffer, settling or time limits")
    Object.defineProperties(this, {
      capacity: { value: capacity },
      settle: { value: settle },
      cooldownMs: { value: cooldownMs },
      ttlMs: { value: ttlMs },
    })
  }
  get size() {
    return this.#frames.length
  }
  get revision() {
    return this.#revision
  }
  get stopped() {
    return this.#closed
  }
  get activity() {
    return this.#ticket
      ? "thinking"
      : this.#closed
        ? "stopped"
        : this.#used
          ? "observing"
          : "settling"
  }
  #tick(now) {
    if (!Number.isFinite(now) || now < this.#lastTime) throw new RangeError("Use a monotonic clock")
    this.#lastTime = now
  }
  observe(key, payload, now) {
    if (this.#closed) return
    if (typeof key !== "string" || !key.length) throw new TypeError("Frame key required")
    this.#tick(now)
    if (key !== this.#frames.at(-1)?.key) {
      this.#revision++
      this.#stable = 0
      this.#used = false
    }
    this.#stable++
    this.#frames.push(Object.freeze({ key, payload, at: now, revision: this.#revision }))
    if (this.#frames.length > this.capacity) this.#frames.shift()
    return this.#revision
  }
  // Pull one inference at a time. Frames can still arrive during inference.
  begin(now) {
    this.#tick(now)
    if (
      this.#closed ||
      this.#ticket ||
      this.#used ||
      this.#stable < this.settle ||
      now - this.#started < this.cooldownMs ||
      now - this.#frames.at(-1).at > this.ttlMs
    )
      return null
    this.#used = true
    this.#started = now
    this.#ticket = Object.freeze({
      id: ++this.#epoch,
      revision: this.#revision,
      at: now,
      frames: Object.freeze([...this.#frames]),
    })
    return this.#ticket
  }
  // Must be called after a fresh observation. A result is consumable once.
  finish(ticket, now) {
    this.#tick(now)
    if (this.#closed) return "stopped"
    if (!ticket || ticket !== this.#ticket) return "cancelled"
    this.#ticket = null
    if (ticket.revision !== this.#revision) return "stale"
    if (now - ticket.at > this.ttlMs || this.#frames.at(-1).at <= ticket.at) {
      this.#used = false
      return "expired"
    }
    return "current"
  }
  redirect() {
    if (this.#closed) return
    this.#ticket = null
    this.#frames = []
    this.#stable = 0
    this.#used = false
    this.#started = -Infinity
    this.#revision++
  }
  stop() {
    this.redirect()
    this.#closed = true
  }
}
