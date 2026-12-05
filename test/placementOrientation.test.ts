import assert from "node:assert/strict"
import { test } from "node:test"
import { reverseInitialArtwork } from "../src/scripts/utils/placementOrientation.ts"
test("horizontal placement artwork faces right independently of the first lead", () => {
	for (const voltage of [false, true]) {
		assert.equal(reverseInitialArtwork(100, 0, voltage), false)
		assert.equal(reverseInitialArtwork(-100, 0, voltage), true)
	}
})
test("vertical bumps face left and arrows face up, with voltage positive at top", () => {
	assert.equal(reverseInitialArtwork(0, -100), false)
	assert.equal(reverseInitialArtwork(0, 100), true)
	assert.equal(reverseInitialArtwork(0, -100, true), true)
	assert.equal(reverseInitialArtwork(0, 100, true), false)
})
