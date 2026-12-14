import assert from "node:assert/strict"
import { test } from "node:test"
import { defaultView, defaultZoom, gridZoom, userUnitsPerCm } from "../src/scripts/utils/defaultView.ts"

test("The default view puts the origin in the lower left at a readable zoom", () => {
	const view = defaultView(1134, 792)
	assert.equal(view.zoom, defaultZoom)
	const leftPx = -view.x * view.zoom
	const bottomPx = (view.y + view.height) * view.zoom
	assert.ok(leftPx > 100 && leftPx < 220, "left margin " + leftPx)
	assert.ok(bottomPx > 20 && bottomPx < 80, "bottom margin " + bottomPx)
	assert.ok(Math.abs(leftPx - 2 * userUnitsPerCm * defaultZoom) < 1)
	assert.ok(Math.abs(bottomPx - 0.5 * userUnitsPerCm * defaultZoom) < 1)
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

test("Zoom uses whole pixels per minor grid step, including fit and saved levels", () => {
	assert.equal((defaultZoom * userUnitsPerCm) / 4, 20)
	for (const count of [4, 8, 10]) {
		const step = userUnitsPerCm / count
		for (const requested of [0.25, 1.125, 2.15, 3.36, 10]) {
			const zoom = gridZoom(requested, count)
			assert.ok(zoom >= 0.25 && zoom <= 10)
			assert.ok(Math.abs(zoom * step - Math.round(zoom * step)) < 1e-8)
			assert.equal(gridZoom(zoom, count), zoom)
			if (requested > 1) assert.ok(gridZoom(requested, count, true) <= requested)
		}
	}
})
