import assert from "node:assert/strict"
import { test } from "node:test"
import { terminalSnapPoints } from "../src/scripts/utils/terminalSnapPoints.ts"
import { symbolTemplate } from "../src/scripts/utils/symbolTemplates.ts"

test("transistor snapping prefers the three external lead ends over internal junctions", () => {
	for (const name of ["npn", "pnp", "nmos", "pmos"]) {
		const points = symbolTemplate(name)!.components.flatMap((w) => w.points)
		const terminals = terminalSnapPoints(points)
		assert.equal(terminals.length, 3, name)
		assert.ok(
			terminals.every((p) => Math.abs(p.x) >= 14 || Math.abs(p.y) >= 18),
			name
		)
		assert.equal(points.length, symbolTemplate(name)!.components.flatMap((w) => w.points).length)
	}
})
test("closed groups and empty groups retain usable snapping fallbacks", () => {
	assert.deepEqual(terminalSnapPoints([]), [])
	const closed = [
		{ x: 0, y: 0 },
		{ x: 1, y: 1 },
		{ x: 0, y: 0 },
		{ x: 1, y: 1 },
	]
	assert.deepEqual(terminalSnapPoints(closed), closed)
})
