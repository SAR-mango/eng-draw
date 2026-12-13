import assert from "node:assert/strict"
import { test } from "node:test"
import { terminalSnapPoints } from "../src/scripts/utils/terminalSnapPoints.ts"
import { symbolTemplate } from "../src/scripts/utils/symbolTemplates.ts"

test("transistor snapping prefers the three external lead ends over internal junctions", () => {
	for (const name of ["npn", "pnp", "nmos", "pmos"]) {
		const points = symbolTemplate(name)!.components.flatMap((w) => [w.points[0], w.points.at(-1)!])
		const terminals = terminalSnapPoints(points)
		assert.equal(terminals.length, 3, name)
		const g = 96 / 2.54 / 4
		const gateX = -g
		const right = name === "npn" || name === "pnp" ? g : 2 * g
		const near = (value: number, expected: number) => Math.abs(value - expected) < 1e-9
		assert.ok(
			terminals.some((p) => near(p.x, gateX) && near(p.y, 0)),
			`${name} base/gate`
		)
		assert.ok(
			terminals.some((p) => near(p.x, right) && near(p.y, -2 * g)) &&
				terminals.some((p) => near(p.x, right) && near(p.y, 2 * g)),
			`${name} collector/emitter or drain/source`
		)
		assert.ok(
			terminals.every(
				(p) => Math.abs(p.x / g - Math.round(p.x / g)) < 1e-9 && Math.abs(p.y / g - Math.round(p.y / g)) < 1e-9
			),
			`${name} terminals on the grid after placement`
		)
		assert.equal(points.length, symbolTemplate(name)!.components.length * 2)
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
