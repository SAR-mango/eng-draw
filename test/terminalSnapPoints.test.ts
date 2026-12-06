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
		if (name === "npn" || name === "pnp") {
			assert.ok(
				terminals.some((p) => near(p.x, -g) && near(p.y, 0)),
				`${name} base`
			)
			assert.ok(
				terminals.some((p) => near(p.x, g) && near(p.y, -g)) &&
					terminals.some((p) => near(p.x, g) && near(p.y, g)),
				`${name} collector/emitter`
			)
		} else {
			assert.ok(
				terminals.some((p) => near(p.x, -g) && near(p.y, 0)),
				`${name} gate`
			)
			assert.ok(
				terminals.some((p) => near(p.x, 2 * g) && near(p.y, -2 * g)) &&
					terminals.some((p) => near(p.x, 2 * g) && near(p.y, 2 * g)),
				`${name} drain/source`
			)
		}
		assert.ok(
			terminals.every(
				(p) => Math.abs(p.x / g - Math.round(p.x / g)) < 1e-9 && Math.abs(p.y / g - Math.round(p.y / g)) < 1e-9
			),
			`${name} terminals on grid`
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
