#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
sh macos/build.sh
swift macos/Fixture.swift
.build/screen file .build/fixture.png --jpeg > .build/fixture.json
node --input-type=module <<'JS'
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
const f = JSON.parse(readFileSync(".build/fixture.json"))
assert.equal(f.width,720)
assert.equal(f.height,320)
assert.ok(f.labels.some(x=>x.text==="Keep draft" && Math.abs(x.x-360)<40 && Math.abs(x.y-160)<40))
assert.equal(f.thumb.length,144)
assert.ok(f.jpeg.length>10)
console.log("Synthetic OCR and coordinate check passed.")
JS
