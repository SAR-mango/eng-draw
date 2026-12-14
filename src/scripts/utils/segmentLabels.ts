import { defaultFontPt } from "./drawingFonts"
import * as SVG from "@svgdotjs/svg.js"
import { CanvasController, TextAlign, TextJustify, Undo } from "../internal"
import { convertTextToNativeSVGText, getTextMetrics, MathjaxParser, textFontFamily } from "./textHelper"

/**
 * Labels typed onto the segments of wires, lines, and arrows: horizontal and vertical legs, and straight segments
 * at any slope (a line or arrow end dragged with a connected object stays labeled).
 * A label sits centered on its edge, halfway between the edge's two nodes (an arrowhead does not shift it),
 * and the stroke stops at the start of the text and continues after it, along the whole straight run.
 * A label can have several lines. Each line is centered, and the block of lines is centered on the edge.
 * On a vertical or sloped edge the text is either in line (turned with the edge; within 30° of vertical it reads
 * from bottom to top) or normal (level and upright).
 *
 * Outlines are polylines in canvas coordinates. Edge i joins points[i] and points[(i + 1) % n].
 * Each label is keyed by the wire segment (reference point j to j + 1) its edge belongs to, and by the axis
 * of that edge: a bent segment has a horizontal and a vertical leg, and each leg can have its own label.
 */

type XY = { x: number; y: number }

/** `vertical` marks a label on the vertical leg of its segment. Older saves only have horizontal labels. */
export type SegmentLabelSave = { segment: number; text: string; vertical?: boolean }

export type NodeLabelSave = { point: number; text: string }

// A routing jog may insert or remove a corner before the last endpoint.
function nodeKey(point: number, count: number) {
	return point === count - 1 ? "node-end" : "node-" + point
}

const isNode = (key: string) => key.startsWith("node-")
const nodeSep = (2 * 96) / 72

/** Point away from the adjacent leg, or into the free quadrant at a bend. */
function outward(points: XY[], index: number): XY {
	const point = points[index]
	let x = 0,
		y = 0
	for (const other of [points[index - 1], points[index + 1]]) {
		if (!other) continue
		const dx = point.x - other.x,
			dy = point.y - other.y
		const length = Math.hypot(dx, dy)
		if (length > flatTolerance) {
			x += dx / length
			y += dy / length
		}
	}
	if (Math.hypot(x, y) < 0.001) {
		const leg = edgeDirection(points, Math.max(0, index - 1))
		return Math.abs(leg.x) >= Math.abs(leg.y) ? { x: 0, y: -1 } : { x: 1, y: 0 }
	}
	return { x: Math.abs(x) < 0.001 ? 0 : Math.sign(x), y: Math.abs(y) < 0.001 ? 0 : Math.sign(y) }
}

/** The place of a label: a wire segment, and the axis of its leg there. */
export type LabelSlot = { segment: number; vertical: boolean }

/** How text is drawn on vertical and sloped edges: along the edge, or level and upright. */
export type VerticalLabelOrientation = "inline" | "normal"

/** A straight horizontal or vertical stretch made of consecutive edges. */
export type LabelRun = {
	vertical: boolean
	/** y of a horizontal run, x of a vertical run */
	at: number
	/** extent along the run: x for a horizontal run, y for a vertical run */
	from: number
	to: number
	edges: number[]
}

/** Part of a run where the stroke is removed for the label text. `from` and `to` are along the run. */
export type LabelGap = { edges: Set<number>; vertical: boolean; from: number; to: number }

export const segmentLabelFontSize = "8pt"
/** 8pt in canvas units (px). */
const fontPx = (8 * 96) / 72
/** Distance between baselines: 1.2 times the font size (9.6pt). */
const lineHeightPx = 1.2 * fontPx
/** Clearance between upright text on a vertical run and the stroke ends above and below it. */
const uprightClearancePx = 0.25 * fontPx
/** An edge is horizontal (vertical) when both ends share one y (x) within this tolerance. It only absorbs rounding. */
const flatTolerance = 0.05

export interface SegmentLabelHost {
	/** Redraw the owner. The owner's redraw calls SegmentLabels.layout. */
	redraw(): void
	/** Color and opacity of the label text. */
	labelStyle(): { color: string; opacity: number }
	/** How text is drawn on vertical runs. */
	verticalOrientation(): VerticalLabelOrientation
	/** Called after the editor changes a label. */
	labelsChanged?(): void
}

function labelKey(segment: number, vertical: boolean): string {
	return segment + (vertical ? "v" : "h")
}

function parseLabelKey(key: string): { segment: number; vertical: boolean } {
	return { segment: Number.parseInt(key, 10), vertical: key.endsWith("v") }
}

function normalizeLineBreaks(text: string): string {
	return text.replace(/\r\n?/g, "\n")
}

function splitLines(text: string): string[] {
	return normalizeLineBreaks(text).split("\n")
}

/** A line with no visible character does not count when the block is centered. */
function hasInk(line: string): boolean {
	return /\S/.test(line)
}

function edgeCount(points: XY[], closed: boolean): number {
	if (points.length < 2) {
		return 0
	}
	return closed ? points.length : points.length - 1
}

function edgeEnds(points: XY[], edge: number): [XY, XY] {
	return [points[edge], points[(edge + 1) % points.length]]
}

function samePoint(a: XY, b: XY): boolean {
	return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
}

enum EdgeKind {
	Sloped = -1,
	ZeroLength = 0,
	Horizontal = 1,
	Vertical = 2,
}

function edgeKind(a: XY, b: XY): EdgeKind {
	const dx = Math.abs(b.x - a.x)
	const dy = Math.abs(b.y - a.y)
	if (dx <= flatTolerance && dy <= flatTolerance) {
		return EdgeKind.ZeroLength
	}
	if (dy <= flatTolerance) {
		return EdgeKind.Horizontal
	}
	if (dx <= flatTolerance) {
		return EdgeKind.Vertical
	}
	return EdgeKind.Sloped
}

/**
 * Maximal runs of consecutive horizontal edges and of consecutive vertical edges, in outline order.
 * Zero-length edges inside a run do not split it.
 */
export function labelRuns(points: XY[], closed: boolean): LabelRun[] {
	const count = edgeCount(points, closed)
	if (count == 0) {
		return []
	}
	const kind: EdgeKind[] = []
	for (let edge = 0; edge < count; edge++) {
		const [a, b] = edgeEnds(points, edge)
		kind.push(edgeKind(a, b))
	}
	let start = 0
	if (closed) {
		// start where the direction changes, so a run that passes point 0 is not split in two
		const turns = kind.map((value, edge) => ({ value, edge })).filter((item) => item.value != EdgeKind.ZeroLength)
		if (turns.length == 0) {
			return []
		}
		const turn = turns.find((item, index) => item.value != turns.at(index - 1).value)
		start = turn ? turn.edge : 0
	}
	const runs: LabelRun[] = []
	let edges: number[] = []
	let runKind = EdgeKind.ZeroLength
	const finishRun = () => {
		if (edges.length > 0 && (runKind == EdgeKind.Horizontal || runKind == EdgeKind.Vertical)) {
			const vertical = runKind == EdgeKind.Vertical
			let from = Infinity
			let to = -Infinity
			for (const edge of edges) {
				for (const point of edgeEnds(points, edge)) {
					const along = vertical ? point.y : point.x
					from = Math.min(from, along)
					to = Math.max(to, along)
				}
			}
			const first = edgeEnds(points, edges[0])[0]
			runs.push({ vertical, at: vertical ? first.x : first.y, from, to, edges })
		}
		edges = []
		runKind = EdgeKind.ZeroLength
	}
	for (let step = 0; step < count; step++) {
		const edge = (start + step) % count
		const value = kind[edge]
		if (value == EdgeKind.ZeroLength) {
			if (edges.length > 0) {
				edges.push(edge)
			}
			continue
		}
		if (value == runKind) {
			edges.push(edge)
			continue
		}
		finishRun()
		if (value != EdgeKind.Sloped) {
			runKind = value
			edges = [edge]
		}
	}
	finishRun()
	return runs
}

/** Pieces of [t0, t1] outside [gapStart, gapEnd], in the direction from t0 to t1. */
function subtractInterval(t0: number, t1: number, gapStart: number, gapEnd: number): [number, number][] {
	const direction = Math.sign(t1 - t0) || 1
	const low = Math.min(t0, t1)
	const high = Math.max(t0, t1)
	const pieces: [number, number][] = []
	if (low < gapStart - 1e-6) {
		const end = Math.min(high, gapStart)
		if (end - low > 1e-6) {
			pieces.push(direction > 0 ? [low, end] : [end, low])
		}
	}
	if (high > gapEnd + 1e-6) {
		const begin = Math.max(low, gapEnd)
		if (high - begin > 1e-6) {
			pieces.push(direction > 0 ? [begin, high] : [high, begin])
		}
	}
	if (direction < 0) {
		pieces.reverse()
	}
	return pieces
}

/** The outline as polylines with the gaps removed. Corners outside the gaps stay joined. */
export function outlinePieces(points: XY[], closed: boolean, gaps: LabelGap[]): XY[][] {
	const count = edgeCount(points, closed)
	const pieces: XY[][] = []
	const state: { current: XY[] | null } = { current: null }
	const add = (from: XY, to: XY) => {
		if (samePoint(from, to)) {
			return
		}
		const current = state.current
		if (current && samePoint(current[current.length - 1], from)) {
			current.push(to)
		} else {
			if (current) {
				pieces.push(current)
			}
			state.current = [from, to]
		}
	}
	for (let edge = 0; edge < count; edge++) {
		const [a, b] = edgeEnds(points, edge)
		// labels on neighboring edges of one straight run can both cut this edge
		const edgeGaps = gaps.filter((item) => item.edges.has(edge))
		const vertical = edgeGaps[0]?.vertical ?? false
		const along = (point: XY) => (vertical ? point.y : point.x)
		if (edgeGaps.length == 0 || Math.abs(along(b) - along(a)) < 1e-9) {
			add(a, b)
			continue
		}
		const pointAt = (t: number): XY =>
			vertical ?
				{ x: a.x + ((b.x - a.x) * (t - a.y)) / (b.y - a.y), y: t }
			:	{ x: t, y: a.y + ((b.y - a.y) * (t - a.x)) / (b.x - a.x) }
		let kept: [number, number][] = [[along(a), along(b)]]
		for (const gap of edgeGaps) {
			kept = kept.flatMap(([t0, t1]) => subtractInterval(t0, t1, gap.from, gap.to))
		}
		for (const [t0, t1] of kept) {
			add(pointAt(t0), pointAt(t1))
		}
	}
	if (state.current) {
		pieces.push(state.current)
	}
	if (closed && pieces.length > 1 && samePoint(pieces[pieces.length - 1].at(-1), pieces[0][0])) {
		const last = pieces.pop()
		pieces[0] = last.concat(pieces[0].slice(1))
	}
	return pieces
}

export function piecesPathData(pieces: XY[][], closeLoop = false): string {
	return pieces
		.map((piece) => "M " + piece.map((point) => `${point.x} ${point.y}`).join(" L ") + (closeLoop ? " Z" : ""))
		.join(" ")
}

function distanceToSegment(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
	const dx = x1 - x0
	const dy = y1 - y0
	const lengthSquared = dx * dx + dy * dy
	if (lengthSquared < 1e-9) {
		return Math.hypot(px - x0, py - y0)
	}
	const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / lengthSquared))
	return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy))
}

/**
 * The outline edge closest to a point on screen, among edges with length (every such edge can carry a label).
 * Distance is in screen pixels.
 */
export function nearestEdge(
	points: XY[],
	closed: boolean,
	clientX: number,
	clientY: number
): { edge: number; distance: number } | null {
	const count = edgeCount(points, closed)
	const matrix = (CanvasController.instance.canvas.node as SVGSVGElement).getScreenCTM()
	if (count == 0 || !matrix) {
		return null
	}
	const screen = points.map((point) => new DOMPoint(point.x, point.y).matrixTransform(matrix))
	let best = -1
	let bestDistance = Infinity
	for (let edge = 0; edge < count; edge++) {
		const [start, end] = edgeEnds(points, edge)
		if (edgeKind(start, end) == EdgeKind.ZeroLength) {
			// a zero-length edge at a node carries no label; the edges beside it get the click
			continue
		}
		const [a, b] = edgeEnds(screen, edge)
		const distance = distanceToSegment(clientX, clientY, a.x, a.y, b.x, b.y)
		if (distance < bestDistance) {
			bestDistance = distance
			best = edge
		}
	}
	if (best < 0) {
		return null
	}
	return { edge: best, distance: bestDistance }
}

/**
 * Baselines of the lines, one line height apart, with the ink of the block centered on `centerY`.
 * Lines without ink do not count for centering, so for one line this is the ink of that line centered on
 * `centerY`. `top` and `bottom` are the ink extents of the block.
 */
function blockBaselines(lines: string[], centerY: number): { baselines: number[]; top: number; bottom: number } {
	// extents relative to the first baseline
	let low = Infinity
	let high = -Infinity
	lines.forEach((line, index) => {
		if (!hasInk(line)) {
			return
		}
		const metrics = getTextMetrics(line, segmentLabelFontSize)
		const ascent = metrics.actualBoundingBoxAscent || metrics.fontBoundingBoxAscent || 0
		const descent = metrics.actualBoundingBoxDescent || metrics.fontBoundingBoxDescent || 0
		low = Math.min(low, index * lineHeightPx - ascent)
		high = Math.max(high, index * lineHeightPx + descent)
	})
	if (low > high) {
		// no ink yet (an empty label being typed): center the font boxes of the lines
		const font = getTextMetrics("Hg", segmentLabelFontSize)
		low = -(font.fontBoundingBoxAscent || 0.8 * fontPx)
		high = (lines.length - 1) * lineHeightPx + (font.fontBoundingBoxDescent || 0.2 * fontPx)
	}
	const first = centerY - (low + high) / 2
	return {
		baselines: lines.map((_, index) => first + index * lineHeightPx),
		top: first + low,
		bottom: first + high,
	}
}

/** An edge that can carry a label: a horizontal or vertical edge (part of a run), or a sloped straight segment. */
type LabelSpot = {
	edge: number
	/** the horizontal or vertical run that holds the edge; null for a sloped edge */
	run: LabelRun | null
	/** the axis of the edge's own label key: vertical runs, and sloped edges steeper than 45° */
	vertical: boolean
}

type RenderedLabel = { text: string; sourceWidth: number; align: TextAlign; group: SVG.G; bounds: SVG.Box }

type Placement = {
	rendered?: RenderedLabel
	key: string
	spot?: LabelSpot
	/** the drawn edge that carries the label */
	edge?: number
	center: XY
	/** unit vector along the edge, from its first node to its second */
	direction?: XY
	lines: string[]
	/** advance width of the widest line */
	width: number
	/** baseline of each line in the text's own frame, before the turn */
	baselines: number[]
	/** ink extents of the block in the text's own frame */
	top: number
	bottom: number
	/** turn of the text about the center in degrees, clockwise on the canvas; 0 for level text */
	turn: number
	/** the text runs along the edge (level text on a horizontal edge, or in-line text); false for upright text */
	along?: boolean
}

/** Halfway between the two nodes of `edge`; on the line of its run for a horizontal or vertical edge. */
function edgeCenter(spot: LabelSpot, nodes: XY[]): XY {
	const [a, b] = edgeEnds(nodes, spot.edge)
	const run = spot.run
	if (!run) {
		return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
	}
	const middle = run.vertical ? (a.y + b.y) / 2 : (a.x + b.x) / 2
	return run.vertical ? { x: run.at, y: middle } : { x: middle, y: run.at }
}

function edgeDirection(nodes: XY[], edge: number): XY {
	const [a, b] = edgeEnds(nodes, edge)
	const length = Math.hypot(b.x - a.x, b.y - a.y)
	return length > 0 ? { x: (b.x - a.x) / length, y: (b.y - a.y) / length } : { x: 1, y: 0 }
}

/**
 * Turn of the label text, and whether it runs along the edge. Level text on a horizontal run. On a vertical run
 * or a sloped edge, normal text stays level and upright; in-line text turns with the edge, in [-120°, 60°) so
 * it never reads upside down and, within 30° of vertical, reads from bottom to top like a vertical label.
 */
function textTurn(
	spot: LabelSpot,
	direction: XY,
	orientation: VerticalLabelOrientation
): { turn: number; along: boolean } {
	if (spot.run && !spot.run.vertical) {
		return { turn: 0, along: true }
	}
	if (orientation == "normal") {
		return { turn: 0, along: false }
	}
	if (spot.run) {
		return { turn: -90, along: true }
	}
	let turn = (Math.atan2(direction.y, direction.x) * 180) / Math.PI
	while (turn >= 60) {
		turn -= 180
	}
	while (turn < -120) {
		turn += 180
	}
	// drop floating-point noise (for example -45.00000000000001) from the drawing and its export
	return { turn: Math.round(turn * 1e6) / 1e6, along: true }
}

/**
 * The runs of an outline, the wire segment of each edge, the segments drawn as two legs, and the edges that can
 * carry a label in outline order: horizontal and vertical edges with length, and sloped edges of straight segments.
 */
type OutlineAnalysis = { runs: LabelRun[]; edgeSegments: number[]; bentSegments: Set<number>; spots: LabelSpot[] }

function analyzeOutline(points: XY[], closed: boolean, edgeSegment: (edge: number) => number): OutlineAnalysis {
	const count = edgeCount(points, closed)
	const edgeSegments: number[] = []
	const legs = new Map<number, number>()
	const kinds: EdgeKind[] = []
	for (let edge = 0; edge < count; edge++) {
		const segment = edgeSegment(edge)
		edgeSegments.push(segment)
		const [a, b] = edgeEnds(points, edge)
		const kind = edgeKind(a, b)
		kinds.push(kind)
		if (kind != EdgeKind.ZeroLength) {
			legs.set(segment, (legs.get(segment) ?? 0) + 1)
		}
	}
	const bentSegments = new Set([...legs].filter(([, legCount]) => legCount > 1).map(([segment]) => segment))
	const runs = labelRuns(points, closed)
	const runOf = new Map<number, LabelRun>()
	for (const run of runs) {
		for (const edge of run.edges) {
			runOf.set(edge, run)
		}
	}
	const spots: LabelSpot[] = []
	for (let edge = 0; edge < count; edge++) {
		const kind = kinds[edge]
		if ((kind == EdgeKind.Horizontal || kind == EdgeKind.Vertical) && runOf.has(edge)) {
			spots.push({ edge, run: runOf.get(edge), vertical: kind == EdgeKind.Vertical })
		} else if (kind == EdgeKind.Sloped && !bentSegments.has(edgeSegments[edge])) {
			const [a, b] = edgeEnds(points, edge)
			spots.push({ edge, run: null, vertical: Math.abs(b.y - a.y) > Math.abs(b.x - a.x) })
		}
	}
	return { runs, edgeSegments, bentSegments, spots }
}

/**
 * Label keys that may show on an edge, in order of preference. A segment drawn as one edge keeps its label
 * whatever axis the label was made on, so the label follows when that edge turns. A bent segment has a leg
 * on each axis, and a label belongs to the leg on its own axis.
 */
function edgeKeys(analysis: OutlineAnalysis, edge: number, vertical: boolean): string[] {
	const segment = analysis.edgeSegments[edge]
	const own = labelKey(segment, vertical)
	return analysis.bentSegments.has(segment) ? [own] : [own, labelKey(segment, !vertical)]
}

/** The spot where the label `key` can show, or null. */
function keyPlace(analysis: OutlineAnalysis, key: string): LabelSpot | null {
	return analysis.spots.find((spot) => edgeKeys(analysis, spot.edge, spot.vertical).includes(key)) ?? null
}

/** Parameter range [low, high] along `direction` from `center` inside the box, or null if the line misses it. */
function lineInBox(
	center: XY,
	direction: XY,
	box: { left: number; right: number; top: number; bottom: number }
): [number, number] | null {
	let low = -Infinity
	let high = Infinity
	const slabs: [number, number, number, number][] = [
		[center.x, direction.x, box.left, box.right],
		[center.y, direction.y, box.top, box.bottom],
	]
	for (const [start, step, min, max] of slabs) {
		if (Math.abs(step) < 1e-12) {
			if (start < min || start > max) {
				return null
			}
			continue
		}
		const t1 = (min - start) / step
		const t2 = (max - start) / step
		low = Math.max(low, Math.min(t1, t2))
		high = Math.min(high, Math.max(t1, t2))
	}
	return high > low ? [low, high] : null
}

type GapInput = Pick<Placement, "spot" | "edge" | "center" | "direction" | "width" | "top" | "bottom" | "along">

/** The part of the run the label text covers. Text wider than its edge also cuts the next edges of the run. */
function labelGap(placed: GapInput): LabelGap | null {
	const { spot, center } = placed
	const run = spot.run
	if (!run) {
		return slopedGap(placed)
	}
	const edges = new Set(run.edges)
	if (placed.along) {
		if (placed.width <= 0) {
			return null
		}
		const middle = run.vertical ? center.y : center.x
		return { edges, vertical: run.vertical, from: middle - placed.width / 2, to: middle + placed.width / 2 }
	}
	// upright text on a vertical run: the stroke stops a clearance above and below the ink
	if (!(placed.bottom > placed.top)) {
		return null
	}
	return { edges, vertical: true, from: placed.top - uprightClearancePx, to: placed.bottom + uprightClearancePx }
}

/**
 * The part of a sloped edge the label covers, as an interval on x (or on y for an edge steeper than 45°).
 * In-line text covers its width along the edge. Upright text covers the stretch of the edge that passes under
 * the text, with the upright clearance above and below the ink.
 */
function slopedGap(placed: GapInput): LabelGap | null {
	const { center, direction } = placed
	if (placed.width <= 0) {
		return null
	}
	let range: [number, number] | null
	if (placed.along) {
		range = [-placed.width / 2, placed.width / 2]
	} else {
		if (!(placed.bottom > placed.top)) {
			return null
		}
		range = lineInBox(center, direction, {
			left: center.x - placed.width / 2,
			right: center.x + placed.width / 2,
			top: placed.top - uprightClearancePx,
			bottom: placed.bottom + uprightClearancePx,
		})
		if (!range) {
			return null
		}
	}
	const onX = Math.abs(direction.x) >= Math.abs(direction.y)
	const start = onX ? center.x + range[0] * direction.x : center.y + range[0] * direction.y
	const end = onX ? center.x + range[1] * direction.x : center.y + range[1] * direction.y
	return { edges: new Set([placed.edge]), vertical: !onX, from: Math.min(start, end), to: Math.max(start, end) }
}

/** Label texts of one object, their drawing, and the on-canvas editor. */
export class SegmentLabels {
	private readonly texts = new Map<string, string>()
	private readonly elements = new Map<string, SVG.Text>()
	private placements: Placement[] = []
	private readonly renderedLabels = new Map<string, RenderedLabel>()
	private nodeCount = 0
	/** the outline as laid out last */
	private analysis: OutlineAnalysis = { runs: [], edgeSegments: [], bentSegments: new Set(), spots: [] }

	private editing: string | null = null
	/** the label opened last by a double-click; the Label field edits it while its run exists */
	private picked: string | null = null
	private input: HTMLTextAreaElement | null = null
	private previousText = ""
	private fontAscent = 0
	private fontDescent = 0
	private frame = 0

	public constructor(
		private readonly group: SVG.G,
		private readonly host: SegmentLabelHost
	) {}

	public get(key: string): string {
		return this.texts.get(key) ?? ""
	}

	public set(key: string, text: string): void {
		if (text) {
			this.texts.set(key, normalizeLineBreaks(text))
		} else {
			this.texts.delete(key)
		}
	}

	public hasText(): boolean {
		return this.texts.size > 0
	}

	/**
	 * True if a label with text shows on a vertical or sloped edge in the last layout. The in-line or normal
	 * orientation applies to those labels.
	 */
	public hasTurnableLabel(): boolean {
		return this.placements.some(
			(item) => item.spot && !(item.spot.run && !item.spot.run.vertical) && this.get(item.key) !== ""
		)
	}

	public isEditing(): boolean {
		return this.input != null
	}

	public toJson(): SegmentLabelSave[] | undefined {
		const labels = [...this.texts.entries()].filter(([key]) => !isNode(key))
		if (!labels.length) return undefined
		return labels
			.map(([key, text]) => ({ ...parseLabelKey(key), text }))
			.sort((first, second) => first.segment - second.segment || Number(first.vertical) - Number(second.vertical))
			.map(({ segment, vertical, text }) => (vertical ? { segment, text, vertical: true } : { segment, text }))
	}

	public hasNodeLabel(point: number) {
		return this.texts.has(nodeKey(point, this.nodeCount))
	}

	public nodeLabels(): NodeLabelSave[] {
		const result: NodeLabelSave[] = []
		for (let point = 0; point < this.nodeCount; point++) {
			const text = this.get(nodeKey(point, this.nodeCount))
			if (text) result.push({ point, text })
		}
		return result
	}

	public fromJson(saved: SegmentLabelSave[] | undefined, nodes: NodeLabelSave[] = [], count = 0): void {
		this.texts.clear()
		this.nodeCount = count
		for (const entry of nodes ?? []) {
			if (
				Number.isInteger(entry?.point) &&
				entry.point >= 0 &&
				entry.point < count &&
				typeof entry.text === "string"
			) {
				this.set(nodeKey(entry.point, count), entry.text)
			}
		}
		for (const entry of saved ?? []) {
			if (entry && Number.isInteger(entry.segment) && typeof entry.text == "string" && entry.text !== "") {
				this.texts.set(labelKey(entry.segment, entry.vertical === true), normalizeLineBreaks(entry.text))
			}
		}
	}

	/** After a quarter turn each leg changes axis. Keep every label on its leg. */
	public swapAxes(): void {
		this.rekey((key) => {
			if (isNode(key)) return key
			const { segment, vertical } = parseLabelKey(key)
			return labelKey(segment, !vertical)
		})
	}

	/**
	 * The label that shows on wire segment `segment` while that segment is drawn as one edge on the `vertical`
	 * axis: the label on that axis, else the label on the other axis. Null when the segment has no label.
	 */
	public straightSegmentLabel(segment: number, vertical: boolean): LabelSlot | null {
		if (this.texts.has(labelKey(segment, vertical))) {
			return { segment, vertical }
		}
		if (this.texts.has(labelKey(segment, !vertical))) {
			return { segment, vertical: !vertical }
		}
		return null
	}

	/** True if a label is keyed to wire segment `segment`. */
	public hasLabelOnSegment(segment: number): boolean {
		return [...this.texts.keys()].some((key) => !isNode(key) && parseLabelKey(key).segment == segment)
	}

	/**
	 * Move the label at `from` to `to`, when a corner added or removed puts its leg in another segment.
	 * Returns false, and changes nothing, when `from` has no label or `to` already has one.
	 */
	public moveLabel(from: LabelSlot, to: LabelSlot): boolean {
		const source = labelKey(from.segment, from.vertical)
		const target = labelKey(to.segment, to.vertical)
		if (source === target || !this.texts.has(source) || this.texts.has(target)) {
			return false
		}
		// a hidden text element left on the target key by an earlier label
		this.elements.get(target)?.remove()
		this.elements.delete(target)
		this.rekey((key) => (key === source ? target : key))
		return true
	}

	/** Move the labels of segment `from` to segment `to`, each on its own axis, where `to` has none on that axis. */
	public moveSegmentLabels(from: number, to: number): void {
		for (const vertical of [false, true]) {
			this.moveLabel({ segment: from, vertical }, { segment: to, vertical })
		}
	}

	/** Rename label keys, with their drawn text, the open editor, and the double-clicked pick. */
	private rekey(map: (key: string) => string): void {
		const entries = [...this.texts.entries()]
		this.texts.clear()
		for (const [key, text] of entries) {
			this.texts.set(map(key), text)
		}
		const elements = [...this.elements.entries()]
		this.elements.clear()
		for (const [key, element] of elements) {
			this.elements.set(map(key), element)
		}
		if (this.editing != null) {
			this.editing = map(this.editing)
		}
		if (this.picked != null) {
			this.picked = map(this.picked)
		}
	}

	/**
	 * The label the right-pane Label field edits. After a double-click, the label of the edge that was
	 * double-clicked, while that edge exists. Otherwise the first label shown in the last layout, else the first
	 * horizontal run, else the first vertical run, else the first sloped edge.
	 */
	public primaryKey(): string {
		const picked = this.pickedKey()
		if (picked != null) {
			return picked
		}
		const shown = this.placements.find((item) => this.get(item.key) !== "")
		if (shown) {
			return shown.key
		}
		const runs = this.analysis.runs
		const run = runs.find((item) => !item.vertical) ?? runs[0]
		if (run) {
			return edgeKeys(this.analysis, run.edges[0], run.vertical)[0]
		}
		const spot = this.analysis.spots[0]
		return spot ? edgeKeys(this.analysis, spot.edge, spot.vertical)[0] : labelKey(0, false)
	}

	/** The edge whose label the Label field edits, or null if no edge can carry a label. */
	public primaryEdge(): number | null {
		const key = this.primaryKey()
		const placed = this.placements.find((item) => item.key === key)
		if (placed) {
			return placed.edge
		}
		return keyPlace(this.analysis, key)?.edge ?? null
	}

	/**
	 * The label on the edge that holds the double-clicked label in the last layout: the label shown there
	 * (the double-clicked one unless another label took that edge), or the double-clicked key when the edge
	 * shows none. Null when nothing was double-clicked, or when that segment no longer has an edge for the label.
	 */
	private pickedKey(): string | null {
		const key = this.picked
		if (key == null) {
			return null
		}
		if (isNode(key)) return key === "node-end" || Number(key.slice(5)) < this.nodeCount - 1 ? key : null
		const place = keyPlace(this.analysis, key)
		if (!place) {
			return null
		}
		return this.placements.find((item) => item.edge === place.edge)?.key ?? key
	}

	/**
	 * The label that shows on each edge that can carry one, in outline order. Each edge shows at most one
	 * label; the label being edited takes its edge.
	 */
	private owners(analysis: OutlineAnalysis, editing: string | null): { spot: LabelSpot; key: string }[] {
		const used = new Set<string>()
		const owned: { spot: LabelSpot; key: string }[] = []
		for (const spot of analysis.spots) {
			const candidates = edgeKeys(analysis, spot.edge, spot.vertical)
			const owner =
				editing != null && candidates.includes(editing) ?
					editing
				:	candidates.find((key) => this.get(key) !== "" && !used.has(key))
			if (owner == undefined || used.has(owner)) {
				continue
			}
			used.add(owner)
			owned.push({ spot, key: owner })
		}
		return owned
	}

	/** Measure the same SVG group during editing, after commit and on export. */
	private renderLabel(key: string, text: string, align = TextAlign.CENTER): RenderedLabel | undefined {
		if (!text) return
		const cached = this.renderedLabels.get(key)
		if (cached?.text === text && cached.align === align) return cached
		if (!isNode(key)) {
			if (!text.includes("$") && !text.includes("\\(")) return
			if (!new MathjaxParser().parse(text).some((section) => section.type === "inline")) return
		}
		cached?.group.remove()
		const group = convertTextToNativeSVGText({
			text,
			align,
			justify: TextJustify.START,
			fontSize: isNode(key) ? defaultFontPt : segmentLabelFontSize,
			color: "currentColor",
		})
		group.addClass(isNode(key) ? "node-label" : "segment-label").attr("pointer-events", "none")
		this.group.add(group)
		const fontSize = isNode(key) ? defaultFontPt + "pt" : segmentLabelFontSize
		const sourceWidth = Math.max(...splitLines(text).map((line) => getTextMetrics(line, fontSize).width))
		const label = { text, align, group, bounds: group.bbox(), sourceWidth }
		this.renderedLabels.set(key, label)
		return label
	}

	/** Only explicit wire points have handles. Skip the implicit elbow of a two-leg segment. */
	private layoutNodes(points: XY[]) {
		const segments = this.analysis.edgeSegments
		this.nodeCount = (segments.at(-1) ?? -1) + 2
		if (points.length < 2 || (!this.editing && !this.hasText())) return
		for (let i = 0; i < points.length; i++) {
			if (i && segments[i] === segments[i - 1]) continue
			const key = nodeKey(segments[i] ?? this.nodeCount - 1, this.nodeCount)
			const text = this.get(key)
			if (!text && key !== this.editing) continue
			const side = outward(points, i)
			const align =
				side.x < 0 ? TextAlign.RIGHT
				: side.x > 0 ? TextAlign.LEFT
				: TextAlign.CENTER
			const rendered = this.renderLabel(key, text, align)
			const width = rendered?.bounds.w ?? 0
			const height = rendered?.bounds.h ?? (defaultFontPt * 96) / 72
			const center = {
				x: points[i].x + side.x * (nodeSep + width / 2),
				y: points[i].y + side.y * (nodeSep + height / 2),
			}
			this.placements.push({
				key,
				center,
				rendered,
				lines: splitLines(text),
				width,
				turn: 0,
				baselines: [],
				top: center.y - height / 2,
				bottom: center.y + height / 2,
			})
		}
	}

	public editNode(point: number): boolean {
		if (point < 0 || point >= this.nodeCount) return false
		this.openEditor(nodeKey(point, this.nodeCount))
		return true
	}

	/**
	 * Place the labels on `points` (the drawn stroke) and return the parts of the stroke to leave out.
	 * edgeSegment(edge) gives the wire segment of each edge. `nodes` are the same points before arrowheads
	 * shorten the stroke; each label is centered between the nodes of its edge.
	 */
	public layout(
		points: XY[],
		closed: boolean,
		edgeSegment: (edge: number) => number,
		nodes: XY[] = points
	): LabelGap[] {
		this.analysis = analyzeOutline(points, closed, edgeSegment)
		const centers = nodes.length == points.length ? nodes : points
		const orientation = this.host.verticalOrientation()
		this.placements = []
		const gaps: LabelGap[] = []
		for (const { spot, key } of this.owners(this.analysis, this.editing)) {
			const text = this.get(key)
			const lines = splitLines(text)
			const rendered = this.renderLabel(key, text)
			const width =
				rendered ? rendered.bounds.w + 0.4 * fontPx
				: text ? Math.max(0, ...this.measureLines(key, lines))
				: 0
			const center = edgeCenter(spot, centers)
			const direction = edgeDirection(centers, spot.edge)
			const block =
				rendered ?
					{ baselines: [], top: center.y - rendered.bounds.h / 2, bottom: center.y + rendered.bounds.h / 2 }
				:	blockBaselines(lines, center.y)
			const placed: Placement = {
				key,
				spot,
				edge: spot.edge,
				center,
				direction,
				lines,
				rendered,
				width,
				baselines: block.baselines,
				top: block.top,
				bottom: block.bottom,
				...textTurn(spot, direction, orientation),
			}
			this.placements.push(placed)
			const gap = labelGap(placed)
			if (gap) {
				gaps.push(gap)
			}
		}
		this.layoutNodes(centers)
		this.drawTexts()
		if (this.input) {
			this.layoutEditor()
		}
		return gaps
	}

	/** Open the editor on `edge` if it can carry a label, as laid out last. */
	public editEdge(edge: number): boolean {
		const spot = this.analysis.spots.find((item) => item.edge === edge)
		if (!spot) {
			return false
		}
		const placed = this.placements.find((item) => item.edge === edge)
		this.openEditor(placed ? placed.key : edgeKeys(this.analysis, edge, spot.vertical)[0])
		return true
	}

	/** Close the editor. Enter, a click elsewhere, or leaving the field keeps the text. Escape restores it. */
	public finishEdit(save: boolean): void {
		const input = this.input
		if (!input) {
			return
		}
		const key = this.editing
		this.input = null
		this.editing = null
		document.removeEventListener("pointerdown", this.onPointerDownOutside, true)
		cancelAnimationFrame(this.frame)
		if (!save) {
			this.set(key, this.previousText)
		}
		input.remove()
		this.host.redraw()
		this.host.labelsChanged?.()
		if (save && this.get(key) !== this.previousText) {
			Undo.addState()
		}
	}

	/** Remove the editor without saving or redrawing. For an object that is being removed. */
	public cancelEdit(): void {
		const input = this.input
		if (!input) {
			return
		}
		this.set(this.editing, this.previousText)
		this.input = null
		this.editing = null
		document.removeEventListener("pointerdown", this.onPointerDownOutside, true)
		cancelAnimationFrame(this.frame)
		input.remove()
	}

	private element(key: string): SVG.Text {
		let element = this.elements.get(key)
		if (!element) {
			element = this.group.text("")
			element.addClass("segment-label")
			element.attr({
				"font-family": textFontFamily,
				"font-size": segmentLabelFontSize,
				"text-anchor": "middle",
			})
			element.node.style.pointerEvents = "none"
			this.elements.set(key, element)
		}
		return element
	}

	/**
	 * One text node for a single line, as labels were drawn before line breaks existed; one tspan per line
	 * otherwise. textContent keeps svg.js from managing the lines; its tspans keep a stale x after a move.
	 */
	private renderLines(element: SVG.Text, lines: string[]): void {
		const node = element.node
		if (lines.length == 1) {
			if (node.childElementCount > 0 || node.textContent !== lines[0]) {
				node.textContent = lines[0]
			}
			return
		}
		const spans = Array.from(node.children)
		if (spans.length != lines.length || node.childNodes.length != lines.length) {
			node.textContent = ""
			for (const line of lines) {
				const span = document.createElementNS("http://www.w3.org/2000/svg", "tspan")
				span.textContent = line
				node.appendChild(span)
			}
			return
		}
		lines.forEach((line, index) => {
			if (spans[index].textContent !== line) {
				spans[index].textContent = line
			}
		})
	}

	/** Advance width of each line. */
	private measureLines(key: string, lines: string[]): number[] {
		const element = this.element(key)
		this.renderLines(element, lines)
		element.show()
		const nodes = lines.length == 1 ? [element.node] : Array.from(element.node.children)
		return lines.map((line, index) => {
			let length = 0
			try {
				length = (nodes[index] as unknown as SVGTextContentElement).getComputedTextLength()
			} catch {
				// not laid out yet
			}
			return (
				length > 0 ? length
				: line ? getTextMetrics(line, segmentLabelFontSize).width
				: 0
			)
		})
	}

	private drawTexts(): void {
		const style = this.host.labelStyle()
		const shown = new Set<string>()
		for (const placed of this.placements) {
			if (!this.get(placed.key)) {
				continue
			}
			if (placed.rendered) {
				const { group, bounds } = placed.rendered
				group.attr({
					color: style.color,
					opacity: style.opacity,
					transform: `translate(${placed.center.x} ${placed.center.y}) rotate(${placed.turn}) translate(${-bounds.cx} ${-bounds.cy})`,
				})
				continue
			}
			const element = this.element(placed.key)
			this.renderLines(element, placed.lines)
			element.attr({ x: placed.center.x, y: placed.baselines[0] })
			if (placed.lines.length > 1) {
				Array.from(element.node.children).forEach((span, index) => {
					span.setAttribute("x", String(placed.center.x))
					span.setAttribute("y", String(placed.baselines[index]))
				})
			}
			if (placed.turn != 0) {
				element.node.setAttribute("transform", `rotate(${placed.turn} ${placed.center.x} ${placed.center.y})`)
			} else {
				element.node.removeAttribute("transform")
			}
			element.fill(style.color)
			element.opacity(style.opacity)
			element.show()
			shown.add(placed.key)
		}
		for (const [key, label] of this.renderedLabels) {
			if (!this.placements.some((placed) => placed.rendered === label)) {
				label.group.remove()
				this.renderedLabels.delete(key)
			}
		}
		for (const [key, element] of this.elements) {
			if (!shown.has(key)) {
				element.remove()
				this.elements.delete(key)
			}
		}
	}

	private readonly onPointerDownOutside = (ev: PointerEvent) => {
		// component and canvas presses call preventDefault, so the field does not lose focus on its own
		if (this.input && ev.target !== this.input) {
			this.finishEdit(true)
		}
	}

	private readonly follow = () => {
		if (!this.input) {
			return
		}
		if (!this.placements.some((item) => item.key === this.editing)) {
			this.finishEdit(true)
			return
		}
		this.layoutEditor()
		this.frame = requestAnimationFrame(this.follow)
	}

	/**
	 * Text area over the label. The drawn label shows the text as you type; the field shows the caret and
	 * selection. Shift+Enter starts a new line.
	 */
	private openEditor(key: string): void {
		if (this.input) {
			if (this.editing === key) {
				this.input.focus()
				this.input.select()
				return
			}
			this.finishEdit(true)
		}
		this.picked = key
		this.editing = key
		this.previousText = this.get(key)
		const fontBox = getTextMetrics("Hg", isNode(key) ? defaultFontPt + "pt" : segmentLabelFontSize)
		this.fontAscent = fontBox.fontBoundingBoxAscent || 0.8 * fontPx
		this.fontDescent = fontBox.fontBoundingBoxDescent || 0.2 * fontPx

		const input = document.createElement("textarea")
		input.className = "line-label-editor"
		input.spellcheck = false
		input.wrap = "off"
		input.value = this.previousText
		input.setAttribute("aria-label", "Label")
		input.style.fontFamily = textFontFamily
		input.addEventListener("input", () => {
			this.set(key, input.value)
			this.host.redraw()
		})
		input.addEventListener("keydown", (ev) => {
			ev.stopPropagation()
			if (ev.key == "Enter" && !ev.shiftKey) {
				ev.preventDefault()
				this.finishEdit(true)
			} else if (ev.key == "Escape") {
				ev.preventDefault()
				this.finishEdit(false)
			}
		})
		input.addEventListener("mousedown", (ev) => ev.stopPropagation())
		input.addEventListener("dblclick", (ev) => ev.stopPropagation())
		input.addEventListener("blur", () => this.finishEdit(true))
		document.body.appendChild(input)
		this.input = input
		document.addEventListener("pointerdown", this.onPointerDownOutside, true)

		this.host.redraw()
		this.follow()
		input.focus()
		input.select()
	}

	/**
	 * Put the text area over the drawn lines: same line height, each line centered, the first baseline on
	 * the drawn one. Turned text (in line on a vertical or sloped edge) is turned with the drawing, about the
	 * label center.
	 */
	private layoutEditor(): void {
		const input = this.input
		const placed = this.placements.find((item) => item.key === this.editing)
		if (!input || !placed) {
			return
		}
		const matrix = (CanvasController.instance.canvas.node as SVGSVGElement).getScreenCTM()
		if (!matrix) {
			return
		}
		const scale = Math.hypot(matrix.a, matrix.b) || 1
		const size = isNode(placed.key) ? (defaultFontPt * 96) / 72 : fontPx
		const lineHeight = size * 1.2 * scale
		const height = placed.lines.length * lineHeight
		const center = new DOMPoint(placed.center.x, placed.center.y).matrixTransform(matrix)
		// TeX source is often much wider than its glyphs. Fit the transparent caret
		// and selection layer to the preview without stretching the SVG itself.
		const sourceWidth = placed.rendered?.sourceWidth ?? 0
		const stretch = sourceWidth && placed.rendered.bounds.w ? placed.rendered.bounds.w / sourceWidth : 1
		const width = ((sourceWidth || placed.width) + 2 * size) * scale
		const left = center.x - width / 2
		const top =
			placed.baselines.length ?
				center.y +
				(placed.baselines[0] - placed.center.y) * scale -
				(lineHeight + (this.fontAscent - this.fontDescent) * scale) / 2
			:	center.y - height / 2
		input.style.left = left + "px"
		input.style.top = top + "px"
		input.style.width = width + "px"
		input.style.height = height + "px"
		input.style.lineHeight = lineHeight + "px"
		input.style.fontSize = size * scale + "px"
		input.style.caretColor = this.host.labelStyle().color
		input.style.transformOrigin = `${center.x - left}px ${center.y - top}px`
		input.style.transform = `rotate(${placed.turn}deg) scaleX(${stretch})`
		input.scrollTop = 0
		input.scrollLeft = 0
	}
}
