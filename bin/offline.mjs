// Bundle our static demo without a bundler or remote dependencies.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs"
const read = (name) => readFileSync(new URL("../docs/" + name, import.meta.url), "utf8")
const js = ["stream.mjs", "race.mjs", "app.mjs"]
  .map((name) =>
    read(name)
      .replace(/^import .*$/gm, "")
      .replace(/^export class /gm, "class "),
  )
  .join("\n")
const icon = "data:image/svg+xml;base64," + Buffer.from(read("mark.svg")).toString("base64")
const html = read("index.html")
  .replaceAll("mark.svg", icon)
  .replace('href="./"', 'href="?"')
  .replace(
    '<link rel="stylesheet" href="style.css" />',
    () => "<style>" + read("style.css") + "</style>",
  )
  .replace(
    '<script type="module" src="app.mjs"></script>',
    () => '<script type="module">' + js + "</script>",
  )
if (/<(?:script|img) [^>]*src="(?!data:)|<link rel="stylesheet"/.test(html)) {
  throw Error("Unexpected external asset")
}
const out = new URL("../.build/", import.meta.url)
mkdirSync(out, { recursive: true })
writeFileSync(new URL("open-skydive-demo.html", out), html)
