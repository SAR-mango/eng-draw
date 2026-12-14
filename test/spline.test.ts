import assert from "node:assert/strict"
import { test } from "node:test"
import {
	arcBend,
	arcSegments,
	bendRatio,
	outwardTangent,
	straightenTip,
	trimTip,
	freehandSegments,
	fitFreehand,
	interpolateSpline,
	splineOutline,
} from "../src/scripts/utils/spline.ts"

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
	const result = splineOutline(freehandSegments(knots))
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

test("arc handle defines a circular sweep on either side of an oblique chord", () => {
	const start = { x: -45, y: 10 },
		end = { x: 35, y: 70 }
	for (const ratio of [-1, -0.5, -0.15, 0.01, 0.25, 0.5, 1]) {
		const mid = arcBend(start, end, ratio)
		near(bendRatio(start, mid, end), ratio)
		const curve = arcSegments(start, mid, end)
		const crown = curve[curve.length / 2].start
		near(crown.x, mid.x)
		near(crown.y, mid.y)
		const center = arcBend(start, end, ratio / 2 - 1 / (8 * ratio))
		const radius = Math.hypot(start.x - center.x, start.y - center.y)
		for (const p of splineOutline(curve))
			assert.ok(Math.abs(Math.hypot(p.x - center.x, p.y - center.y) - radius) < 0.001)
	}
	assert.equal(arcSegments(start, arcBend(start, end, 0), end).length, 1)
	assert.deepEqual(arcSegments(start, start, start), [])
})

test("arrow direction follows the stroke into the tip, not a short hook", () => {
	const start = { x: 0, y: 0 }
	const end = { x: 120, y: 0 }
	const arc = arcSegments(start, arcBend(start, end, 0.25), end)
	const last = arc.at(-1)!
	const expected = {
		x: last.end.x - last.b.x,
		y: last.end.y - last.b.y,
	}
	const endDir = outwardTangent(arc, false, 0)
	const scale = Math.hypot(expected.x, expected.y)
	assert.ok(Math.abs(endDir.x - expected.x / scale) < 1e-3)
	assert.ok(Math.abs(endDir.y - expected.y / scale) < 1e-3)
	const hooked = [
		{ start: { x: 0, y: 0 }, a: { x: 30, y: 0 }, b: { x: 60, y: 0 }, end: { x: 90, y: 0 } },
		{ start: { x: 90, y: 0 }, a: { x: 96, y: 2 }, b: { x: 102, y: 14 }, end: { x: 108, y: 22 } },
	]
	const tip = outwardTangent(hooked, false, 0)
	const approach = outwardTangent(hooked, false, 36)
	assert.ok(tip.y > 0.45, "the hook itself points downward")
	assert.ok(approach.x > 0.92 && Math.abs(approach.y) < 0.25, "the stroke behind the hook is horizontal")
	const painted = hooked.map((seg) => ({
		start: { ...seg.start },
		a: { ...seg.a },
		b: { ...seg.b },
		end: { ...seg.end },
	}))
	straightenTip(painted, false, 36, approach)
	const joined = painted.at(-1)!
	assert.deepEqual(joined.end, hooked.at(-1)!.end)
	const arrival = { x: joined.end.x - joined.b.x, y: joined.end.y - joined.b.y }
	const align = (arrival.x * approach.x + arrival.y * approach.y) / Math.hypot(arrival.x, arrival.y)
	assert.ok(align > 0.99)
})

test("trimming arrowheads leaves the original handles and the untrimmed side intact", () => {
	const start = { x: 1, y: 4 },
		end = { x: 41, y: 50 }
	const original = arcSegments(start, arcBend(start, end), end)
	const painted = original.slice()
	trimTip(painted, 3, true)
	trimTip(painted, 5, false)
	near(original[0].start.x, start.x)
	near(original.at(-1).end.y, end.y)
	assert.ok(Math.abs(Math.hypot(painted[0].start.x - start.x, painted[0].start.y - start.y) - 3) < 0.001)
	assert.ok(Math.abs(Math.hypot(painted.at(-1).end.x - end.x, painted.at(-1).end.y - end.y) - 5) < 0.001)
})

test("freehand preview preserves unsnapped ends and rejects alternating noise without losing a bend", () => {
	const trace = Array.from({ length: 501 }, (_, i) => ({
		x: i + 0.31,
		y: 5 + 15 * Math.sin(i / 35) + (i % 2 ? 1 : -1),
	}))
	const points = fitFreehand(trace, 0, 1)
	assert.deepEqual(points[0], trace[0])
	assert.deepEqual(points.at(-1), trace.at(-1))
	const curve = freehandSegments(points)
	for (const p of splineOutline(curve).filter((p) => p.x > 30 && p.x < 470))
		assert.ok(Math.abs(p.y - 5 - 15 * Math.sin((p.x - 0.31) / 35)) < 0.65)
	for (let i = 1; i < curve.length; i++)
		for (const axis of ["x", "y"] as const)
			near(curve[i].a[axis] - curve[i].start[axis], curve[i - 1].end[axis] - curve[i - 1].b[axis])
})

test("windowed sinc smoothing is independent of pointer event density and bounded on long strokes", () => {
	const points = [
		{ x: 1, y: 1 },
		{ x: 1, y: 100 },
		{ x: 10, y: 100 },
		{ x: 10, y: -100 },
		{ x: 5, y: -110 },
	]
	const dense = points.flatMap((p, i) =>
		Array.from({ length: 10 }, (_, j) => ({
			x: p.x + ((points[i + 1] ?? p).x * j) / 10 - (p.x * j) / 10,
			y: p.y + ((points[i + 1] ?? p).y * j) / 10 - (p.y * j) / 10,
		}))
	)
	const a = fitFreehand(points, 0, 1),
		b = fitFreehand(dense, 0, 1)
	assert.equal(a.length, b.length)
	a.forEach((p, i) => {
		near(p.x, b[i].x)
		near(p.y, b[i].y)
	})
	const long = fitFreehand(
		Array.from({ length: 10001 }, (_, i) => ({ x: i * 10, y: Math.sin(i / 6) * 30 })),
		5,
		1
	)
	assert.ok(long.length <= 4097 && long.every((p) => Number.isFinite(p.x + p.y)))
})
