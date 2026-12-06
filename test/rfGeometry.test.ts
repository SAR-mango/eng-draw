import assert from "node:assert/strict"
import { test } from "node:test"
import { gridStep, tlineBarrelPath, tlineBodyLength, tlineHalfHeight } from "../src/scripts/utils/rfGeometry.ts"

test("a stretched t-line keeps stub width and end leads", () => {
	assert.ok(tlineHalfHeight < 7)
	assert.ok(tlineBarrelPath(4 * gridStep).includes(` ${tlineHalfHeight}`))
	const long = 8 * gridStep
	assert.equal(tlineBodyLength(long), long - 2 * gridStep)
	assert.ok(tlineBodyLength(gridStep) >= 4 * tlineHalfHeight)
})
