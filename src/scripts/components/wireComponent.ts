import * as SVG from "@svgdotjs/svg.js"
import {
	bboxFromPoints,
	BooleanProperty,
	CanvasController,
	CircuitComponent,
	ColorProperty,
	defaultStroke,
	MainController,
	PathComponent,
	PathSaveObject,
	PropertyCategories,
	RadioButtonOption,
	RadioButtonProperty,
	SaveController,
	SectionHeaderProperty,
	SelectionController,
	SnapController,
	SnappingInfo,
	SnapPoint,
	Strokable,
	StrokeInfo,
	TextAreaProperty,
	themeInkColor,
	TikzPathCommand,
} from "../internal"
import {
	LabelSlot,
	nearestEdge,
	outlinePieces,
	piecesPathData,
	SegmentLabels,
	SegmentLabelSave,
	tikzPolyline,
	tikzSegmentLabel,
	VerticalLabelOrientation,
} from "../utils/segmentLabels"
import {
	applyWireNodeDragPlan,
	ConnectedNodeDrag,
	ConnectionContacts,
	contactOutline,
	ContactOutline,
	hasContacts,
	jogFraction,
	jogRoute,
	keepStraightEndsStraight,
	LegAxis,
	planWireNodeDrag,
	pointCoincidesWithAny,
	pointTouchesAnyOutline,
	routeKeepingEndAxes,
	wireBendPoints,
	WireBendKind,
	WireNodeDragPlan,
	wireEndLegAxis,
	XY,
} from "../snapDrag/connectedNodeMath"
import { AdjustDragHandler, SnapDragHandler } from "../snapDrag/dragHandlers"
import {
	distancePolylineToBox,
	distanceTrimmedPolylineToBox,
	hitPathFromPolyline,
	lineRectIntersection,
	pointInsideRect,
	resizeSVG,
	selectionSize,
} from "../utils/selectionHelper"

/**
 * how the wire should be drawn. horizontal then vertical, vertical then horizontal or straight
 */
export enum WireDirection {
	Straight = "--",
	HV = "-|",
	VH = "|-",
}

function oppositeDirection(direction: WireDirection): WireDirection {
	switch (direction) {
		case WireDirection.HV:
			return WireDirection.VH
		case WireDirection.VH:
			return WireDirection.HV
		default:
			return WireDirection.Straight
	}
}

function directionOfKind(kind: WireBendKind): WireDirection {
	return (
		kind === "hv" ? WireDirection.HV
		: kind === "vh" ? WireDirection.VH
		: WireDirection.Straight
	)
}

/**
 * a wire has directions between points
 */
export type WireSaveObject = PathSaveObject & {
	directions: WireDirection[]
	startArrow?: string
	endArrow?: string
	stroke?: StrokeInfo
	onlyStraight?: boolean
	/** labels on horizontal and vertical segments, keyed by wire segment (reference point i to i + 1) and leg */
	segmentLabels?: SegmentLabelSave[]
	/**
	 * text on vertical and sloped segments. Written when the wire has a label. Absent on a wire with labels means
	 * in line: saves from before 2026-10-28 wrote only "normal", and in line was the default then. New labels
	 * default to normal.
	 */
	verticalLabelOrientation?: VerticalLabelOrientation
	/**
	 * label text color, or "default" for the theme text color. Written when the wire has a label. The key is
	 * `color` so the theme switch also swaps it in undo states and the copy buffer. Older saves have none:
	 * their labels used the stroke color.
	 */
	segmentLabelStyle?: { color: string }
	/** older saves: one label for a wire that is horizontal end to end */
	lineLabel?: string
}

const stealthArrow = { tikz: "stealth", setBack: 0.5 }

/**
 * The drawn point the arrowhead at the start (or end) node points from: the nearest one farther than `hidden` from
 * the node. A leg shorter than that lies under the arrowhead (a node a fraction of a pixel off the other end's
 * level, or a save's rounding), so it does not turn the arrowhead 90°. When no point is that far, the nearest point
 * not on the node; null when the whole wire has no length.
 */
function drawnNeighbor(points: SVG.Point[], atStart: boolean, hidden = 0): SVG.Point | null {
	if (points.length < 2) {
		return null
	}
	const tip = atStart ? points[0] : points[points.length - 1]
	let nearest: SVG.Point | null = null
	for (let step = 1; step < points.length; step++) {
		const point = atStart ? points[step] : points[points.length - 1 - step]
		const distance = Math.hypot(point.x - tip.x, point.y - tip.y)
		if (distance > hidden) {
			return point.clone()
		}
		if (!nearest && distance > 1e-6) {
			nearest = point
		}
	}
	return nearest ? nearest.clone() : null
}

/** Pull the stroke back from an arrow tip toward `reference` by `distance`. Drawn points on the tip move with it. */
function pullBackFromTip(points: SVG.Point[], atStart: boolean, reference: SVG.Point, distance: number): void {
	const tipIndex = atStart ? 0 : points.length - 1
	const tip = points[tipIndex]
	const direction = reference.sub(tip)
	const length = direction.abs()
	if (length == 0) {
		return
	}
	const moved = tip.add(direction.div(length).mul(distance))
	for (let index = tipIndex; index >= 0 && index < points.length; index += atStart ? 1 : -1) {
		if (Math.hypot(points[index].x - tip.x, points[index].y - tip.y) > 1e-6) {
			break
		}
		points[index] = moved.clone()
	}
}

// left to right in the pane; the first is the default for new labels
const verticalLabelOptions: RadioButtonOption[] = [
	{ key: "normal", name: "Normal", isMaterialSymbol: false },
	{ key: "inline", name: "In line", isMaterialSymbol: false },
]
/**
 * The component responsible for multi segmented wires (polylines)/wires
 */
export class WireComponent extends Strokable(PathComponent) {
	private static jsonID = "wire"
	static {
		CircuitComponent.jsonSaveMap.set(WireComponent.jsonID, WireComponent)
	}

	/**
	 * the wire directions when drawing
	 */
	private wireDirections: WireDirection[]

	// useful for placing
	private previousPlacingDirection = new SVG.Point(1, 0)

	// essentially the main visualisation
	private wire: SVG.Path
	// filled hit region around the wire (not a stroke: short horizontals have a 0-height bbox)
	private draggableWire: SVG.Path

	// the svg elements where adjusting the wire is possible
	private adjustmentPoints: SVG.Element[] = []

	private arrowEndOn: BooleanProperty
	private arrowStartOn: BooleanProperty
	private startArrowElement: SVG.Element
	private endArrowElement: SVG.Element

	private onlyStraight: boolean
	private defaultArrowHead: boolean
	// labels on the segments (horizontal, vertical, or sloped straight); the right-pane Label field edits the one
	// double-clicked last
	private segmentLabels: SegmentLabels
	private labelProperty: TextAreaProperty
	// color of every label on the wire, separate from the stroke color and opacity
	private labelColorProperty: ColorProperty
	// in-line or upright text on vertical and sloped segments; shown in the pane while the wire has such a label
	private verticalLabelProperty: RadioButtonProperty<RadioButtonOption>

	constructor(onlyStraight: boolean = false, defaultArrowHead: boolean = false) {
		super()
		this.onlyStraight = onlyStraight
		this.defaultArrowHead = defaultArrowHead
		if (!this.onlyStraight) {
			this.addPositioning(false)
		}
		this.referencePoints = []
		this.pointLimit = -1
		this.wireDirections = []
		this.displayName = "Wire"

		this.wire = CanvasController.instance.canvas.path()
		this.wire.fill("none")
		// Overlapping round caps seal joins between separately editable wires in a symbol.
		this.wire.attr({ "stroke-linecap": "round", "stroke-linejoin": "round" })
		this.wire.node.style.pointerEvents = "none"

		this.draggableWire = CanvasController.instance.canvas.path()
		this.draggableWire.attr({
			fill: "transparent",
			stroke: "none",
		})
		this.draggableWire.node.style.pointerEvents = "fill"

		// override default value
		this.strokeWidthProperty.value = new SVG.Number("0.4pt")
		this.strokeInfo.width = this.strokeWidthProperty.value

		this.visualization.node.style.pointerEvents = "none"
		this.visualization.add(this.wire)
		this.visualization.add(this.draggableWire)

		this.segmentLabels = new SegmentLabels(this.visualization as SVG.G, {
			redraw: () => this.update(),
			labelStyle: () => this.labelTextStyle(),
			verticalOrientation: () =>
				(this.verticalLabelProperty?.value?.key ?? "normal") as VerticalLabelOrientation,
			labelsChanged: () => this.syncLabelControls(),
		})

		// laid out like an object's Text section: a heading, the same text area, then the color row
		this.properties.add(PropertyCategories.text, new SectionHeaderProperty("Label", undefined, "wire:label_header"))
		this.labelProperty = new TextAreaProperty("", undefined, "wire:label", "segment label")
		this.labelProperty.addChangeListener((ev) => {
			const next = ev.value ?? ""
			const key = this.segmentLabels.primaryKey()
			if (next === this.segmentLabels.get(key)) {
				return
			}
			this.segmentLabels.set(key, next)
			this.update()
		})
		this.properties.add(PropertyCategories.text, this.labelProperty)

		// same default as an object's text color: white on the dark canvas, black on the light canvas
		this.labelColorProperty = new ColorProperty("Color", themeInkColor(), true, undefined, "wire:label_color")
		this.labelColorProperty.addChangeListener(() => this.update())
		this.properties.add(PropertyCategories.text, this.labelColorProperty)

		// shown while a label sits on a vertical or sloped segment, where the text can run along the segment or level
		this.verticalLabelProperty = new RadioButtonProperty<RadioButtonOption>(
			"Orientation",
			verticalLabelOptions,
			verticalLabelOptions[0],
			undefined,
			"wire:vertical_label"
		)
		this.verticalLabelProperty.hidden = true
		this.verticalLabelProperty.addChangeListener(() => this.update())
		this.properties.add(PropertyCategories.text, this.verticalLabelProperty)
		this.dragElement = this.draggableWire
		this.selectionElement.remove()
		this.selectionElement = CanvasController.instance.canvas.polyline().fill("none").hide()
		this.selectionElement.node.classList.add("selectionElement")
		this.selectionElement.node.style.pointerEvents = "none"
		this.snappingPoints = []

		this.properties.add(PropertyCategories.options, new SectionHeaderProperty("Arrows", undefined, "arrows:header"))
		// ids name the end the checkbox labels (Left/Lower or Right/Upper); updateArrowChoiceLabels keeps them current
		this.arrowStartOn = new BooleanProperty("Left", false, false, undefined, "arrows:first", true)
		this.arrowStartOn.addChangeListener(() => {
			this.updateArrowTypesAndColors()
			this.update()
		})
		this.properties.add(PropertyCategories.options, this.arrowStartOn)

		this.arrowEndOn = new BooleanProperty("Right", this.defaultArrowHead, false, undefined, "arrows:second", true)
		this.arrowEndOn.addChangeListener(() => {
			this.updateArrowTypesAndColors()
			this.update()
		})
		this.properties.add(PropertyCategories.options, this.arrowEndOn)
	}

	/** Whether any segment has a label (the property editor lists the label settings only then). */
	public get hasLabels(): boolean {
		return this.segmentLabels.toJson() != null
	}

	/** Wire-tool wires are Wire; straight lines are Line, or Arrow while they have an arrowhead. */
	public get typeName(): string {
		if (!this.onlyStraight) {
			return "Wire"
		}
		return this.arrowStartOn.value || this.arrowEndOn.value ? "Arrow" : "Line"
	}

	private lineWidthToArrowScale(): number {
		let scale = this.strokeInfo.width.convertToUnit("pt").value * 4.5 + 2.8 // magic numbers for converting the line width to the scale value
		return scale
	}

	private updateArrowTypesAndColors() {
		let arrowColor = this.strokeInfo.color
		if (arrowColor == "default") {
			arrowColor = defaultStroke
		}

		if (this.startArrowElement) {
			SnapDragHandler.snapDrag(this, false, this.startArrowElement)
			this.startArrowElement.remove()
			this.startArrowElement = null
		}
		if (this.arrowStartOn.value) {
			this.startArrowElement = CanvasController.instance.canvas.group()
			this.startArrowElement.addTo(this.visualization)
			this.startArrowElement.node.style.pointerEvents = "visiblePainted"
			this.startArrowElement.stroke({ color: arrowColor, opacity: this.strokeInfo.opacity })
			this.startArrowElement.fill({ color: arrowColor, opacity: this.strokeInfo.opacity })
			const arrowPath = document.getElementById("stealth")
			for (const element of arrowPath.children) {
				this.startArrowElement.node.append(element.cloneNode(true))
			}
			if (this.finishedPlacing) {
				SnapDragHandler.snapDrag(this, true, this.startArrowElement)
			}
		}

		if (this.endArrowElement) {
			SnapDragHandler.snapDrag(this, false, this.endArrowElement)
			this.endArrowElement.remove()
			this.endArrowElement = null
		}
		if (this.arrowEndOn.value) {
			this.endArrowElement = CanvasController.instance.canvas.group()
			this.endArrowElement.addTo(this.visualization)
			this.endArrowElement.node.style.pointerEvents = "visiblePainted"
			this.endArrowElement.stroke({ color: arrowColor, opacity: this.strokeInfo.opacity })
			this.endArrowElement.fill({ color: arrowColor, opacity: this.strokeInfo.opacity })
			const arrowPath = document.getElementById("stealth")
			for (const element of arrowPath.children) {
				this.endArrowElement.node.append(element.cloneNode(true))
			}
			if (this.finishedPlacing) {
				SnapDragHandler.snapDrag(this, true, this.endArrowElement)
			}
		}
	}

	/** A null reference (a wire with no length) leaves that arrowhead turned as it was. */
	private updateArrowTransforms(startArrowReference: SVG.Point | null, endArrowReference: SVG.Point | null) {
		const scale = this.lineWidthToArrowScale()
		const strokeWidth = this.strokeInfo.width.convertToUnit("px").value / scale

		if (this.arrowStartOn.value && this.startArrowElement && startArrowReference) {
			let wireDirection = this.referencePoints.at(0).sub(startArrowReference)
			let rotationAngleDeg = (Math.atan2(wireDirection.y, wireDirection.x) * 180) / Math.PI
			let refXY = new SVG.Point(-1, -0.5)

			this.startArrowElement.transform(
				new SVG.Matrix({
					translate: this.referencePoints.at(0).toArray(),
					rotate: rotationAngleDeg,
					scale: [scale, scale],
				}).multiply({ translate: refXY.toArray() })
			)
			this.startArrowElement.attr("stroke-width", 0)
		}

		if (this.arrowEndOn.value && this.endArrowElement && endArrowReference) {
			let wireDirection = this.referencePoints.at(-1).sub(endArrowReference)
			let rotationAngleDeg = (Math.atan2(wireDirection.y, wireDirection.x) * 180) / Math.PI
			let refXY = new SVG.Point(-1, -0.5)

			this.endArrowElement.transform(
				new SVG.Matrix({
					translate: this.referencePoints.at(-1).toArray(),
					rotate: rotationAngleDeg,
					scale: [scale, scale],
				}).multiply({ translate: refXY.toArray() })
			)
			this.endArrowElement.attr("stroke-width", 0)
		}
	}

	public updateTheme(): void {
		let strokeColor = this.strokeInfo.color
		if (strokeColor == "default") {
			strokeColor = defaultStroke
		}

		this.updateArrowTypesAndColors()

		this.wire.stroke({
			color: strokeColor,
			opacity: this.strokeInfo.opacity,
			width: this.strokeInfo.opacity == 0 ? 0 : this.strokeInfo.width.convertToUnit("px").value,
			dasharray: this.strokeStyleProperty.value.dasharray
				.map((factor) => this.strokeInfo.width.times(factor).toString())
				.join(" "),
		})
		if (this.finishedPlacing) {
			this.update()
		}
	}

	public recalculateSnappingPoints(): void {
		super.recalculateSnappingPoints(this.getTransformMatrix())
	}

	public connectedNodeAnchors(): XY[] {
		const anchors: XY[] = this.referencePoints.map((point) => ({ x: point.x, y: point.y }))
		for (const bend of wireBendPoints(this.referencePoints, this.wireBendKinds())) {
			anchors.push(bend)
		}
		return anchors
	}

	/** The corners and elbows. */
	public connectionTouchPoints(): XY[] {
		return this.connectedNodeAnchors()
	}

	/** The drawn line, from tip to tip. */
	public connectionOutlines(): ContactOutline[] {
		const points = this.pointsFromCornerPoints()
		if (points.length < 2) {
			return []
		}
		return [contactOutline(points, false, this.strokeInfo.width.convertToUnit("px").value / 2)]
	}

	public prepareConnectedNodeDrag(contacts: ConnectionContacts): ConnectedNodeDrag | null {
		if (!this.canFollowConnectedNodeDrag() || this.referencePoints.length === 0 || !hasContacts(contacts)) {
			return null
		}
		const kinds = this.wireBendKinds()
		const touched = planWireNodeDrag(this.referencePoints, kinds, contacts)
		if (!touched) {
			return null
		}
		const rigid = touched.partial.length === 0 && touched.full.length === this.referencePoints.length
		const plan = keepStraightEndsStraight(this.referencePoints, kinds, touched, (index) => this.cornerIsFree(index))
		const startPoints: XY[] = this.referencePoints.map((point) => ({ x: point.x, y: point.y }))
		// With an arrowhead on the wire, the legs at both ends keep their axis, so an arrowhead does not turn by 90°.
		const keepEndAxes = !rigid && (this.arrowStartOn.value || this.arrowEndOn.value)
		const startAxis = keepEndAxes ? wireEndLegAxis(startPoints, kinds, true) : null
		const endAxis = keepEndAxes ? wireEndLegAxis(startPoints, kinds, false) : null
		const total: XY = { x: 0, y: 0 }

		// A level, upright, level wire (or the upright mirror) with an arrowhead, such as a straight wire after an
		// earlier drag: its middle corner keeps its place as a fraction of the way between the ends (halfway after a
		// first drag), with each end leg at least a stub long. A fixed middle corner let a moving end run back past
		// it, over the object, and then counted that corner as attached to the object.
		const jogAxis = keepEndAxes && startAxis && startAxis === endAxis ? this.middleJogAxis(touched, kinds, startAxis) : null
		if (jogAxis) {
			const ends: XY[] = [startPoints[0], startPoints[2]]
			const endPlan: WireNodeDragPlan = {
				full: touched.full.filter((index) => index != 1).map((index) => (index == 0 ? 0 : 1)),
				partial: touched.partial
					.filter((shift) => shift.index != 1)
					.map((shift) => ({ ...shift, index: shift.index == 0 ? 0 : 1 })),
			}
			const fraction = jogFraction(startPoints, jogAxis)
			const stub = this.jogStub()
			// Lined-up ends drop the middle corner. A label on the second segment then moves to the first, so it shows
			// centered on the straight wire, unless the first segment has a label too: then the corner stays, on the
			// line, and both labels show.
			const keepMiddle = this.segmentLabels.hasLabelOnSegment(0) && this.segmentLabels.hasLabelOnSegment(1)
			const moveLabels = !keepMiddle && this.segmentLabels.hasLabelOnSegment(1)
			let labelsOnFirst = false
			return {
				rigid,
				move: (delta) => {
					total.x += delta.x
					total.y += delta.y
					const [start, end] = applyWireNodeDragPlan(ends, endPlan, total)
					const route = jogRoute(start, end, jogAxis, fraction, stub, keepMiddle)
					const straight = route.points.length == 2
					if (moveLabels && straight != labelsOnFirst) {
						this.segmentLabels.moveSegmentLabels(straight ? 1 : 0, straight ? 0 : 1)
						labelsOnFirst = straight
					}
					this.setRoute(route.points, route.kinds)
				},
			}
		}

		return {
			rigid,
			move: (delta) => {
				total.x += delta.x
				total.y += delta.y
				const moved = applyWireNodeDragPlan(startPoints, plan, total)
				const route =
					keepEndAxes ? routeKeepingEndAxes(moved, kinds, startAxis, endAxis) : { points: moved, kinds }
				this.setRoute(route.points, route.kinds)
			},
		}
	}

	/**
	 * `axis` when the wire is a three-corner level, upright, level route ("h": the first segment level then upright,
	 * the middle corner on the end's level) or the upright mirror ("v"), and its middle corner neither moves with
	 * the drag nor has anything else attached. Null otherwise.
	 */
	private middleJogAxis(touched: WireNodeDragPlan, kinds: WireBendKind[], axis: LegAxis): LegAxis | null {
		if (this.referencePoints.length != 3 || this.onlyStraight) {
			return null
		}
		if (touched.full.includes(1) || touched.partial.some((shift) => shift.index == 1)) {
			return null
		}
		const [, middle, end] = this.referencePoints
		const shaped =
			axis == "h" ?
				kinds[0] === "hv" && Math.abs(middle.y - end.y) < 1e-3
			:	kinds[0] === "vh" && Math.abs(middle.x - end.x) < 1e-3
		return shaped && this.cornerIsFree(1) ? axis : null
	}

	/** True when no other object has a node, a touch point, or its stroke on corner `index`. */
	private cornerIsFree(index: number): boolean {
		const corner = this.referencePoints[index]
		const point: XY = { x: corner.x, y: corner.y }
		for (const component of MainController.instance.circuitComponents) {
			if (component === this) {
				continue
			}
			if (
				pointCoincidesWithAny(point, component.connectedNodeAnchors()) ||
				pointCoincidesWithAny(point, component.connectionTouchPoints()) ||
				pointTouchesAnyOutline(point, component.connectionOutlines())
			) {
				return false
			}
		}
		return true
	}

	/** Replace the corners and directions. Rebuilds the corner handles when the number of corners changes. */
	private setRoute(points: readonly XY[], kinds: readonly WireBendKind[]): void {
		const countChanged = points.length !== this.referencePoints.length
		this.referencePoints = points.map((point) => new SVG.Point(point.x, point.y))
		this.wireDirections = kinds.map(directionOfKind)
		if (countChanged && this.isResizing) {
			this.resizable(false)
			this.resizable(true)
		} else {
			this.update()
		}
	}

	private wireBendKinds(): WireBendKind[] {
		return this.wireDirections.map((direction) =>
			direction === WireDirection.HV ? "hv"
			: direction === WireDirection.VH ? "vh"
			: "straight"
		)
	}

	public getSnappingInfo(): SnappingInfo {
		if (this.finishedPlacing) {
			// only snap to the snapping points
			return {
				trackedSnappingPoints: this.snappingPoints,
				additionalSnappingPoints: [],
			}
		} else {
			// only snap the cursor
			return {
				trackedSnappingPoints: [],
				additionalSnappingPoints:
					this.referencePoints.length > 0 ? [new SnapPoint(this, "center", new SVG.Point())] : [],
			}
		}
	}

	public resizable(resize: boolean): void {
		if (resize == this.isResizing) {
			return
		}
		this.isResizing = resize
		if (resize) {
			// add dragging to all corner points
			for (let index = 0; index < this.referencePoints.length; index++) {
				this.adjustmentPoints.push(this.cornerHandle())
			}
			this.update()
		} else {
			for (const point of this.adjustmentPoints) {
				AdjustDragHandler.snapDrag(this, point, false)
				point.remove()
			}
			this.adjustmentPoints = []
		}
	}

	/** The direction of each segment as a vector along its first leg (horizontal for a straight segment). */
	private segmentDirectionVectors(): SVG.Point[] {
		const dirs: SVG.Point[] = []
		for (let index = 0; index < this.wireDirections.length; index++) {
			const rel = this.referencePoints[index + 1].sub(this.referencePoints[index])
			dirs[index] =
				this.wireDirections[index] == WireDirection.VH ?
					new SVG.Point(0, Math.sign(rel.y))
				:	new SVG.Point(Math.sign(rel.x), 0)
		}
		return dirs
	}

	/**
	 * A drag handle on a corner. It finds its corner by its place in `adjustmentPoints` each time it is used, so a
	 * corner can be added while it is dragged. An end with an arrowhead keeps the axis of its leg, so the arrowhead
	 * does not turn: the segment at that end keeps a route that ends on that axis. A straight two-corner wire with
	 * an arrowhead gets a third corner while the dragged end is off the wire's line: three legs, both end legs on
	 * the old axis, the cross leg a stub (`jogStub`) before the dragged end, so the rest of the wire stays where it
	 * was. The label of the wire moves to the long leg, so it stays between the nodes. As soon as the ends line up
	 * again, the corner goes away and the label goes back. Straight segments (line and arrow tools, Ctrl) stay
	 * straight, and their arrowheads point along them. A leg can still reverse (a node dragged past the other end),
	 * or vanish when a node is exactly in line with its neighbor; the arrowhead then follows the line that arrives.
	 */
	private cornerHandle(): SVG.Element {
		const element = resizeSVG()
		element.node.style.cursor = "move"

		let startPos: SVG.Point
		let startDirections: WireDirection[] = []
		let startSegmentVertical = false
		let endSegmentVertical = false
		let dirs: SVG.Point[] = []
		// a two-corner wire drawn as a sloped straight chord at drag start stays a straight chord
		let slopedChord = false
		// a corner was added during this drag, and the label move that came with it
		let addedMiddle = false
		let movedLabel: { from: LabelSlot; to: LabelSlot } | null = null
		let stub = 0
		AdjustDragHandler.snapDrag(this, element, true, {
			dragStart: () => {
				const index = this.adjustmentPoints.indexOf(element)
				startPos = this.referencePoints[index].clone()
				startDirections = this.wireDirections.slice()
				startSegmentVertical = this.segmentAxisVertical(true)
				endSegmentVertical = this.segmentAxisVertical(false)
				dirs = this.segmentDirectionVectors()
				addedMiddle = false
				movedLabel = null
				stub = this.jogStub()
				const [first, second] = this.referencePoints
				slopedChord =
					this.referencePoints.length == 2 &&
					this.wireDirections[0] == WireDirection.Straight &&
					first.x != second.x &&
					first.y != second.y
			},
			dragMove: (pos, ev) => {
				const index = this.adjustmentPoints.indexOf(element)
				if (index < 0) {
					return
				}
				const keepStraight =
					this.onlyStraight ||
					this.wireDirections.every((direction) => direction == WireDirection.Straight) ||
					(ev && (ev.ctrlKey || (MainController.instance.isMac && ev.metaKey)))
				// a straight two-corner wire with an arrowhead: both end legs keep their axis (three legs while the
				// dragged end is off the line), so a connector also leaves its block the way it did
				const arrowedOnOneAxis =
					!keepStraight &&
					(this.arrowStartOn.value || this.arrowEndOn.value) &&
					!slopedChord &&
					startSegmentVertical == endSegmentVertical
				if (arrowedOnOneAxis && (addedMiddle || this.referencePoints.length == 2)) {
					const draggedStart = index == 0
					const fixed = this.referencePoints[draggedStart ? this.referencePoints.length - 1 : 0]
					const axis: LegAxis = startSegmentVertical ? "v" : "h"
					const route =
						draggedStart ? jogRoute(pos, fixed, axis, 0, stub) : jogRoute(fixed, pos, axis, 1, stub)
					if (route.points.length == 3) {
						if (!addedMiddle) {
							this.insertMiddleCorner()
							addedMiddle = true
							movedLabel = this.labelToLongLeg(draggedStart, startSegmentVertical)
						}
						route.points.forEach((point, k) => (this.referencePoints[k] = new SVG.Point(point.x, point.y)))
						this.wireDirections = route.kinds.map(directionOfKind)
					} else {
						if (addedMiddle) {
							this.removeMiddleCorner(startDirections)
							addedMiddle = false
							if (movedLabel) {
								this.segmentLabels.moveLabel(movedLabel.to, movedLabel.from)
								movedLabel = null
							}
						}
						this.referencePoints[draggedStart ? 0 : 1] = pos
					}
					this.update()
					return
				}
				if (keepStraight) {
					// wires from and to this point should be straight
					if (index > 0) {
						// is not first point
						this.wireDirections[index - 1] = WireDirection.Straight
					}
					if (index < this.wireDirections.length) {
						// is not last point
						this.wireDirections[index] = WireDirection.Straight
					}
				} else if (this.referencePoints.length == 2 && this.wireDirections.length > 0) {
					// without arrowheads, a straight wire becomes a straight chord, as before; an L-shape keeps its
					// route, so both legs keep their axes
					if (startSegmentVertical == endSegmentVertical) {
						this.wireDirections[0] = WireDirection.Straight
					}
				} else if (index == 0 && this.wireDirections.length > 0) {
					// keep the first leg's axis so an arrow on the start node does not rotate 90°
					this.wireDirections[0] = startSegmentVertical ? WireDirection.VH : WireDirection.HV
				} else if (index == this.referencePoints.length - 1 && this.wireDirections.length > 0) {
					// keep the last leg's axis so an arrow on the end node does not rotate 90°
					this.wireDirections[this.wireDirections.length - 1] =
						endSegmentVertical ? WireDirection.HV : WireDirection.VH
				} else {
					// change the wire direction if necessary
					if (index > 0) {
						// from the last point to this point
						dirs[index - 1] = this.directionVecFromPos(pos.sub(this.referencePoints[index - 1]), dirs[index - 1])
						this.wireDirections[index - 1] = this.wireDirectionFromDirectionVec(dirs[index - 1], ev)
					}
					if (index < this.adjustmentPoints.length - 1) {
						// from this point to the next point
						let rel = pos.sub(this.referencePoints[index + 1])
						dirs[index] = this.directionVecFromPos(rel, dirs[index])
						let dir = dirs[index].x != 0 ? new SVG.Point(0, rel.y) : new SVG.Point(rel.x, 0)
						this.wireDirections[index] = this.wireDirectionFromDirectionVec(dir, ev)
					}
					// a neighboring end with an arrowhead keeps the axis of its leg
					if (index == 1 && this.arrowStartOn.value) {
						this.wireDirections[0] = startSegmentVertical ? WireDirection.VH : WireDirection.HV
					}
					if (index == this.referencePoints.length - 2 && this.arrowEndOn.value) {
						this.wireDirections[this.wireDirections.length - 1] =
							endSegmentVertical ? WireDirection.HV : WireDirection.VH
					}
				}
				this.referencePoints[index] = pos
				this.update()
			},
			dragEnd: () => {
				// the added corner is only there while the ends are off one line
				const changed = addedMiddle
				addedMiddle = false
				movedLabel = null
				this.update()
				const index = this.adjustmentPoints.indexOf(element)
				return changed || (index >= 0 && !this.referencePoints[index].eq(startPos))
			},
		})
		return element
	}

	/** Add a corner, with a handle, between the two corners of a wire. The caller sets its place and the directions. */
	private insertMiddleCorner(): void {
		const [start, end] = this.referencePoints
		this.referencePoints.splice(1, 0, new SVG.Point((start.x + end.x) / 2, (start.y + end.y) / 2))
		this.wireDirections = [this.wireDirections[0], this.wireDirections[0]]
		this.adjustmentPoints.splice(1, 0, this.cornerHandle())
	}

	/**
	 * After a corner is added to a straight wire on the `vertical` axis, the long leg is in the first segment when
	 * the end is dragged, and in the second segment when the start is dragged. Move the label that showed on the
	 * straight wire to the long leg, on the wire's axis. Returns that move, or null when no label moved.
	 */
	private labelToLongLeg(draggedStart: boolean, vertical: boolean): { from: LabelSlot; to: LabelSlot } | null {
		const from = this.segmentLabels.straightSegmentLabel(0, vertical)
		const to: LabelSlot = { segment: draggedStart ? 1 : 0, vertical }
		return from && this.segmentLabels.moveLabel(from, to) ? { from, to } : null
	}

	/**
	 * Length of the end leg between a dragged end and the jog a drag adds: two minor grid steps, or more whole steps
	 * when twice the arrowhead length (`lineWidthToArrowScale`, in px) is longer.
	 */
	private jogStub(): number {
		const canvas = CanvasController.instance
		const stepCm = canvas.majorGridSizecm / canvas.majorGridSubdivisions
		const step = new SVG.Number(stepCm, "cm").convertToUnit("px").value
		return step * Math.max(2, Math.ceil((2 * this.lineWidthToArrowScale()) / step))
	}

	private removeMiddleCorner(directions: WireDirection[]): void {
		this.referencePoints.splice(1, 1)
		this.wireDirections = directions.slice(0, 1)
		const handle = this.adjustmentPoints.splice(1, 1)[0]
		if (handle) {
			AdjustDragHandler.snapDrag(this, handle, false)
			handle.remove()
		}
	}

	protected recalculateResizePoints() {
		const transformMatrix = this.getTransformMatrix()
		for (let index = 0; index < this.adjustmentPoints.length; index++) {
			const viz = this.adjustmentPoints[index]
			const point = this.referencePoints[index].transform(transformMatrix)

			viz.center(point.x, point.y)
		}
	}

	public rotate(angleDeg: number): void {
		if (Math.abs(angleDeg) == 45 && !this.onlyStraight) {
			return
		}
		this.referencePoints = this.referencePoints.map((point) => point.rotate(angleDeg, this.position))
		if (Math.abs(angleDeg) == 90) {
			this.wireDirections = this.wireDirections.map(oppositeDirection)
			this.segmentLabels.swapAxes()
		}
		this.update()
	}

	public update(): void {
		//recalculate the bounding box and position
		this._bbox = bboxFromPoints(this.referencePoints)
		this.position = new SVG.Point(this._bbox.cx, this._bbox.cy)

		// generate all the points in the wire from the corner points and the wire directions
		let pointArray = this.pointsFromCornerPoints()

		// each arrowhead points along the drawn line before its node, past any leg short enough to lie under it
		const arrowSize = this.lineWidthToArrowScale()
		const setBack = arrowSize * stealthArrow.setBack
		const startArrowRef = drawnNeighbor(pointArray, true, setBack)
		const endArrowRef = drawnNeighbor(pointArray, false, setBack)

		// first update the relative positions of the snapping points w.r.t. the wire, i.e. the start and end positions
		let pointsNoArrow = pointArray.map((point) => point.clone())

		// adjust end points for arrow heads
		if (this.arrowStartOn.value && startArrowRef) {
			pullBackFromTip(pointArray, true, startArrowRef, setBack)
		}
		if (this.arrowEndOn.value && endArrowRef) {
			pullBackFromTip(pointArray, false, endArrowRef, setBack)
		}

		//update arrows. has to be done before bbox calculation, otherwise, the arrow tips are not shown in the bounding box
		this.updateArrowTransforms(startArrowRef, endArrowRef)

		// actually plot the points, leaving a gap where a label sits on a horizontal or vertical segment;
		// labels are centered between the nodes (pointsNoArrow), not the stroke ends an arrowhead moves in
		const edgeSegments = this.drawnPointsWithSegments().edgeSegments
		const gaps = this.segmentLabels.layout(pointArray, false, (edge) => edgeSegments[edge] ?? -1, pointsNoArrow)
		this.wire.plot(piecesPathData(outlinePieces(pointArray, false, gaps)))
		this.syncLabelControls()
		this.updateHitRegion(pointArray)

		//recalculate the snapping point offsets
		if (this.snappingPoints.length == pointsNoArrow.length) {
			//update the existing snap points
			for (let index = 0; index < this.snappingPoints.length; index++) {
				const snapPoint = this.snappingPoints[index]
				const point = pointsNoArrow[index]
				snapPoint.updateRelPosition(point)
			}
		} else {
			// a point was added -> redo snap points
			this.snappingPoints = pointsNoArrow.map(
				(point, idx) =>
					new SnapPoint(
						this,
						idx == 0 ? "START"
						: idx == pointsNoArrow.length - 1 ? "END"
						: "",
						point
					)
			)
		}

		// update visuals
		this.recalculateSelectionVisuals()
		this.recalculateSnappingPoints()
		this.recalculateResizePoints()
		this.updateArrowChoiceLabels()
	}

	/**
	 * Label the arrow checkboxes Upper/Lower or Left/Right from the two end nodes.
	 */
	private updateArrowChoiceLabels() {
		let firstChoice = this.arrowStartOn
		let secondChoice = this.arrowEndOn
		let firstLabel = "Left"
		let secondLabel = "Right"
		if (this.referencePoints.length >= 2) {
			const start = this.referencePoints[0]
			const end = this.referencePoints.at(-1)
			const vertical = Math.abs(end.y - start.y) >= Math.abs(end.x - start.x)
			const startIsFirst = vertical ? start.y >= end.y : start.x <= end.x
			firstLabel = vertical ? "Lower" : "Left"
			secondLabel = vertical ? "Upper" : "Right"
			firstChoice = startIsFirst ? this.arrowStartOn : this.arrowEndOn
			secondChoice = startIsFirst ? this.arrowEndOn : this.arrowStartOn
		}
		firstChoice.setLabel(firstLabel)
		secondChoice.setLabel(secondLabel)
		// the multiple-selection form matches checkboxes by id, so Left acts on every wire's left end
		firstChoice.id = "arrows:first"
		secondChoice.id = "arrows:second"

		const options = this.properties.get(PropertyCategories.options)
		if (options) {
			const others = options.filter((property) => property !== this.arrowStartOn && property !== this.arrowEndOn)
			options.splice(0, options.length, ...others, firstChoice, secondChoice)
		}

		// The properties pane puts both checkboxes on one line. While it shows them, keep that line in label order.
		const firstElement = firstChoice.getHTMLElement()
		const secondElement = secondChoice.getHTMLElement()
		const line = firstElement.parentElement
		if (
			line?.classList.contains("arrow-checkbox-line") &&
			secondElement.parentElement === line &&
			firstElement.nextElementSibling !== secondElement
		) {
			line.append(firstElement, secondElement)
		}
	}

	/**
	 * True if the first (or last) plotted segment with length is vertical. A leg under 0.001px (a save's rounding)
	 * does not count, so it cannot set the axis an arrowhead keeps.
	 */
	private segmentAxisVertical(fromStart: boolean): boolean {
		const points = this.pointsFromCornerPoints()
		if (fromStart) {
			for (let index = 0; index < points.length - 1; index++) {
				const dx = points[index + 1].x - points[index].x
				const dy = points[index + 1].y - points[index].y
				if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) {
					continue
				}
				return Math.abs(dy) >= Math.abs(dx)
			}
		} else {
			for (let index = points.length - 1; index > 0; index--) {
				const dx = points[index].x - points[index - 1].x
				const dy = points[index].y - points[index - 1].y
				if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) {
					continue
				}
				return Math.abs(dy) >= Math.abs(dx)
			}
		}
		return false
	}

	private pointsFromCornerPoints() {
		return this.drawnPointsWithSegments().points
	}

	/**
	 * The drawn polyline, including the bend point of HV and VH segments.
	 * edgeSegments[i] is the wire segment (reference point j to j + 1) that drawn edge i belongs to.
	 * Each wire segment has at most one horizontal edge, so a segment label has one place to go.
	 */
	private drawnPointsWithSegments(): { points: SVG.Point[]; edgeSegments: number[] } {
		if (this.referencePoints.length == 0) {
			// something went wrong somewhere, just return an empty array
			return { points: [], edgeSegments: [] }
		}
		let pointArray: SVG.Point[] = [this.referencePoints[0].clone()]
		const edgeSegments: number[] = []
		for (let index = 0; index < this.wireDirections.length; index++) {
			const direction = this.wireDirections[index]

			const previousPoint = this.referencePoints[index]
			const point = this.referencePoints[index + 1]
			// corners lined up within a save's rounding (0.001px) draw one straight leg, the same test the drag
			// routes use, so a bend never sits a fraction of a pixel from a corner
			const bent = Math.abs(previousPoint.x - point.x) >= 1e-3 && Math.abs(previousPoint.y - point.y) >= 1e-3
			if (direction == WireDirection.HV && bent) {
				pointArray.push(new SVG.Point(point.x, previousPoint.y))
				edgeSegments.push(index)
			} else if (direction == WireDirection.VH && bent) {
				pointArray.push(new SVG.Point(previousPoint.x, point.y))
				edgeSegments.push(index)
			}
			pointArray.push(point.clone())
			edgeSegments.push(index)
		}
		return { points: pointArray, edgeSegments }
	}

	/** The label's own color (unchecked: the theme text color), fully opaque whatever the stroke opacity. */
	private labelTextStyle(): { color: string; opacity: number } {
		const color = this.labelColorProperty?.value
		return { color: color ? color.toRgb() : defaultStroke, opacity: 1 }
	}

	/** The label color for saving and export: the color, or "default" for the theme text color. */
	private labelColorString(): string {
		const color = this.labelColorProperty.value
		return color ? color.toRgb() : "default"
	}

	/** Show the primary label in the Label field, and the Orientation choice while a vertical or sloped label exists. */
	private syncLabelControls(): void {
		const text = this.segmentLabels.get(this.segmentLabels.primaryKey())
		if (this.labelProperty && (this.labelProperty.value ?? "") !== text) {
			this.labelProperty.value = text
		}
		if (this.verticalLabelProperty) {
			this.verticalLabelProperty.hidden = !this.segmentLabels.hasTurnableLabel()
		}
	}

	private updateHitRegion(points: SVG.Point[]): void {
		const selected = this.isSelected
		const minHalfWidth = selected ? 8 : 1.5
		let halfWidth = selectionSize / 2
		if (!selected && this.finishedPlacing && points.length >= 2) {
			for (const other of MainController.instance.circuitComponents) {
				if (other === this || !other.isPlaced || !other.bbox) {
					continue
				}
				let distance = distancePolylineToBox(points, other.bbox)
				if (distance < 1e-4) {
					distance = distanceTrimmedPolylineToBox(points, other.bbox, 0.75)
				}
				const allowed = other instanceof WireComponent ? distance / 2 : distance
				if (allowed < halfWidth) {
					halfWidth = allowed
				}
			}
		}
		halfWidth = Math.max(minHalfWidth, selected ? halfWidth : halfWidth - 0.5)
		this.draggableWire.plot(hitPathFromPolyline(points, halfWidth))
		this.draggableWire.attr({
			fill: "transparent",
			stroke: "none",
		})
		this.draggableWire.node.style.pointerEvents = "fill"
	}

	protected recalculateSelectionVisuals(): void {
		if (this.selectionElement) {
			const plotPoints = new SVG.PointArray(this.pointsFromCornerPoints().map((point) => point.toArray()))
			;(this.selectionElement as SVG.Polyline).plot(plotPoints)
			this.selectionElement.untransform()
		}
	}

	public isInsideSelectionRectangle(selectionRectangle: SVG.Box): boolean {
		//essentially check each wire segment via a wire rect intersection
		const transformMatrix = this.getTransformMatrix()
		let pointsArray = this.pointsFromCornerPoints().map((point) => point.transform(transformMatrix))

		for (let idx = 0; idx < pointsArray.length - 1; idx++) {
			const p1 = pointsArray[idx]
			const p2 = pointsArray[idx + 1]

			if (pointInsideRect(p1, selectionRectangle)) {
				return true
			}

			if (
				lineRectIntersection(
					[
						[p1.x, p1.y],
						[p2.x, p2.y],
					],
					selectionRectangle
				)
			) {
				return true
			}
		}

		return false
	}

	public viewSelected(show: boolean): void {
		this.resizable(this.isSelected && show && SelectionController.instance.currentlySelectedComponents.length == 1)
		this.updateArrowChoiceLabels()
		super.viewSelected(show)
		if (this.referencePoints.length >= 2) {
			this.updateHitRegion(this.pointsFromCornerPoints())
		}
	}

	public getAdjustmentHandleElements(): SVG.Element[] {
		return this.adjustmentPoints
	}

	public toJson(): WireSaveObject {
		let data = super.toJson() as WireSaveObject
		data.type = WireComponent.jsonID
		data.directions = this.wireDirections

		if (this.arrowStartOn.value) {
			data.startArrow = stealthArrow.tikz
		}

		if (this.arrowEndOn.value) {
			data.endArrow = stealthArrow.tikz
		}

		if (this.onlyStraight) {
			data.onlyStraight = true
		}

		const labels = this.segmentLabels.toJson()
		if (labels) {
			data.segmentLabels = labels
			data.segmentLabelStyle = { color: this.labelColorString() }
			data.verticalLabelOrientation = this.verticalLabelProperty.value?.key == "inline" ? "inline" : "normal"
		}

		return data
	}

	public static fromJson(saveObject: WireSaveObject): WireComponent {
		if (SaveController.instance.currentlyLoadedSaveVersion == "") {
			//@ts-ignore
			let points: SVG.Point[] = [saveObject.start]
			let directions: WireDirection[] = []
			//@ts-ignore
			for (const segment of saveObject.segments) {
				points.push(segment.endPoint || segment.position)
				directions.push(segment.direction)
			}

			saveObject.points = points
			saveObject.directions = directions
		} else {
			if (saveObject.points == undefined || saveObject.points.length < 2) {
				return null
			}
		}
		return new WireComponent(!!saveObject.onlyStraight)
	}

	protected buildTikzCommand(command: TikzPathCommand): void {
		super.buildTikzCommand(command)

		let arrowOptions: string[] = []
		if (this.arrowStartOn.value) {
			arrowOptions.push(stealthArrow.tikz)
			arrowOptions.push("-")
		}
		if (this.arrowEndOn.value) {
			if (arrowOptions.length == 0) {
				arrowOptions.push("-")
			}
			arrowOptions.push(stealthArrow.tikz)
		}
		if (arrowOptions.length > 0) {
			command.options.push(arrowOptions.join(""))
		}

		let pointArray = this.referencePoints.map((point) => point)
		for (let index = 0; index < this.wireDirections.length; index++) {
			const previousPoint = pointArray[index]
			const point = pointArray[index + 1]
			let dir = this.wireDirections[index]
			if (dir == WireDirection.HV && previousPoint.y == point.y) {
				dir = WireDirection.Straight
			}
			if (dir == WireDirection.VH && previousPoint.x == point.x) {
				dir = WireDirection.Straight
			}
			if (!dir) {
				dir = WireDirection.Straight
			}
			command.connectors.push(dir)
		}
	}

	public copyForPlacement(): WireComponent {
		return new WireComponent(this.onlyStraight, this.defaultArrowHead)
	}

	public draggable(drag: boolean): void {
		super.draggable(drag)
		if (this.startArrowElement) {
			SnapDragHandler.snapDrag(this, drag, this.startArrowElement)
		}
		if (this.endArrowElement) {
			SnapDragHandler.snapDrag(this, drag, this.endArrowElement)
		}
	}

	/**
	 * Called by the double-click handler on the wire. Opens the label editor on the segment nearest the pointer:
	 * a horizontal or vertical leg, or a sloped straight segment.
	 */
	public beginTextEdit(ev?: MouseEvent): boolean {
		if (!this.finishedPlacing) {
			return false
		}
		let edge: number
		if (ev) {
			const nearest = nearestEdge(this.pointsFromCornerPoints(), false, ev.clientX, ev.clientY)
			if (!nearest) {
				return false
			}
			edge = nearest.edge
		} else {
			const first = this.segmentLabels.primaryEdge()
			if (first == null) {
				return false
			}
			edge = first
		}
		SnapController.instance.showSnapPoints(false)
		this.selectAlone()
		this.update()
		return this.segmentLabels.editEdge(edge)
	}

	public toTikzString(): string {
		if (!this.segmentLabels.hasText()) {
			return super.toTikzString()
		}
		const drawn = this.drawnPointsWithSegments()
		const { gaps, labels } = this.segmentLabels.exportLayout(
			drawn.points,
			false,
			(edge) => drawn.edgeSegments[edge] ?? -1
		)
		if (labels.length == 0) {
			return super.toTikzString()
		}
		const command: TikzPathCommand = {
			options: [],
			additionalNodes: [],
			connectors: [],
			coordinates: [],
		}
		this.buildTikzCommand(command)
		const style = command.options.filter((option) => !option.includes("stealth"))
		const start = drawn.points[0]
		const end = drawn.points[drawn.points.length - 1]
		const pieces = outlinePieces(drawn.points, false, gaps)
		const lines = pieces.map((piece, index) => {
			const options = style.slice()
			const startArrow = index == 0 && this.arrowStartOn.value && piece[0].x == start.x && piece[0].y == start.y
			const endArrow =
				index == pieces.length - 1 && this.arrowEndOn.value && piece.at(-1).x == end.x && piece.at(-1).y == end.y
			if (startArrow || endArrow) {
				options.push((startArrow ? "stealth" : "") + "-" + (endArrow ? "stealth" : ""))
			}
			return tikzPolyline(piece, options)
		})
		for (const label of labels) {
			lines.push(tikzSegmentLabel(label.center, label.text, this.labelColorString(), label.turn))
		}
		return lines.join("\n")
	}

	public remove(): void {
		this.segmentLabels.cancelEdit()
		this.visualization.remove()
		this.viewSelected(false)
		this.selectionElement?.remove()
		if (this.finishedPlacing) {
			this.draggable(false)
		}
	}

	public placeMove(pos: SVG.Point, ev?: MouseEvent): void {
		//only move the last corner point in the array
		if (this.referencePoints.length > 1) {
			let previousPoint = this.referencePoints.at(-2)
			let relToPreviousPoint = pos.sub(previousPoint)

			this.previousPlacingDirection = this.directionVecFromPos(relToPreviousPoint, this.previousPlacingDirection)
			this.wireDirections[this.wireDirections.length - 1] = this.wireDirectionFromDirectionVec(
				this.previousPlacingDirection,
				ev
			)

			this.referencePoints[this.referencePoints.length - 1] = pos
			this.update()
		}
	}

	/**
	 * This essentially adjusts the wire direction if necessary. If the cursor crosses the axis perpendicular to the previous initial direction of the wire segment, this axis should now be the initial direction of the wire segment
	 * @param relPos the current position relative to the position of the previous point
	 * @param lastDirection in which direction the wire was previously starting
	 * @returns the adjusted direction
	 */
	private directionVecFromPos(relPos: SVG.Point, lastDirection: SVG.Point): SVG.Point {
		var dir = lastDirection.clone()
		if (relPos.y != 0 && relPos.x * lastDirection.x < 0) {
			dir.x = 0
			dir.y = Math.sign(relPos.y)
		} else if (relPos.x != 0 && relPos.y * lastDirection.y < 0) {
			dir.x = Math.sign(relPos.x)
			dir.y = 0
		}
		return dir
	}

	private wireDirectionFromDirectionVec(directionVec: SVG.Point, ev?: MouseEvent | TouchEvent): WireDirection {
		if (this.onlyStraight || (ev && (ev.ctrlKey || (MainController.instance.isMac && ev.metaKey)))) {
			return WireDirection.Straight
		} else if (directionVec.x != 0) {
			return WireDirection.HV
		} else if (directionVec.y != 0) {
			return WireDirection.VH
		}
	}

	public placeStep(pos: SVG.Point): boolean {
		if (this.finishedPlacing) {
			return true
		}
		if (this.referencePoints.length > 0) {
			//if there already exists a wire, check if the same point was placed twice --> if so, the wire placement should end
			let previousPoint = this.referencePoints.at(-2) // there is never only one corner point in the array
			if (pos.eq(previousPoint)) {
				return true
			}
		} else {
			this.referencePoints.push(pos.clone())
			this.updateTheme()
		}

		this.referencePoints.push(pos)

		this.wireDirections.push(WireDirection.HV)
		this.previousPlacingDirection.x = 1
		this.previousPlacingDirection.y = 0

		this.placeMove(pos)

		return false
	}

	public placeFinish(): void {
		if (this.finishedPlacing) {
			//was already called
			return
		}

		if (this.referencePoints.length == 0) {
			this.placeStep(new SVG.Point())
		}

		// remove the point which was currently being placed (not actually part of the wire)
		this.referencePoints.pop()
		this.wireDirections.pop()
		if (this.referencePoints.length >= 2 && this.referencePoints.at(-1).eq(this.referencePoints.at(-2))) {
			// the last two points where equal -> remove one more
			this.referencePoints.pop()
			this.wireDirections.pop()
		}

		if (this.referencePoints.length < 2) {
			// if not event 2 corner points --> not a wire
			MainController.instance.removeComponent(this)
			return
		}

		this.updateTheme()
		this.update()

		this.finishedPlacing = true
	}

	public applyJson(saveObject: WireSaveObject): void {
		super.applyJson(saveObject)
		this.wireDirections = saveObject.directions ?? []
		while (this.wireDirections.length < this.referencePoints.length - 1) {
			this.wireDirections.push(WireDirection.Straight)
		}

		if (saveObject.startArrow && saveObject.startArrow !== "none") {
			this.arrowStartOn.value = true
		}

		if (saveObject.endArrow && saveObject.endArrow !== "none") {
			this.arrowEndOn.value = true
		}

		this.onlyStraight = !!saveObject.onlyStraight

		this.segmentLabels.fromJson(saveObject.segmentLabels)
		if (!saveObject.segmentLabels && saveObject.lineLabel) {
			// an older save labels a wire that is horizontal end to end, so every segment is in one run
			this.segmentLabels.fromJson([{ segment: 0, text: saveObject.lineLabel }])
		}
		const savedOrientation = saveObject.verticalLabelOrientation
		const orientation =
			savedOrientation == "normal" || savedOrientation == "inline" ? savedOrientation
				// a labeled wire saved before normal became the default (2026-10-28) was in line
			: this.segmentLabels.hasText() ? "inline"
			: "normal"
		this.verticalLabelProperty.value = verticalLabelOptions.find((option) => option.key == orientation)
		const savedLabelColor = saveObject.segmentLabelStyle?.color
		if (typeof savedLabelColor == "string") {
			this.labelColorProperty.value = savedLabelColor == "default" ? null : new SVG.Color(savedLabelColor)
		} else if (this.segmentLabels.hasText()) {
			// saved before labels had their own color: keep the stroke color they were drawn in
			this.labelColorProperty.value =
				this.strokeInfo.color == "default" ? null : new SVG.Color(this.strokeInfo.color)
		}

		this.updateTheme()
		this.update()

		this.finishedPlacing = true
	}
}
