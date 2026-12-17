import { Race } from "./race.mjs"
const get = (id) => document.getElementById(id)
const zh = new URLSearchParams(location.search).get("lang") === "zh"
const tr = (en, cn) => (zh ? cn : en)
if (zh) {
  document.documentElement.lang = "zh-CN"
  get("lang").href = "?lang=en"
  get("source").href = "https://github.com/Hangyaun/open-skydive/blob/main/README.zh-CN.md"
  const copy = {
    lang: "English",
    tag: "交互实验　/　01",
    title: "模型还在想，按钮换位了。",
    lead: "目标是保留草稿。试着在模型思考时交换两个按钮的位置。",
    start: "↻　重新演示",
    objective: "目标",
    goal: "保留草稿",
    onceHead: "单帧方案",
    bufferTitle: "帧缓冲",
    delay: "模拟推理延迟",
    sw: "500 ms 时换位",
    flip: "立即换位",
    stop: "停止",
    trail: "查看本次事件记录",
    how: "试试更短的延迟",
    tip: "调到 400 ms 以下再重播，两边都能在换位前完成。也可以在较长的推理中手动换位两次。",
    scope: "本机模拟",
    limits: "两边共享同一时钟和合成界面。没有调用模型、捕获屏幕或实际点击。用四分之一速度播放。",
    foot: "独立项目 · MIT",
    source: "Mac 使用指南 ↗",
  }
  Object.entries(copy).forEach(([id, v]) => (get(id).textContent = v))
}
const pointer =
  '<svg class="pointer" aria-hidden="true" viewBox="0 0 30 35"><path d="M3 3L26 20L16 21L11 31Z" fill="currentColor" stroke="white" stroke-width="2.2" stroke-linejoin="round"/></svg>'
const label = (k) => (k === "Keep" ? tr("Keep", "保留") : tr("Delete", "删除"))
for (const node of document.querySelectorAll(".desktop")) {
  node.innerHTML =
    '<div class="dialog"><div class="draft">' +
    tr("Close this draft?", "关闭草稿？") +
    '</div><div class="opts"><div class="opt"></div><div class="opt"></div></div></div>'
}
let race,
  timer,
  samples = []
const format = (n) => Math.max(0, n).toString().padStart(4, "0") + " ms"
function lane(id, outcome) {
  const el = get(id),
    s = el.querySelector(".status")
  const slot = outcome
    ? race.layout.indexOf(outcome)
    : id === "once"
      ? race.firstSlot
      : race.flight?.slot
  el.querySelectorAll(".opt").forEach((o, i) => {
    const key = race.layout[i]
    o.dataset.key = key
    o.classList.toggle("chosen", !!outcome && i === slot)
    o.innerHTML = label(key) + (i === slot && race.turns && (!race.done || outcome) ? pointer : "")
  })
  s.className = "status"
  if (outcome) {
    s.classList.add(outcome === "Keep" ? "ok" : "bad")
    s.textContent =
      outcome === "Keep"
        ? tr("✓ Kept the draft", "✓ 已保留草稿")
        : tr("× Clicked Delete", "× 错点了删除")
  } else if (race.done) s.textContent = tr("Stopped", "已停止")
  else if (!race.turns) s.textContent = tr("Waiting for a stable scene…", "等待稳定画面…")
  else if (id === "once")
    s.textContent = race.firstSlot
      ? tr("Thinking · right slot", "推理中 · 右侧坐标")
      : tr("Thinking · left slot", "推理中 · 左侧坐标")
  else if (race.flight?.ticket.revision !== race.gate.revision && race.flight)
    s.textContent = tr("UI changed · stale plan", "界面已改变 · 计划过期")
  else if (race.drops)
    s.textContent = tr("Stale plan dropped · replanning", "旧计划已丢弃 · 重新定位")
  else s.textContent = tr("Thinking · watching for changes", "推理中 · 持续观察")
}
function render() {
  lane("once", race.baseline)
  lane("live", race.result)
  get("elapsed").textContent = format(race.time)
  get("stats").textContent =
    race.frames +
    tr(" frames  /  ", " 帧　/　") +
    race.turns +
    tr(" turns  /  ", " 轮　/　") +
    race.drops +
    tr(" dropped", " 次丢弃")
  get("frames").innerHTML = Array.from({ length: 8 }, (_, i) => {
    const k = samples[i + samples.length - 8]
    return '<i class="' + (!k ? "" : k === samples.at(-1) ? "on" : "old") + '"></i>'
  }).join("")
  get("stop").disabled = get("flip").disabled = race.done
  get("events").textContent = race.log.map((e) => format(e.at) + "    " + e.text).join("\n")
  const msg = race.done
    ? !race.result
      ? tr("Stopped. Replay to start a new run.", "已停止。点重播开始新一轮。")
      : race.baseline !== race.result
        ? tr(
            "Same goal, different outcome. The old coordinate pointed at Delete.",
            "同一目标，两种结果。旧坐标已经指向删除。",
          )
        : race.drops
          ? tr(
              "Both succeeded. Only the guarded lane discarded the old plan.",
              "两边都成功，只有右侧方案作废了旧计划。",
            )
          : tr(
              "Both succeeded. Try a longer delay or swap during inference.",
              "两边都成功。试着增加延迟或在推理时换位。",
            )
    : tr("Change the layout mid-turn or press Stop to cancel.", "在推理中换位，或按停止取消。")
  get("readback").textContent = msg
  if (race.done) clearInterval(timer)
}
function note() {
  if (race.done) return
  samples.push(race.gate.revision)
  samples = samples.slice(-8)
}
function start() {
  clearInterval(timer)
  race?.stop()
  race = new Race({ latency: Number(get("latency").value), autoSwap: get("auto").checked })
  samples = []
  const step = () => {
    race.tick()
    note()
    render()
  }
  step()
  timer = setInterval(step, 200)
}
get("start").onclick = start
get("flip").onclick = () => {
  race.swap()
  note()
  render()
}
function stop() {
  race.stop()
  render()
}
get("stop").onclick = stop
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") stop()
})
get("latency").oninput = () => {
  get("ms").value = get("latency").value + " ms"
}
get("latency").onchange = start
get("auto").onchange = start
if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
  race = new Race()
  while (!race.done) {
    race.tick()
    note()
  }
  render()
} else start()
