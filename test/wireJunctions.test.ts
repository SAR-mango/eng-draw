import { test } from "node:test"
import assert from "node:assert/strict"
import { isJunction } from "../src/scripts/utils/wireJunctions.ts"

const mid = { x: 0, y: 0 }
const left = { x: -10, y: 0 },
	right = { x: 10, y: 0 },
	up = { x: 0, y: -10 },
	down = { x: 0, y: 10 }
const run = (...points: (typeof mid)[]) => ({ points, clicks: points })
test("a third endpoint or a deliberate tap creates a junction", () => {
	assert.ok(isJunction(mid, [run(left, mid), run(right, mid), run(mid, up)]))
	assert.ok(isJunction(mid, [run(left, right), run(mid, up)]))
	assert.ok(isJunction(mid, [run({ x: -7, y: -7 }, { x: 7, y: 7 }), run(up, mid)]))
	assert.ok(isJunction(mid, [run(left, mid, right), run(up, down)]))
})
test("crossings, overlaps, bends and continuations stay dot-free", () => {
	assert.ok(!isJunction(mid, [run(left, right), run(up, down)]))
	assert.ok(!isJunction(mid, [run(left, right), run(mid, right)]))
	assert.ok(!isJunction(mid, [run(left, mid), run(mid, up)]))
	assert.ok(!isJunction(mid, [run(left, mid), run(mid, right)]))
	assert.ok(
		!isJunction(mid, [{ points: [left, mid, up], clicks: [left, up] }, run({ x: -7, y: -7 }, { x: 7, y: 7 })])
	)
})
