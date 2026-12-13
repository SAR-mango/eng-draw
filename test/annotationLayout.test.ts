import assert from "node:assert/strict"
import { test } from "node:test"
import {
	annotationFrameWidth,
	annotationInkShift,
	annotationLayout,
	annotationSide,
} from "../src/scripts/utils/annotationLayout.ts"

const step = 96 / 2.54 / 8
const body = { x: 0, y: -step, x2: step * 8, y2: step, cx: 4 * step, cy: 0 }
const label = { w: step * 4, h: step * 4 }
const value = { w: step * 6, h: step * 4 }

test("A horizontal part centers the label above the body and the value below it", () => {
	const at = annotationLayout({ body, vertical: false, label, value, step })
	assert.equal(at.label.x, body.cx)
	assert.equal(at.value.x, body.cx)
	assert.ok(Math.abs(at.label.y - (body.cy - step * 3)) < 1e-6)
	assert.ok(Math.abs(at.value.y - (body.cy + step * 3)) < 1e-6)
})

test("A vertical part stacks the label over the value on a shared edge beside the body", () => {
	const at = annotationLayout({ body, vertical: true, side: 1, label, value, step })
	assert.ok(Math.abs(at.label.x - label.w / 2 - (at.value.x - value.w / 2)) < 1e-6)
	assert.ok(Math.abs(at.label.x - label.w / 2 - body.x2) < 1e-6)
	assert.ok(at.label.y < at.value.y)
	assert.ok(at.value.y - value.h / 2 - (at.label.y + label.h / 2) >= -1e-6)
	const mid = (at.label.y - label.h / 2 + at.value.y + value.h / 2) / 2
	assert.ok(Math.abs(mid - body.cy) < 1e-6)
})

test("The left side of a vertical part aligns the text edges away from the body", () => {
	const at = annotationLayout({ body, vertical: true, side: -1, label, value, step })
	assert.ok(Math.abs(at.label.x + label.w / 2 - (at.value.x + value.w / 2)) < 1e-6)
	assert.ok(Math.abs(at.label.x + label.w / 2 - body.x) < 1e-6)
})

test("A label and a value share a width whose edges sit on the snap grid", () => {
	const label = annotationFrameWidth(14.28, step)
	const value = annotationFrameWidth(19.22, step)
	const onGrid = (width: number) => Math.abs(width / step - Math.round(width / step)) < 1e-6
	assert.equal(label, value)
	assert.ok(onGrid(label))
	assert.ok(onGrid(label / 2))
	const longer = annotationFrameWidth(46, step)
	assert.ok(longer > label)
	assert.ok(onGrid(longer / 2))
	assert.equal(annotationFrameWidth(longer - 6, step), longer)
})

test("Left, center, and right alignment share one edge or the midpoint", () => {
	const box = { x: 0, y: 0, x2: 40, y2: 20, cx: 20, cy: 10 }
	const short = { x: 12, y: 4, x2: 22, y2: 14, cx: 17, cy: 9 }
	const long = { x: 6, y: 2, x2: 34, y2: 16, cx: 20, cy: 9 }
	const leftShort = annotationInkShift("left", "center", box, short)
	const leftLong = annotationInkShift("left", "center", box, long)
	assert.equal(short.x + leftShort.dx, 3)
	assert.equal(long.x + leftLong.dx, 3)
	const rightShort = annotationInkShift("right", "center", box, short)
	assert.equal(short.x2 + rightShort.dx, 37)
	const centered = annotationInkShift("center", "top", box, short)
	assert.equal(short.cx + centered.dx, box.cx)
	assert.equal(short.y + centered.dy, 3)
})

test("A lone value stays centered on the free axis", () => {
	const across = annotationLayout({ body, vertical: false, value, step })
	assert.equal(across.value.x, body.cx)
	assert.equal(across.label, undefined)
	const beside = annotationLayout({ body, vertical: true, value, step })
	assert.ok(Math.abs(beside.value.y - body.cy) < 1e-6)
	assert.ok(Math.abs(beside.value.x - value.w / 2 - body.x2) < 1e-6)
})

test("default positions snap in canvas coordinates even for asymmetric and off-grid bodies", () => {
	for (const subdivisions of [4, 8, 10]) {
		const fine = 96 / 2.54 / (2 * subdivisions)
		for (const vertical of [true, false]) {
			const result = annotationLayout({
				body: { x: 1.9, y: 6, x2: 21.3, y2: 10.2, cx: 10.3, cy: 9.75 },
				label,
				value,
				step: fine,
				vertical,
			})
			for (const { x, y } of [result.label, result.value]) {
				for (const v of [x, y]) assert.ok(Math.abs(v / fine - Math.round(v / fine)) < 1e-6)
			}
		}
	}
})

test("a dragged column faces its part and remains centered over a horizontal body", () => {
	assert.equal(annotationSide(-4 * step, 2 * step, true, step), -1)
	assert.equal(annotationSide(step, 2 * step, true, step), 0)
	assert.equal(annotationSide(step, 2 * step, false, step), 1)
})

test("inductor arches and capacitor plates determine the bottom clearance", () => {
	for (const [y2, expected] of [
		[0, 2],
		[step, 3],
		[1.6 * step, 4],
	]) {
		const at = annotationLayout({ body: { ...body, y2 }, label, value, step, vertical: false })
		assert.equal(at.value.y, expected * step)
	}
})
