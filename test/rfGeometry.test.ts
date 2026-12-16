import assert from "node:assert/strict"
import { test } from "node:test"
import {
	fixedPinHalfSpan,
	gridStep,
	wireArrowTarget,
	tlineBarrelPath,
	tlineBodyLength,
	tlineDefaultBody,
	tlineHalfHeight,
} from "../src/scripts/utils/rfGeometry.ts"

test("fixed leads reach the first standard grid point at least one step beyond the body", () => {
	for (const radius of [0.2, 0.52, 0.675, 1, 1 + 1e-12, 1.175, 1.5, 1.75, 2, 2.01, 8.25]) {
		const steps = fixedPinHalfSpan(radius * gridStep) / gridStep
		assert.ok(Math.abs(steps - Math.round(steps)) < 1e-9)
		assert.ok(steps - radius >= 1 - 1e-9 && steps - radius < 2)
	}
})

test("a stretched t-line keeps stub width and end leads", () => {
	assert.equal(tlineHalfHeight, 0.4 * gridStep)
	assert.equal(tlineDefaultBody, 3 * gridStep)
	assert.ok(tlineBarrelPath(tlineDefaultBody).includes(` ${tlineHalfHeight}`))
	const long = 8 * gridStep
	assert.equal(tlineBodyLength(long), long - 2 * gridStep)
	assert.ok(tlineBodyLength(gridStep) >= 4 * tlineHalfHeight)
})

test("current arrows follow the closest drawn segment and stop at its endpoints", () => {
	const wire = [
		{ x: 0, y: 0 },
		{ x: 0, y: 0 },
		{ x: 10, y: 10 },
		{ x: 10, y: 30 },
	]
	assert.deepEqual(wireArrowTarget({ x: 4, y: 6 }, [wire], 3), { x: 5, y: 5, angle: -45 })
	assert.deepEqual(wireArrowTarget({ x: 11, y: 31 }, [wire], 3), { x: 10, y: 30, angle: 90 })
	assert.equal(wireArrowTarget({ x: 10, y: 35 }, [wire], 3), undefined)
})
