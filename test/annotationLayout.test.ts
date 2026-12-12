import assert from "node:assert/strict"
import { test } from "node:test"
import { annotationFrameWidth, annotationLayout } from "../src/scripts/utils/annotationLayout.ts"

const step = 96 / 2.54 / 8
const body = { x: 0, y: -8, x2: 36, y2: 8, cx: 18, cy: 0 }
const label = { w: 16, h: 14 }
const value = { w: 28, h: 14 }

test("A horizontal part centers the label above the body and the value below it", () => {
	const at = annotationLayout({ body, vertical: false, label, value, step })
	assert.equal(at.label.x, body.cx)
	assert.equal(at.value.x, body.cx)
	assert.ok(at.label.y + label.h / 2 <= body.y - step)
	assert.ok(at.value.y - value.h / 2 >= body.y2 + step)
	assert.ok(Math.abs(at.label.y + label.h / 2 - (body.y - step * 2)) < 1e-6)
	assert.ok(Math.abs(at.value.y - value.h / 2 - (body.y2 + step * 2)) < 1e-6)
})

test("A vertical part stacks the label over the value on a shared edge beside the body", () => {
	const at = annotationLayout({ body, vertical: true, side: 1, label, value, step })
	assert.ok(Math.abs(at.label.x - label.w / 2 - (at.value.x - value.w / 2)) < 1e-6)
	assert.ok(at.label.x - label.w / 2 >= body.x2 + step)
	assert.ok(at.label.y < at.value.y)
	assert.ok(at.value.y - value.h / 2 - (at.label.y + label.h / 2) >= step - 1e-6)
	const mid = (at.label.y - label.h / 2 + at.value.y + value.h / 2) / 2
	assert.ok(Math.abs(mid - body.cy) < 1e-6)
})

test("The left side of a vertical part aligns the text edges away from the body", () => {
	const at = annotationLayout({ body, vertical: true, side: -1, label, value, step })
	assert.ok(Math.abs(at.label.x + label.w / 2 - (at.value.x + value.w / 2)) < 1e-6)
	assert.ok(at.label.x + label.w / 2 <= body.x - step)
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

test("A lone value stays centered on the free axis", () => {
	const across = annotationLayout({ body, vertical: false, value, step })
	assert.equal(across.value.x, body.cx)
	assert.equal(across.label, undefined)
	const beside = annotationLayout({ body, vertical: true, value, step })
	assert.ok(Math.abs(beside.value.y - body.cy) < 1e-6)
	assert.ok(beside.value.x - value.w / 2 >= body.x2 + step)
})
