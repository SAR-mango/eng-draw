import assert from "node:assert/strict"
import { test } from "node:test"
import {
	gridStep,
	wireArrowTarget,
	tlineBarrelPath,
	tlineBodyLength,
	tlineDefaultBody,
	tlineHalfHeight,
} from "../src/scripts/utils/rfGeometry.ts"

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
	assert.deepEqual(wireArrowTarget({ x: 11, y: 31 }, [wire], 3), { x: 10, y: 30, angle: -90 })
	assert.equal(wireArrowTarget({ x: 10, y: 35 }, [wire], 3), undefined)
})
