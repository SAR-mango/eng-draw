import assert from "node:assert/strict"
import { test } from "node:test"
import { fitFreehand, interpolateSpline, splineOutline } from "../src/scripts/utils/spline.ts"

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} vs ${b}`)

test("Natural parametric cubic interpolates unevenly spaced knots with continuous first and second derivatives", () => {
	const knots = [
		{ x: -7, y: 6 },
		{ x: 0, y: 12 },
		{ x: 0, y: -5 },
		{ x: -16, y: 17 },
		{ x: 14, y: 0 },
	]
	const curve = interpolateSpline(knots)
	assert.equal(curve.length, knots.length - 1)
	for (const axis of ["x", "y"] as const) {
		let velocity = 0
		let acceleration = 0
		for (const [i, { start, a, b, end }] of curve.entries()) {
			assert.deepEqual(start, knots[i])
			assert.deepEqual(end, knots[i + 1])
			const h = Math.hypot(end.x - start.x, end.y - start.y)
			if (i) near((3 * (a[axis] - start[axis])) / h, velocity)
			near((6 * (b[axis] - 2 * a[axis] + start[axis])) / h ** 2, acceleration)
			velocity = (3 * (end[axis] - b[axis])) / h
			acceleration = (6 * (end[axis] - 2 * b[axis] + a[axis])) / h ** 2
		}
		near(acceleration, 0)
	}
})

test("The selection outline follows a curved interpolant through every knot", () => {
	const knots = [
		{ x: 0, y: 0 },
		{ x: 60, y: 60 },
		{ x: 120, y: 0 },
	]
	const outline = splineOutline(interpolateSpline(knots))
	for (const knot of knots) assert.ok(outline.includes(knot))
	assert.ok(outline.some(({ x, y }) => x > 10 && x < 40 && y > x + 5))
})

test("Overlapping preview points disappear and two distinct knots form a straight line", () => {
	const a = { x: 2, y: 3 }
	const b = { x: 11, y: 18 }
	assert.deepEqual(interpolateSpline([]), [])
	assert.deepEqual(interpolateSpline([a, a]), [])
	const line = interpolateSpline([a, a, b, b])
	assert.deepEqual(line, [{ start: a, a: { x: 5, y: 8 }, b: { x: 8, y: 13 }, end: b }])
	assert.deepEqual(splineOutline(line), [a, b])
})

test("freehand fits a dense trace with editable cubic knots and snapped endpoints", () => {
	const points = Array.from({ length: 401 }, (_, i) => ({ x: i + 2, y: 31 * Math.sin((i * Math.PI) / 100) + 3 }))
	const knots = fitFreehand(points, 10, 1)
	assert.deepEqual(knots[0], { x: 0, y: 0 })
	assert.deepEqual(knots.at(-1), { x: 400, y: 0 })
	assert.ok(knots.length < 30)
	const result = splineOutline(interpolateSpline(knots))
	for (const p of result.filter((p) => p.x > 30 && p.x < 370))
		assert.ok(Math.abs(p.y - 31 * Math.sin(((p.x - 2) * Math.PI) / 100) - 3) < 4)
})

test("freehand ignores taps, simplifies a straight stroke and retains closed loops", () => {
	const origin = { x: 0, y: 0 }
	assert.deepEqual(fitFreehand([origin, origin, { x: 1, y: 1 }], 10, 1), [])
	const stroke = Array.from({ length: 100 }, (_, i) => ({ x: 0 - i, y: 0 }))
	assert.deepEqual(fitFreehand(stroke, 10, 1), [origin, { x: -100, y: 0 }])
	const loop = Array.from({ length: 101 }, (_, i) => ({
		x: 40 * Math.cos((i * Math.PI) / 50),
		y: 40 * Math.sin((i * Math.PI) / 50),
	}))
	const knots = fitFreehand(loop, 10, 1)
	assert.ok(knots.length > 4)
	near(knots[0].x, knots.at(-1).x)
	near(knots[0].y, knots.at(-1).y)
})
