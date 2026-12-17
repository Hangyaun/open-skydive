# Open Skydive

**Your agent picked a button 900 ms ago. Is it still the right button?**

[**Play the experiment ↗**](https://hangyaun.github.io/open-skydive/) · [中文](README.zh-CN.md) · [Run locally](#try-it) · [How it works](#inside-the-loop)

Open Skydive is a small, interruptible runtime for screen agents. It keeps watching while a model thinks, drops a proposal if the target changed, and checks the screen again after a press. The browser demo and the macOS CLI share the [same scheduler](docs/stream.mjs).

[![The Keep and Delete buttons swap during inference. One controller follows its old coordinate. The other rejects it and finds Keep again.](assets/race.gif)](https://hangyaun.github.io/open-skydive/)

### Try to break it

1. Leave the delay at **900 ms**. The buttons swap at 500 ms. The old coordinate now hits **Delete**. Open Skydive discards that turn and finds **Keep** at 1,900 ms.
2. Set the delay to **300 ms**. Both finish before the swap. No extra turn.
3. Turn off auto-swap, set a long delay and swap **twice** mid-turn. The screen looks identical again. Inspect the log to see why the original plan still expired.

Both lanes use the same simulated clock, layout and delay. The baseline simply reuses a coordinate. This is a controlled example of one failure mode, with no model, real clicks or screen access. The extra turn costs another 900 ms in the default replay.

## Try it

The replay needs Node.js 20+ and no packages, API keys or permissions.

```sh
git clone https://github.com/Hangyaun/open-skydive.git
cd open-skydive
npm run demo
npm test
```

To carry the interactive demo offline, run `npm run offline` and open `.build/open-skydive-demo.html` in a browser.

### A second experiment · can “Saved” lie?

Run `npm run verify`. Both replays select **Keep** and display **Saved**. The second application silently loses the write. An [independent check](bin/verify.mjs) reopens each file, compares its SHA-256 against the planned draft and rejects the stale file.

| Injected condition | UI | File check |
| --- | --- | --- |
| Normal write | Saved | Accept |
| Lost write | Saved | Reject |

Each run leaves two real text files and JSON receipts under `.build/receipts/`. All inputs are synthetic. This validates the draft example only. Live applications need their own independent checks.

### On a Mac

Use macOS 14+ with Xcode Command Line Tools. Start with a generated test image. This builds the native helper and exercises Apple Vision OCR without capturing your desktop.

```sh
npm run check:mac
node bin/skydive.mjs file .build/fixture.png
```

For live use, allow Screen Recording for your terminal and restart it. Switch to the target window within three seconds and keep the terminal out of view. Try only disposable test content on your main display.

| Command | What happens |
| --- | --- |
| `node bin/skydive.mjs find "Settings"` | Waits for a single exact OCR match, rechecks the scene and prints its center. |
| `node bin/skydive.mjs ask "What changed?" MODEL` | Sends up to three chronological JPEGs per turn to a running Ollama server on loopback. Replace MODEL with an installed local vision model. The answer is text only. |
| `node bin/skydive.mjs press "Next" "Welcome"` | Requires Accessibility and interactive approval. Tries one button press, then looks for a newly visible label. |

For `press`, check the process and visible button before typing `PRESS`. Return to the same window within three seconds. The CLI checks label uniqueness, position, button role, title and process ID. It refuses an already visible expected label. It uses an Accessibility press, with no fallback coordinate click. A missed read-back never triggers a second press. **Ctrl+C** cancels pending work. It cannot undo an action already sent.

## Inside the loop

```text
screen → bounded frame history → stable scene → one pending turn
   ↑             ↓                                    ↓
   └── keep sampling while inference runs ──→ fresh observation
                                                 ├─ changed / late → discard
                                                 └─ current → return text or seek approval
                                                              ↓
                                                 recheck → press once → read back
```

- [TurnGate](docs/stream.mjs) holds up to eight recent observations by default. A turn takes a snapshot of that history. A new scene increments a revision even for A → B → A. A changed revision, expired ticket or missing newer observation invalidates a result.
- [The driver](bin/agent.mjs) samples during inference and takes another sample after a result arrives. The CLI waits for two consistent observations, the replay for three. The buffer need not be full. `redirect()` invalidates pending decisions and clears history. `stop()` closes the gate.
- [The macOS sensor](macos/Screen.swift) uses ScreenCaptureKit and Vision. For a named target the key includes matching text and quantized position. For questions it uses OCR and a coarse luminance grid. The key determines what the scheduler can notice.

Here is the smallest stale-turn test. Paste it into a Node ES module at the repository root.

```js
import { TurnGate } from "./docs/stream.mjs"

const gate = new TurnGate({ settle: 2 })
gate.observe("Keep:left",  { x: 20 }, 0)
gate.observe("Keep:left",  { x: 20 }, 50)
const turn = gate.begin(50)
gate.observe("Keep:right", { x: 80 }, 500)
console.log(gate.finish(turn, 950)) // stale
```

### Limits and privacy

- This is an experimental toolkit. It has no general task planner or autonomous voice interface. The native helper is a low-level component. Use the CLI for the approval flow.
- A screen change between samples, an identical replacement button or an OCR mistake can fool the checks. A noisy scene can exhaust the budget. Seeing a new label provides limited visual evidence, with no guarantee of business success. Avoid sensitive or irreversible actions.
- Live modes read the **entire main display**. The CLI keeps live frames in memory. Text printed in a terminal may persist. For `ask`, use a trusted local-only Ollama configuration and model. The server controls what it logs or forwards. Screen content can mislead models.
- Automated tests cover replay, cancellation, injected model and button drivers, and native OCR on a generated fixture. They do not establish real desktop reliability or model accuracy.

**Have a harder race?** [Contribute a synthetic replay](CONTRIBUTING.md) that defeats the current checks. Star the repo to follow new experiments.

Independent project by Hangyaun. Unaffiliated with OpenAI. [MIT](LICENSE).
