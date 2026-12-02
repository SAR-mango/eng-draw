/**
 * Which nodes move when an object is dragged with Ctrl held.
 * A node counts as connected when it sits on a node of the dragged object or anywhere on its stroke.
 * Path objects move only those nodes. An elbow on a wire is not stored as its own
 * point: it uses one coordinate from each neighboring corner.
 */

export const connectedNodeEpsilon = 0.5

export type XY = { x: number; y: number }

/** The stroke of an object as its center line in canvas coordinates. */
export type ContactOutline = {
	points: XY[]
	closed: boolean
	/** Half the stroke width. A point within this distance of the center line, plus the tolerance, touches the stroke. */
	halfWidth: number
	minX: number
	minY: number
	maxX: number
	maxY: number
}

/** What the moving objects offer for other objects to connect to. */
export type ConnectionContacts = {
	/** Nodes of the moving objects. */
	anchors: XY[]
	/** Points on the strokes of the moving objects. Another object whose stroke runs through one of them touches them. */
	touchPoints: XY[]
	/** Strokes of the moving objects. A node of another object on one of them touches them. */
	outlines: ContactOutline[]
}

export type ConnectedNodeDrag = {
	move(delta: XY): void
	/** True when every node of the object translates. Nodes attached to it then need to follow. */
	rigid: boolean
}

export type PathNodeDragPlan = { type: "rigid" } | { type: "points"; indices: number[] }

export type AxisShift = { index: number; x: boolean; y: boolean }

export type WireNodeDragPlan = { full: number[]; partial: AxisShift[] }

export type WireBendKind = "hv" | "vh" | "straight"

/** Axis of the leg at one end of a wire: horizontal or vertical. */
export type LegAxis = "h" | "v"

// within a save's rounding (3 decimals): a saved object sits up to 0.0005px off the grid it was drawn on
const axisTolerance = 1e-3

export function emptyContacts(): ConnectionContacts {
	return { anchors: [], touchPoints: [], outlines: [] }
}

export function hasContacts(contacts: ConnectionContacts): boolean {
	return contacts.anchors.length > 0 || contacts.touchPoints.length > 0 || contacts.outlines.length > 0
}

export function contactOutline(points: readonly XY[], closed: boolean, halfWidth: number): ContactOutline {
	let minX = Infinity
	let minY = Infinity
	let maxX = -Infinity
	let maxY = -Infinity
	for (const point of points) {
		minX = Math.min(minX, point.x)
		minY = Math.min(minY, point.y)
		maxX = Math.max(maxX, point.x)
		maxY = Math.max(maxY, point.y)
	}
	return {
		points: points.map((point) => ({ x: point.x, y: point.y })),
		closed,
		halfWidth: Math.max(0, halfWidth),
		minX,
		minY,
		maxX,
		maxY,
	}
}

export function pointsCoincide(a: XY, b: XY, epsilon = connectedNodeEpsilon): boolean {
	const dx = a.x - b.x
	const dy = a.y - b.y
	return dx * dx + dy * dy <= epsilon * epsilon
}

export function pointCoincidesWithAny(point: XY, anchors: readonly XY[], epsilon = connectedNodeEpsilon): boolean {
	for (let index = 0; index < anchors.length; index++) {
		if (pointsCoincide(point, anchors[index], epsilon)) {
			return true
		}
	}
	return false
}

function segmentDistanceSquared(point: XY, a: XY, b: XY): number {
	const abx = b.x - a.x
	const aby = b.y - a.y
	const lengthSquared = abx * abx + aby * aby
	let t = lengthSquared > 0 ? ((point.x - a.x) * abx + (point.y - a.y) * aby) / lengthSquared : 0
	t = Math.max(0, Math.min(1, t))
	const dx = a.x + t * abx - point.x
	const dy = a.y + t * aby - point.y
	return dx * dx + dy * dy
}

export function distanceToOutline(point: XY, outline: ContactOutline): number {
	const points = outline.points
	if (points.length === 0) {
		return Infinity
	}
	if (points.length === 1) {
		return Math.hypot(point.x - points[0].x, point.y - points[0].y)
	}
	const segments = outline.closed ? points.length : points.length - 1
	let best = Infinity
	for (let index = 0; index < segments; index++) {
		best = Math.min(best, segmentDistanceSquared(point, points[index], points[(index + 1) % points.length]))
	}
	return Math.sqrt(best)
}

/** True when `point` lies on the stroke: within half the stroke width of the center line, plus `epsilon`. */
export function pointTouchesOutline(point: XY, outline: ContactOutline, epsilon = connectedNodeEpsilon): boolean {
	const reach = outline.halfWidth + epsilon
	if (
		point.x < outline.minX - reach ||
		point.x > outline.maxX + reach ||
		point.y < outline.minY - reach ||
		point.y > outline.maxY + reach
	) {
		return false
	}
	return distanceToOutline(point, outline) <= reach
}

export function pointTouchesAnyOutline(
	point: XY,
	outlines: readonly ContactOutline[],
	epsilon = connectedNodeEpsilon
): boolean {
	for (let index = 0; index < outlines.length; index++) {
		if (pointTouchesOutline(point, outlines[index], epsilon)) {
			return true
		}
	}
	return false
}

/** True when `point` sits on a node of the moving objects or on one of their strokes. */
export function pointTouchesContacts(
	point: XY,
	contacts: ConnectionContacts,
	epsilon = connectedNodeEpsilon
): boolean {
	return (
		pointCoincidesWithAny(point, contacts.anchors, epsilon) ||
		pointTouchesAnyOutline(point, contacts.outlines, epsilon)
	)
}

/**
 * Reference points that sit on a node or stroke of the moving objects move on their own.
 * A snap point on a node that is not a reference point (a body pin or an edge midpoint)
 * keeps the object rigid, because that point cannot move without the whole object.
 */
export function planPathNodeDrag(
	referencePoints: readonly XY[],
	snapPoints: readonly XY[],
	contacts: ConnectionContacts,
	epsilon = connectedNodeEpsilon
): PathNodeDragPlan | null {
	if (referencePoints.length === 0 || !hasContacts(contacts)) {
		return null
	}
	const hit = new Set<number>()
	for (let index = 0; index < referencePoints.length; index++) {
		if (pointTouchesContacts(referencePoints[index], contacts, epsilon)) {
			hit.add(index)
		}
	}
	for (const snap of snapPoints) {
		if (!pointCoincidesWithAny(snap, contacts.anchors, epsilon)) {
			continue
		}
		let onReference = false
		for (let index = 0; index < referencePoints.length; index++) {
			if (pointsCoincide(referencePoints[index], snap, epsilon)) {
				hit.add(index)
				onReference = true
			}
		}
		if (!onReference) {
			return { type: "rigid" }
		}
	}
	if (hit.size === 0) {
		return null
	}
	return { type: "points", indices: [...hit] }
}

export function wireBendPoints(referencePoints: readonly XY[], directions: readonly WireBendKind[]): XY[] {
	const bends: XY[] = []
	for (let seg = 0; seg < directions.length && seg + 1 < referencePoints.length; seg++) {
		const bend = bendPoint(referencePoints[seg], referencePoints[seg + 1], directions[seg])
		if (bend) {
			bends.push(bend)
		}
	}
	return bends
}

export function planWireNodeDrag(
	referencePoints: readonly XY[],
	directions: readonly WireBendKind[],
	contacts: ConnectionContacts,
	epsilon = connectedNodeEpsilon
): WireNodeDragPlan | null {
	if (referencePoints.length === 0 || !hasContacts(contacts)) {
		return null
	}
	const full = new Set<number>()
	for (let index = 0; index < referencePoints.length; index++) {
		if (pointTouchesContacts(referencePoints[index], contacts, epsilon)) {
			full.add(index)
		}
	}
	const partial = new Map<number, { x: boolean; y: boolean }>()
	const want = (index: number, axis: "x" | "y") => {
		if (full.has(index) || index < 0 || index >= referencePoints.length) {
			return
		}
		const current = partial.get(index) ?? { x: false, y: false }
		current[axis] = true
		partial.set(index, current)
	}
	for (let seg = 0; seg < directions.length && seg + 1 < referencePoints.length; seg++) {
		const bend = bendPoint(referencePoints[seg], referencePoints[seg + 1], directions[seg])
		if (!bend || !pointTouchesContacts(bend, contacts, epsilon)) {
			continue
		}
		if (directions[seg] === "hv") {
			want(seg, "y")
			want(seg + 1, "x")
		} else if (directions[seg] === "vh") {
			want(seg, "x")
			want(seg + 1, "y")
		}
	}
	if (full.size === 0 && partial.size === 0) {
		return null
	}
	const partialList: AxisShift[] = []
	for (const [index, axis] of partial) {
		partialList.push({ index, x: axis.x, y: axis.y })
	}
	return { full: [...full], partial: partialList }
}

/**
 * Adds shifts that keep a level or upright end of a moving corner straight. Without them, a corner that moves
 * across its level (or upright) segment leaves the next corner behind, and the horizontal-vertical route of that
 * segment runs back over the next segment, which leaves a stub past the next corner.
 *
 * For each corner that moves fully, a neighboring corner follows the move across the segment between them when:
 * that segment is drawn with a horizontal-vertical route and is level (or upright) at drag start; the neighbor
 * does not move itself and is not a wire end; the neighbor's other segment does not run along the same line
 * (shifting the neighbor would only move the jog to the corner after it); and `isFree(index)` says nothing else
 * is attached to the neighbor.
 */
export function keepStraightEndsStraight(
	referencePoints: readonly XY[],
	directions: readonly WireBendKind[],
	plan: WireNodeDragPlan,
	isFree: (index: number) => boolean
): WireNodeDragPlan {
	const full = new Set(plan.full)
	const partial = new Map<number, { x: boolean; y: boolean }>()
	for (const shift of plan.partial) {
		partial.set(shift.index, { x: shift.x, y: shift.y })
	}
	const last = referencePoints.length - 1
	for (const moving of plan.full) {
		for (const neighbor of [moving - 1, moving + 1]) {
			if (neighbor <= 0 || neighbor >= last || full.has(neighbor)) {
				continue
			}
			const segment = Math.min(moving, neighbor)
			if (directions[segment] !== "hv" && directions[segment] !== "vh") {
				continue
			}
			const a = referencePoints[moving]
			const b = referencePoints[neighbor]
			const level = Math.abs(a.y - b.y) < axisTolerance && Math.abs(a.x - b.x) >= axisTolerance
			const upright = Math.abs(a.x - b.x) < axisTolerance && Math.abs(a.y - b.y) >= axisTolerance
			if (!level && !upright) {
				continue
			}
			const after = referencePoints[neighbor + (neighbor - moving)]
			if (level ? Math.abs(after.y - b.y) < axisTolerance : Math.abs(after.x - b.x) < axisTolerance) {
				continue
			}
			if (!isFree(neighbor)) {
				continue
			}
			const shift = partial.get(neighbor) ?? { x: false, y: false }
			if (level) {
				shift.y = true
			} else {
				shift.x = true
			}
			partial.set(neighbor, shift)
		}
	}
	const partialList: AxisShift[] = []
	for (const [index, axis] of partial) {
		partialList.push({ index, x: axis.x, y: axis.y })
	}
	return { full: plan.full.slice(), partial: partialList }
}

export function applyWireNodeDragPlan(points: readonly XY[], plan: WireNodeDragPlan, delta: XY): XY[] {
	const next = points.map((point) => ({ x: point.x, y: point.y }))
	for (const index of plan.full) {
		const point = next[index]
		if (!point) {
			continue
		}
		next[index] = { x: point.x + delta.x, y: point.y + delta.y }
	}
	for (const axis of plan.partial) {
		const point = next[axis.index]
		if (!point) {
			continue
		}
		next[axis.index] = {
			x: point.x + (axis.x ? delta.x : 0),
			y: point.y + (axis.y ? delta.y : 0),
		}
	}
	return next
}

/**
 * Axis of the drawn leg at the start or end of a wire.
 * Null when that leg is a diagonal straight segment or the wire has no length.
 */
export function wireEndLegAxis(
	points: readonly XY[],
	kinds: readonly WireBendKind[],
	atStart: boolean
): LegAxis | null {
	const count = Math.min(kinds.length, points.length - 1)
	for (let step = 0; step < count; step++) {
		const seg = atStart ? step : count - 1 - step
		const dx = points[seg + 1].x - points[seg].x
		const dy = points[seg + 1].y - points[seg].y
		const noDx = Math.abs(dx) < axisTolerance
		const noDy = Math.abs(dy) < axisTolerance
		if (noDx && noDy) {
			continue
		}
		if (noDy) {
			return "h"
		}
		if (noDx) {
			return "v"
		}
		if (kinds[seg] === "hv") {
			return atStart ? "h" : "v"
		}
		if (kinds[seg] === "vh") {
			return atStart ? "v" : "h"
		}
		return null
	}
	return null
}

/**
 * Directions that keep the legs at both ends of a wire on `startAxis` and `endAxis`, so arrowheads keep pointing
 * the same way. Straight segments stay straight. A wire with one bent segment whose two end legs need the same axis
 * gets one corner at the middle, which draws three legs (for example horizontal, vertical, horizontal).
 */
export function routeKeepingEndAxes(
	points: readonly XY[],
	kinds: readonly WireBendKind[],
	startAxis: LegAxis | null,
	endAxis: LegAxis | null
): { points: XY[]; kinds: WireBendKind[] } {
	const nextPoints = points.map((point) => ({ x: point.x, y: point.y }))
	const nextKinds = kinds.slice()
	const last = nextKinds.length - 1
	if (last < 0) {
		return { points: nextPoints, kinds: nextKinds }
	}
	if (nextPoints.length === 2 && last === 0 && nextKinds[0] !== "straight" && startAxis && endAxis) {
		const [start, end] = nextPoints
		if (startAxis !== endAxis) {
			nextKinds[0] = startAxis === "h" ? "hv" : "vh"
			return { points: nextPoints, kinds: nextKinds }
		}
		const dx = end.x - start.x
		const dy = end.y - start.y
		if (Math.abs(dx) < axisTolerance || Math.abs(dy) < axisTolerance) {
			// one straight leg; nothing to add
			return { points: nextPoints, kinds: nextKinds }
		}
		if (startAxis === "h") {
			return { points: [start, { x: start.x + dx / 2, y: end.y }, end], kinds: ["hv", "vh"] }
		}
		return { points: [start, { x: end.x, y: start.y + dy / 2 }, end], kinds: ["vh", "hv"] }
	}
	if (startAxis && nextKinds[0] !== "straight") {
		nextKinds[0] = startAxis === "h" ? "hv" : "vh"
	}
	if (endAxis && nextKinds[last] !== "straight") {
		nextKinds[last] = endAxis === "h" ? "vh" : "hv"
	}
	return { points: nextPoints, kinds: nextKinds }
}

/**
 * The route of a wire from `start` to `end` whose two end legs keep `axis`. Ends on one line give one straight leg
 * (two corners), or with `keepCorner` three corners on that line. Otherwise three legs: the cross leg sits at
 * `fraction` of the way from start to end along the axis, moved toward the middle where needed so that each end
 * leg is at least `stub` long, and halfway when the ends are less than 2 * stub apart along the axis. Three corners
 * are [start, middle, end], the middle on the end's level (directions hv, vh) for "h", or on the end's column
 * (vh, hv) for "v".
 */
export function jogRoute(
	start: XY,
	end: XY,
	axis: LegAxis,
	fraction: number,
	stub: number,
	keepCorner = false
): { points: XY[]; kinds: WireBendKind[] } {
	const along = axis === "h" ? end.x - start.x : end.y - start.y
	const across = axis === "h" ? end.y - start.y : end.x - start.x
	const kinds: WireBendKind[] = axis === "h" ? ["hv", "vh"] : ["vh", "hv"]
	if (Math.abs(along) < axisTolerance) {
		// no length along the axis: one leg across it
		return keepCorner ?
				{ points: [{ ...start }, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, { ...end }], kinds }
			:	{ points: [{ ...start }, { ...end }], kinds: [kinds[0]] }
	}
	if (Math.abs(across) < axisTolerance && !keepCorner) {
		return { points: [{ ...start }, { ...end }], kinds: [kinds[0]] }
	}
	const length = Math.abs(along)
	const offset = length < 2 * stub ? length / 2 : Math.min(Math.max(fraction * length, stub), length - stub)
	const at = (axis === "h" ? start.x : start.y) + Math.sign(along) * offset
	return { points: [{ ...start }, axis === "h" ? { x: at, y: end.y } : { x: end.x, y: at }, { ...end }], kinds }
}

/**
 * Where the middle corner of a three-corner route sits along `axis`, as a fraction of the way from the first corner
 * to the last, in [0, 1]. 0.5 when the ends have no distance along the axis.
 */
export function jogFraction(points: readonly XY[], axis: LegAxis): number {
	const [start, middle, end] = points
	const along = axis === "h" ? end.x - start.x : end.y - start.y
	if (Math.abs(along) < axisTolerance) {
		return 0.5
	}
	const fraction = (axis === "h" ? middle.x - start.x : middle.y - start.y) / along
	return Math.min(1, Math.max(0, fraction))
}

function bendPoint(prev: XY, next: XY, kind: WireBendKind): XY | null {
	if (kind !== "hv" && kind !== "vh") {
		return null
	}
	// lined up within a save's rounding: one straight leg, no bend (the drawing and the routes use the same test)
	if (Math.abs(prev.x - next.x) < axisTolerance || Math.abs(prev.y - next.y) < axisTolerance) {
		return null
	}
	if (kind === "hv") {
		return { x: next.x, y: prev.y }
	}
	return { x: prev.x, y: next.y }
}
