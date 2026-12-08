import assert from "node:assert/strict"
import { test } from "node:test"
import {
	gridStep,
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
