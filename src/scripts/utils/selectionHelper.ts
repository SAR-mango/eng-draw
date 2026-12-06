import * as SVG from "@svgdotjs/svg.js"
import { CanvasController } from "../internal"

export const selectedBoxWidth = 0.4
/** Narrowest the selection outline is drawn on screen, in CSS px. selectedBoxWidth reaches it at zoom 4. */
export const selectionMinScreenWidth = 1.6
export const selectionColor = "var(--selection-stroke)"
export const referenceColor = "var(--selection-reference)"
export const hoverColor = "var(--selection-stroke)"
export const nodePointColor = "var(--bs-blue)"
export const nodePointStrokeWidth = 0.4

export const selectionSize = 16

let appliedSelectionWidth = NaN

/**
 * Set the selection outline width and dashes on the canvas for a zoom level (screen px per canvas unit).
 * Zoomed in, the outline is selectedBoxWidth wide. Zoomed out further, it stays selectionMinScreenWidth wide on
 * screen, so it is wider in canvas units. The dashes scale with the width.
 */
export function applySelectionOutlineZoom(canvas: SVGSVGElement, zoom: number): void {
	if (!(zoom > 0) || !Number.isFinite(zoom)) {
		return
	}
	const width = Math.max(selectedBoxWidth, selectionMinScreenWidth / zoom)
	if (Math.abs(width - appliedSelectionWidth) < 1e-6) {
		return
	}
	appliedSelectionWidth = width
	const scale = width / selectedBoxWidth
	canvas.style.setProperty("--selection-width", width + "px")
	canvas.style.setProperty("--selection-dash", 2 * scale + "px " + 1.5 * scale + "px")
	canvas.style.setProperty("--selection-reference-dash", scale + "px " + scale + "px")
}

/** Side length for node-point squares: about half of one minor grid cell. */
export function nodePointSizePx(): number {
	const canvasController = CanvasController.instance
	const gridPx = new SVG.Number(
		canvasController.majorGridSizecm / canvasController.majorGridSubdivisions,
		"cm"
	).convertToUnit("px").value
	return gridPx * 0.45
}

/** Place a node-point square so its geometric center sits on (x, y). */
export function moveNodePointTo(element: SVG.Element, x: number, y: number, size = nodePointSizePx()): void {
	element.attr({
		width: size,
		height: size,
		x: x - size / 2,
		y: y - size / 2,
	})
}

export function nodePointSVG(color: string = nodePointColor): SVG.Element {
	const size = nodePointSizePx()
	const element = CanvasController.instance.canvas
		.rect(size, size)
		.fill("none")
		.stroke({ color, width: nodePointStrokeWidth })
	element.node.style.pointerEvents = "none"
	return element
}

export function pathPointSVG() {
	let circle = CanvasController.instance.canvas.circle(selectionSize).fill("transparent")
	circle.node.classList.add("pathPoint")
	return circle
}

export function rotationHandleSVG(): SVG.Element {
	const size = nodePointSizePx()
	const hitSize = Math.max(size, 8)
	const offset = (hitSize - size) / 2
	const g = CanvasController.instance.canvas.group()
	g.node.classList.add("resizeHandle", "rotationHandle")
	g.node.style.cursor = "grab"
	g.add(CanvasController.instance.canvas.rect(hitSize, hitSize).fill("transparent").stroke("none"))
	g.add(
		CanvasController.instance.canvas
			.rect(size, size)
			.fill("none")
			.stroke({ color: nodePointColor, width: nodePointStrokeWidth })
			.move(offset, offset)
	)
	return g
}

export function resizeSVG(): SVG.Element {
	const size = nodePointSizePx()
	const hitSize = Math.max(size, 8)
	const offset = (hitSize - size) / 2
	let g = CanvasController.instance.canvas.group()
	g.node.classList.add("resizeHandle")
	g.add(CanvasController.instance.canvas.rect(hitSize, hitSize).fill("transparent").stroke("none"))
	g.add(
		CanvasController.instance.canvas
			.rect(size, size)
			.fill("none")
			.stroke({ color: nodePointColor, width: nodePointStrokeWidth })
			.move(offset, offset)
	)
	return g
}

export function roundTikz(n: number): string {
	return n.toLocaleString("en", {
		maximumFractionDigits: 3,
		notation: "standard",
	})
}

/**
 *
 * @param {[[number,number], [number,number]]|SVG.line} line1
 * @param {[[number,number], [number,number]]|SVG.Line} line2
 */
export function linelineIntersection(line1: SVG.Line | number[][], line2: SVG.Line | number[][]) {
	let l1 = line1 instanceof SVG.Line ? line1.array() : line1
	let l2 = line2 instanceof SVG.Line ? line2.array() : line2

	let det = (l1[0][0] - l1[1][0]) * (l2[0][1] - l2[1][1]) - (l1[0][1] - l1[1][1]) * (l2[0][0] - l2[1][0])
	if (det == 0) return false
	let t = ((l1[0][0] - l2[0][0]) * (l2[0][1] - l2[1][1]) - (l1[0][1] - l2[0][1]) * (l2[0][0] - l2[1][0])) / det
	let u = -((l1[0][0] - l1[1][0]) * (l1[0][1] - l2[0][1]) - (l1[0][1] - l1[1][1]) * (l1[0][0] - l2[0][0])) / det
	return t >= 0 && t <= 1 && u >= 0 && u <= 1
}

export function distancePointToSegment(point: SVG.Point, a: SVG.Point, b: SVG.Point): number {
	const abx = b.x - a.x
	const aby = b.y - a.y
	const lengthSq = abx * abx + aby * aby
	if (lengthSq == 0) {
		return Math.hypot(point.x - a.x, point.y - a.y)
	}
	let t = ((point.x - a.x) * abx + (point.y - a.y) * aby) / lengthSq
	t = Math.max(0, Math.min(1, t))
	return Math.hypot(point.x - (a.x + t * abx), point.y - (a.y + t * aby))
}

export function distancePointToRect(point: SVG.Point, rect: SVG.Box): number {
	const clampedX = Math.min(Math.max(point.x, rect.x), rect.x2)
	const clampedY = Math.min(Math.max(point.y, rect.y), rect.y2)
	return Math.hypot(point.x - clampedX, point.y - clampedY)
}

/** Filled quads around a polyline so hit-testing is not a zero-height stroke. */
export function hitPathFromPolyline(points: SVG.Point[], halfWidth: number): string {
	if (points.length < 2 || halfWidth <= 0) {
		return ""
	}
	const parts: string[] = []
	for (let index = 0; index < points.length - 1; index++) {
		const p1 = points[index]
		const p2 = points[index + 1]
		const dx = p2.x - p1.x
		const dy = p2.y - p1.y
		const len = Math.hypot(dx, dy)
		if (len < 1e-9) {
			continue
		}
		const nx = (-dy / len) * halfWidth
		const ny = (dx / len) * halfWidth
		parts.push(
			`M${p1.x + nx} ${p1.y + ny}L${p1.x - nx} ${p1.y - ny}L${p2.x - nx} ${p2.y - ny}L${p2.x + nx} ${p2.y + ny}Z`
		)
	}
	return parts.join("")
}

/** Distance from a polyline to a box after trimming segment ends (ignores endpoint-only contact). */
export function distanceTrimmedPolylineToBox(points: SVG.Point[], rect: SVG.Box, trim: number): number {
	if (points.length < 2) {
		return Number.POSITIVE_INFINITY
	}
	let minDist = Number.POSITIVE_INFINITY
	for (let index = 0; index < points.length - 1; index++) {
		const p1 = points[index]
		const p2 = points[index + 1]
		const dx = p2.x - p1.x
		const dy = p2.y - p1.y
		const len = Math.hypot(dx, dy)
		if (len < 1e-9) {
			continue
		}
		let a = p1
		let b = p2
		if (len > 2 * trim) {
			const ux = dx / len
			const uy = dy / len
			a = new SVG.Point(p1.x + ux * trim, p1.y + uy * trim)
			b = new SVG.Point(p2.x - ux * trim, p2.y - uy * trim)
		} else {
			a = b = new SVG.Point((p1.x + p2.x) / 2, (p1.y + p2.y) / 2)
		}
		minDist = Math.min(minDist, distancePolylineToBox([a, b], rect))
	}
	return minDist
}

export function distancePolylineToBox(points: SVG.Point[], rect: SVG.Box): number {
	if (points.length == 0) {
		return Number.POSITIVE_INFINITY
	}
	let minDist = Number.POSITIVE_INFINITY
	for (let index = 0; index < points.length - 1; index++) {
		const p1 = points[index]
		const p2 = points[index + 1]
		if (
			lineRectIntersection(
				[
					[p1.x, p1.y],
					[p2.x, p2.y],
				],
				rect
			)
		) {
			return 0
		}
		minDist = Math.min(minDist, distancePointToRect(p1, rect), distancePointToRect(p2, rect))
		minDist = Math.min(
			minDist,
			distancePointToSegment(new SVG.Point(rect.x, rect.y), p1, p2),
			distancePointToSegment(new SVG.Point(rect.x2, rect.y), p1, p2),
			distancePointToSegment(new SVG.Point(rect.x2, rect.y2), p1, p2),
			distancePointToSegment(new SVG.Point(rect.x, rect.y2), p1, p2)
		)
	}
	return minDist
}

export function lineRectIntersection(line: SVG.Line | [[number, number], [number, number]], rect: SVG.Box) {
	// shortcut if endpoint is inside rect
	const l = line instanceof SVG.Line ? line.array() : line
	if (pointInsideRect(l[0], rect) || pointInsideRect(l[1], rect)) return true

	let boxPoints = [
		[rect.x, rect.y],
		[rect.x2, rect.y],
		[rect.x2, rect.y2],
		[rect.x, rect.y2],
		[rect.x, rect.y],
	]

	// line and any line of rect intersect?
	for (let index = 0; index < boxPoints.length - 1; index++) {
		if (linelineIntersection(line, [boxPoints[index], boxPoints[index + 1]])) {
			return true
		}
	}

	return false
}

/**
 * check if two rectangles intersect
 * @param {SVG.Box} rect1
 * @param {SVG.Box} rect2
 * @returns {boolean}
 */
export function rectRectIntersection(rect1: SVG.Box, rect2: SVG.Box, rotationDeg1: number = 0): boolean {
	if (rotationDeg1 == 0) {
		let l1 = new SVG.Point(rect1.x, rect1.y)
		let r1 = new SVG.Point(rect1.x2, rect1.y2)
		let l2 = new SVG.Point(rect2.x, rect2.y)
		let r2 = new SVG.Point(rect2.x2, rect2.y2)

		// If one rectangle is on left side of other
		if (l1.x > r2.x || l2.x > r1.x) {
			return false
		}

		// If one rectangle is above other
		if (r1.y < l2.y || r2.y < l1.y) {
			return false
		}

		return true
	}

	const rect1Center = new SVG.Point(rect1.cx, rect1.cy)

	// rect2 center inside rect1?
	if (pointInsideRect(new SVG.Point(rect2.cx, rect2.cy).rotate(-rotationDeg1, rect1Center), rect1)) {
		return true
	}

	let boxPoints = [
		[rect1.x, rect1.y],
		[rect1.x2, rect1.y],
		[rect1.x2, rect1.y2],
		[rect1.x, rect1.y2],
	]
	const points = boxPoints.map((point) => new SVG.Point(point[0], point[1]).rotate(rotationDeg1, rect1Center))

	for (let index = 0; index < points.length - 1; index++) {
		const A = points[index]
		const B = points[(index + 1) % points.length]

		if (
			lineRectIntersection(
				[
					[A.x, A.y],
					[B.x, B.y],
				],
				rect2
			)
		) {
			return true
		}
	}
}

export function pointInsideRect(point: SVG.Point | [number, number], rect: SVG.Box): boolean {
	let p = point instanceof SVG.Point ? [point.x, point.y] : point
	return p[0] >= rect.x && p[0] <= rect.x2 && p[1] >= rect.y && p[1] <= rect.y2
}
