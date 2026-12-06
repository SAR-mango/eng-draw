import assert from "node:assert/strict"
import { test } from "node:test"
import { terminalSnapPoints } from "../src/scripts/utils/terminalSnapPoints.ts"
import { symbolTemplate } from "../src/scripts/utils/symbolTemplates.ts"

test("transistor snapping prefers the three external lead ends over internal junctions", () => {
	for (const name of ["npn", "pnp", "nmos", "pmos"]) {
		const points = symbolTemplate(name)!.components.flatMap((w) => w.points)
		const terminals = terminalSnapPoints(points)
		assert.equal(terminals.length, 3, name)
		const g = 96 / 2.54 / 4
		const near = (value: number, expected: number) => Math.abs(value - expected) < 1e-9
		assert.ok(
			terminals.some((p) => near(p.x, -1.5 * g) && near(p.y, 0)),
			`${name} base/gate`
		)
		assert.ok(
			terminals.some((p) => near(p.x, 1.5 * g) && near(p.y, -1.5 * g)) &&
				terminals.some((p) => near(p.x, 1.5 * g) && near(p.y, 1.5 * g)),
			`${name} collector/emitter or drain/source`
		)
		assert.ok(
			terminals.every(
				(p) =>
					Math.abs((p.x / g) * 2 - Math.round((p.x / g) * 2)) < 1e-9 &&
					Math.abs((p.y / g) * 2 - Math.round((p.y / g) * 2)) < 1e-9
			),
			`${name} terminals on the half-grid of a 3-square body`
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
