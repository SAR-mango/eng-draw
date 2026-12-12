import assert from "node:assert/strict"
import { test } from "node:test"
import { defaultView, defaultZoom, userUnitsPerCm } from "../src/scripts/utils/defaultView.ts"

test("The default view puts the origin in the lower left at a readable zoom", () => {
	const view = defaultView(1134, 792)
	assert.equal(view.zoom, defaultZoom)
	const leftPx = -view.x * view.zoom
	const bottomPx = (view.y + view.height) * view.zoom
	assert.ok(leftPx > 100 && leftPx < 220, "left margin " + leftPx)
	assert.ok(bottomPx > 100 && bottomPx < 220, "bottom margin " + bottomPx)
	assert.ok(Math.abs(leftPx - 2 * userUnitsPerCm * defaultZoom) < 1)
	assert.ok(Math.abs(bottomPx - 2 * userUnitsPerCm * defaultZoom) < 1)
	assert.ok(Math.abs(view.width * view.zoom - 1134) < 1e-6)
	assert.ok(Math.abs(view.height * view.zoom - 792) < 1e-6)
})

test("A small canvas keeps the axes on screen", () => {
	const view = defaultView(200, 180)
	assert.ok(-view.x * view.zoom <= 200 * 0.45 + 0.01)
	assert.ok((view.y + view.height) * view.zoom <= 180 * 0.45 + 0.01)
	assert.ok(-view.x > 0)
	assert.ok(view.y + view.height > 0)
})
