import assert from "node:assert/strict"
import { test } from "node:test"
import {
	applyWireNodeDragPlan,
	contactOutline,
	ConnectionContacts,
	jogFraction,
	jogRoute,
	keepStraightEndsStraight,
	planPathNodeDrag,
	planWireNodeDrag,
	pointTouchesOutline,
	routeKeepingEndAxes,
	wireBendPoints,
	wireEndLegAxis,
	XY,
} from "../src/scripts/snapDrag/connectedNodeMath.ts"

function nodes(anchors: XY[]): ConnectionContacts {
	return { anchors, touchPoints: [], outlines: [] }
}

/** A 100 by 60 rectangle at the origin drawn with a 2px stroke (center line 1px inside the edge). */
function rectangleStroke(): ConnectionContacts {
	const outline = contactOutline(
		[
			{ x: 1, y: 1 },
			{ x: 99, y: 1 },
			{ x: 99, y: 59 },
			{ x: 1, y: 59 },
		],
		true,
		1
	)
	return { anchors: [], touchPoints: [], outlines: [outline] }
}

test("path drag moves only reference points that sit on an anchor", () => {
	const plan = planPathNodeDrag(
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		],
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		],
		nodes([{ x: 100, y: 0 }])
	)
	assert.deepEqual(plan, { type: "points", indices: [1] })
})

test("a body pin that is not a reference point moves the whole path object", () => {
	const plan = planPathNodeDrag(
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		],
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 50, y: 0 },
		],
		nodes([{ x: 50, y: 0 }])
	)
	assert.deepEqual(plan, { type: "rigid" })
})

test("points farther than the connection tolerance are not connected", () => {
	const plan = planPathNodeDrag(
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		],
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		],
		nodes([{ x: 101, y: 0 }])
	)
	assert.equal(plan, null)
})

test("horizontal-then-vertical elbow moves by shifting the two corner axes", () => {
	const points = [
		{ x: 0, y: 0 },
		{ x: 100, y: 40 },
	]
	assert.deepEqual(wireBendPoints(points, ["hv"]), [{ x: 100, y: 0 }])
	const plan = planWireNodeDrag(points, ["hv"], nodes([{ x: 100, y: 0 }]))
	assert.ok(plan)
	const moved = applyWireNodeDragPlan(points, plan, { x: 10, y: 5 })
	assert.deepEqual(moved, [
		{ x: 0, y: 5 },
		{ x: 110, y: 40 },
	])
	assert.deepEqual(wireBendPoints(moved, ["hv"]), [{ x: 110, y: 5 }])
})

test("vertical-then-horizontal elbow follows the same delta", () => {
	const points = [
		{ x: 0, y: 0 },
		{ x: 100, y: 40 },
	]
	const plan = planWireNodeDrag(points, ["vh"], nodes([{ x: 0, y: 40 }]))
	assert.ok(plan)
	const moved = applyWireNodeDragPlan(points, plan, { x: 10, y: 5 })
	assert.deepEqual(moved, [
		{ x: 10, y: 0 },
		{ x: 100, y: 45 },
	])
	assert.deepEqual(wireBendPoints(moved, ["vh"]), [{ x: 10, y: 45 }])
})

test("a connected wire end moves fully and the other end stays", () => {
	const points = [
		{ x: 0, y: 0 },
		{ x: 80, y: 0 },
	]
	const plan = planWireNodeDrag(points, ["straight"], nodes([{ x: 0, y: 0 }]))
	assert.deepEqual(plan, { full: [0], partial: [] })
	assert.deepEqual(applyWireNodeDragPlan(points, plan, { x: 4, y: -2 }), [
		{ x: 4, y: -2 },
		{ x: 80, y: 0 },
	])
})

test("an elbow and its start node both follow without moving the start twice", () => {
	const points = [
		{ x: 0, y: 0 },
		{ x: 100, y: 40 },
	]
	const plan = planWireNodeDrag(
		points,
		["hv"],
		nodes([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		])
	)
	assert.deepEqual(plan?.full, [0])
	const moved = applyWireNodeDragPlan(points, plan!, { x: 10, y: 5 })
	assert.deepEqual(moved, [
		{ x: 10, y: 5 },
		{ x: 110, y: 40 },
	])
	assert.deepEqual(wireBendPoints(moved, ["hv"]), [{ x: 110, y: 5 }])
})

test("two elbows request the shared corner axis once", () => {
	const points = [
		{ x: 0, y: 0 },
		{ x: 50, y: 20 },
		{ x: 90, y: 60 },
	]
	const plan = planWireNodeDrag(
		points,
		["hv", "vh"],
		nodes([
			{ x: 50, y: 0 },
			{ x: 50, y: 60 },
		])
	)
	assert.ok(plan)
	const partialX = plan.partial.filter((axis) => axis.index === 1 && axis.x)
	assert.equal(partialX.length, 1)
	const moved = applyWireNodeDragPlan(points, plan, { x: 3, y: 4 })
	assert.deepEqual(wireBendPoints(moved, ["hv", "vh"]), [
		{ x: 53, y: 4 },
		{ x: 53, y: 64 },
	])
})

test("a wire end on a rectangle edge away from its nodes is connected", () => {
	// the end touches the top edge at x = 30; the nodes there are at x = 0, 50, and 100
	const plan = planWireNodeDrag(
		[
			{ x: 30, y: -40 },
			{ x: 30, y: 0 },
		],
		["straight"],
		rectangleStroke()
	)
	assert.deepEqual(plan, { full: [1], partial: [] })
})

test("a wire end inside the drawn stroke is connected and one past the tolerance is not", () => {
	const outline = rectangleStroke().outlines[0]
	assert.equal(pointTouchesOutline({ x: 30, y: 2 }, outline), true)
	assert.equal(pointTouchesOutline({ x: 30, y: -0.4 }, outline), true)
	assert.equal(pointTouchesOutline({ x: 30, y: -0.6 }, outline), false)
	assert.equal(pointTouchesOutline({ x: 30, y: 30 }, outline), false)
})

test("a wire that only crosses a stroke between its corners is not connected", () => {
	const plan = planWireNodeDrag(
		[
			{ x: 30, y: -40 },
			{ x: 30, y: 30 },
		],
		["straight"],
		rectangleStroke()
	)
	assert.equal(plan, null)
})

test("a snap point that is not a reference point does not make a path rigid by touching a stroke", () => {
	const plan = planPathNodeDrag(
		[
			{ x: 0, y: -20 },
			{ x: 40, y: 0 },
		],
		[{ x: 20, y: 1 }],
		rectangleStroke()
	)
	assert.deepEqual(plan, { type: "points", indices: [1] })
})

test("end leg axes of bent and straight wires", () => {
	const lShape = [
		{ x: 0, y: 0 },
		{ x: 100, y: 40 },
	]
	assert.equal(wireEndLegAxis(lShape, ["hv"], true), "h")
	assert.equal(wireEndLegAxis(lShape, ["hv"], false), "v")
	assert.equal(wireEndLegAxis(lShape, ["vh"], true), "v")
	assert.equal(wireEndLegAxis(lShape, ["vh"], false), "h")
	const level = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
	]
	assert.equal(wireEndLegAxis(level, ["hv"], true), "h")
	assert.equal(wireEndLegAxis(level, ["hv"], false), "h")
	assert.equal(wireEndLegAxis(lShape, ["straight"], false), null)
})

test("a level wire whose arrow end moves down gets a middle corner and keeps a level last leg", () => {
	const kinds = ["hv"] as const
	const start = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
	]
	const startAxis = wireEndLegAxis(start, [...kinds], true)
	const endAxis = wireEndLegAxis(start, [...kinds], false)
	const moved = [
		{ x: 0, y: 0 },
		{ x: 100, y: 30 },
	]
	const route = routeKeepingEndAxes(moved, [...kinds], startAxis, endAxis)
	assert.deepEqual(route.points, [
		{ x: 0, y: 0 },
		{ x: 50, y: 30 },
		{ x: 100, y: 30 },
	])
	assert.deepEqual(route.kinds, ["hv", "vh"])
	assert.equal(wireEndLegAxis(route.points, route.kinds, true), "h")
	assert.equal(wireEndLegAxis(route.points, route.kinds, false), "h")
})

test("the middle corner goes away again when the ends line up", () => {
	const route = routeKeepingEndAxes(
		[
			{ x: 0, y: 0 },
			{ x: 120, y: 0 },
		],
		["hv"],
		"h",
		"h"
	)
	assert.deepEqual(route.points.length, 2)
	assert.deepEqual(route.kinds, ["hv"])
})

test("a vertical wire whose end moves sideways keeps vertical legs", () => {
	const route = routeKeepingEndAxes(
		[
			{ x: 0, y: 0 },
			{ x: 40, y: 100 },
		],
		["vh"],
		"v",
		"v"
	)
	assert.deepEqual(route.points, [
		{ x: 0, y: 0 },
		{ x: 40, y: 50 },
		{ x: 40, y: 100 },
	])
	assert.equal(wireEndLegAxis(route.points, route.kinds, true), "v")
	assert.equal(wireEndLegAxis(route.points, route.kinds, false), "v")
})

test("an L-shaped wire and a wire with more corners keep their end axes by direction alone", () => {
	const lShape = routeKeepingEndAxes(
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 40 },
		],
		["vh"],
		"h",
		"v"
	)
	assert.deepEqual(lShape.kinds, ["hv"])
	assert.equal(lShape.points.length, 2)

	const points = [
		{ x: 0, y: 0 },
		{ x: 50, y: 30 },
		{ x: 100, y: 60 },
	]
	const route = routeKeepingEndAxes(points, ["vh", "hv"], "h", "h")
	assert.deepEqual(route.kinds, ["hv", "vh"])
	assert.equal(wireEndLegAxis(route.points, route.kinds, true), "h")
	assert.equal(wireEndLegAxis(route.points, route.kinds, false), "h")
})

test("straight segments stay straight", () => {
	const route = routeKeepingEndAxes(
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 30 },
		],
		["straight"],
		"h",
		"h"
	)
	assert.deepEqual(route.kinds, ["straight"])
	assert.equal(route.points.length, 2)
})

// A wire-tool wire: start S on the dragged object, level to corner C1, then down to the end C2.
const levelThenDown = [
	{ x: 0, y: 0 },
	{ x: 80, y: 0 },
	{ x: 80, y: 100 },
]

test("a level end segment stays level: the next corner follows the move across it", () => {
	const plan = keepStraightEndsStraight(levelThenDown, ["hv", "hv"], { full: [0], partial: [] }, () => true)
	assert.deepEqual(plan.full, [0])
	assert.deepEqual(plan.partial, [{ index: 1, x: false, y: true }])
	const moved = applyWireNodeDragPlan(levelThenDown, plan, { x: 10, y: 20 })
	assert.deepEqual(moved, [
		{ x: 10, y: 20 },
		{ x: 80, y: 20 },
		{ x: 80, y: 100 },
	])
	// no doubling back: the first segment is level and the second upright
	assert.equal(moved[0].y, moved[1].y)
	assert.equal(moved[1].x, moved[2].x)
})

test("an upright end segment stays upright", () => {
	const points = [
		{ x: 0, y: 0 },
		{ x: 0, y: 60 },
		{ x: 90, y: 60 },
	]
	const plan = keepStraightEndsStraight(points, ["vh", "vh"], { full: [0], partial: [] }, () => true)
	assert.deepEqual(plan.partial, [{ index: 1, x: true, y: false }])
	const moved = applyWireNodeDragPlan(points, plan, { x: 15, y: -5 })
	assert.equal(moved[0].x, moved[1].x)
	assert.equal(moved[1].y, moved[2].y)
})

test("a corner stays when the next segment runs along the same line, is attached, or is the wire end", () => {
	const straightOn = [
		{ x: 0, y: 0 },
		{ x: 50, y: 0 },
		{ x: 100, y: 0 },
	]
	assert.deepEqual(keepStraightEndsStraight(straightOn, ["hv", "hv"], { full: [0], partial: [] }, () => true).partial, [])
	assert.deepEqual(keepStraightEndsStraight(levelThenDown, ["hv", "hv"], { full: [0], partial: [] }, () => false).partial, [])
	const oneSegment = [
		{ x: 0, y: 0 },
		{ x: 80, y: 0 },
	]
	assert.deepEqual(keepStraightEndsStraight(oneSegment, ["hv"], { full: [0], partial: [] }, () => true).partial, [])
	// both corners of the segment move: nothing to add
	assert.deepEqual(keepStraightEndsStraight(levelThenDown, ["hv", "hv"], { full: [0, 1], partial: [] }, () => true).partial, [])
})

test("straight segments and bent segments are left to the rubber band", () => {
	assert.deepEqual(
		keepStraightEndsStraight(levelThenDown, ["straight", "straight"], { full: [0], partial: [] }, () => true).partial,
		[]
	)
	const bent = [
		{ x: 0, y: 0 },
		{ x: 80, y: 40 },
		{ x: 80, y: 100 },
	]
	assert.deepEqual(keepStraightEndsStraight(bent, ["hv", "hv"], { full: [0], partial: [] }, () => true).partial, [])
})

test("a shift the plan already has is kept and combined", () => {
	const plan = keepStraightEndsStraight(
		levelThenDown,
		["hv", "hv"],
		{ full: [0], partial: [{ index: 1, x: true, y: false }] },
		() => true
	)
	assert.deepEqual(plan.partial, [{ index: 1, x: true, y: true }])
})

test("corners lined up within a save's rounding (0.001px) have no bend", () => {
	const nearlyLevel = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0.0004 },
	]
	assert.deepEqual(wireBendPoints(nearlyLevel, ["hv"]), [])
	const offLevel = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0.01 },
	]
	assert.deepEqual(wireBendPoints(offLevel, ["hv"]), [{ x: 100, y: 0 }])
})

test("ends lined up within a save's rounding route as one straight leg (no middle corner left over)", () => {
	const route = routeKeepingEndAxes(
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 0.0004 },
		],
		["hv"],
		"h",
		"h"
	)
	assert.equal(route.points.length, 2)
	const off = routeKeepingEndAxes(
		[
			{ x: 0, y: 0 },
			{ x: 100, y: 30 },
		],
		["hv"],
		"h",
		"h"
	)
	assert.deepEqual(off.points, [
		{ x: 0, y: 0 },
		{ x: 50, y: 30 },
		{ x: 100, y: 30 },
	])
	assert.deepEqual(off.kinds, ["hv", "vh"])
})

test("a jog's cross leg sits a stub before the dragged end, so the long leg keeps the label", () => {
	const stub = 20
	// end dragged off a vertical line: the cross leg is a stub above the end
	const end = jogRoute({ x: 0, y: 0 }, { x: 30, y: 160 }, "v", 1, stub)
	assert.deepEqual(end.points, [
		{ x: 0, y: 0 },
		{ x: 30, y: 140 },
		{ x: 30, y: 160 },
	])
	assert.deepEqual(end.kinds, ["vh", "hv"])
	// start dragged off a level line: the cross leg is a stub after the start
	const start = jogRoute({ x: 0, y: 30 }, { x: 160, y: 0 }, "h", 0, stub)
	assert.deepEqual(start.points, [
		{ x: 0, y: 30 },
		{ x: 20, y: 0 },
		{ x: 160, y: 0 },
	])
	assert.deepEqual(start.kinds, ["hv", "vh"])
	// an end dragged up past the start: the stub is measured toward the start
	const reversed = jogRoute({ x: 0, y: 0 }, { x: 30, y: -100 }, "v", 1, stub)
	assert.deepEqual(reversed.points[1], { x: 30, y: -80 })
})

test("a jog sits halfway on a short wire, and keeps a fraction of the way otherwise", () => {
	const stub = 20
	// ends less than two stubs apart along the axis: halfway
	assert.deepEqual(jogRoute({ x: 0, y: 0 }, { x: 30, y: 30 }, "v", 1, stub).points[1], { x: 30, y: 15 })
	// halfway stays halfway
	assert.deepEqual(jogRoute({ x: 0, y: 0 }, { x: 100, y: 30 }, "h", 0.5, stub).points[1], { x: 50, y: 30 })
	// a quarter of the way stays a quarter of the way, at least a stub from each end
	assert.deepEqual(jogRoute({ x: 0, y: 0 }, { x: 200, y: 30 }, "h", 0.25, stub).points[1], { x: 50, y: 30 })
	assert.deepEqual(jogRoute({ x: 0, y: 0 }, { x: 60, y: 30 }, "h", 0.1, stub).points[1], { x: 20, y: 30 })
})

test("a jog's ends lined up give one straight leg, or keep the corner on the line when asked", () => {
	const stub = 20
	const lined = jogRoute({ x: 0, y: 0 }, { x: 0.0004, y: 160 }, "v", 1, stub)
	assert.deepEqual(lined.points, [
		{ x: 0, y: 0 },
		{ x: 0.0004, y: 160 },
	])
	assert.deepEqual(lined.kinds, ["vh"])
	const kept = jogRoute({ x: 0, y: 0 }, { x: 160, y: 0 }, "h", 0.5, stub, true)
	assert.deepEqual(kept.points, [
		{ x: 0, y: 0 },
		{ x: 80, y: 0 },
		{ x: 160, y: 0 },
	])
	assert.deepEqual(kept.kinds, ["hv", "vh"])
	// no distance along the axis: one leg across it
	assert.equal(jogRoute({ x: 0, y: 0 }, { x: 30, y: 0 }, "v", 1, stub).points.length, 2)
})

test("a jog's fraction is where its middle corner sits between the ends, in [0, 1]", () => {
	const points = [
		{ x: 0, y: 0 },
		{ x: 30, y: 140 },
		{ x: 30, y: 160 },
	]
	assert.equal(jogFraction(points, "v"), 0.875)
	assert.equal(
		jogFraction(
			[
				{ x: 0, y: 0 },
				{ x: -20, y: 30 },
				{ x: 100, y: 30 },
			],
			"h"
		),
		0
	)
	assert.equal(
		jogFraction(
			[
				{ x: 0, y: 0 },
				{ x: 5, y: 30 },
				{ x: 0, y: 30 },
			],
			"h"
		),
		0.5
	)
})
