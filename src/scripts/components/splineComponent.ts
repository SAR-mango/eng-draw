import * as SVG from "@svgdotjs/svg.js"
import {
	BooleanProperty,
	CanvasController,
	PropertyCategories,
	SectionHeaderProperty,
	SnapController,
	CircuitComponent,
	defaultStroke,
	PathComponent,
	PathSaveObject,
	SelectionController,
	SnapCursorController,
	SnapDragHandler,
	SnapPoint,
	Strokable,
	StrokeInfo,
} from "../internal"
import { contactOutline } from "../snapDrag/connectedNodeMath"
import { lineRectIntersection } from "../utils/selectionHelper"
import { arrowGeometry } from "../utils/arrowGeometry"
import {
	arcBend,
	arcSegments,
	bendRatio,
	Cubic,
	fitFreehand,
	freehandSegments,
	interpolateSpline,
	outwardTangent,
	splineOutline,
	straightenTip,
	trimTip,
} from "../utils/spline"

type CurveMode = "arc" | "freehand" | "legacy"
type SplineSaveObject = PathSaveObject & {
	stroke?: StrokeInfo
	curveMode?: CurveMode
	startArrow?: string
	endArrow?: string
}

function pathData(curve: Cubic[]) {
	const { x, y } = curve[0].start
	return "M" + x + " " + y + curve.map(({ a, b, end }) => "C" + [a.x, a.y, b.x, b.y, end.x, end.y].join(" ")).join("")
}

/** The editable points are interpolation knots. Control handles are derived and never saved. */
export class SplineComponent extends Strokable(PathComponent) {
	static {
		CircuitComponent.jsonSaveMap.set("spline", SplineComponent)
	}

	declare public componentVisualization: SVG.Path
	declare protected dragElement: SVG.Path
	declare public selectionElement: SVG.Path
	private outline: { x: number; y: number }[] = []

	private readonly arrows = [
		new BooleanProperty("Start", false, false, undefined, "curve:start", true),
		new BooleanProperty("End", false, false, undefined, "curve:end", true),
	]
	private readonly heads: SVG.Path[]

	public constructor(private readonly mode: CurveMode = "arc") {
		super()
		this.displayName = mode === "arc" ? "Arc" : "Freehand curve"
		this.properties.add(PropertyCategories.options, new SectionHeaderProperty("Arrows", undefined, "curve:arrows"))
		for (const arrow of this.arrows) {
			this.properties.add(PropertyCategories.options, arrow)
			arrow.addChangeListener(() => this.update())
		}
		this.pointLimit = -1
		this.snappingPoints = []
		this.strokeInfo.width = this.strokeWidthProperty.value = new SVG.Number("0.4pt")
		const canvas = CanvasController.instance.canvas
		this.componentVisualization = canvas.path().fill("none").attr("data-spline", "true")
		this.dragElement = canvas.path().fill("none").stroke({ color: "transparent", linecap: "round" })
		this.dragElement.node.style.pointerEvents = "stroke"
		this.visualization.add(this.componentVisualization)
		this.heads = this.arrows.map((_, i) =>
			canvas
				.path()
				.addTo(this.visualization)
				.attr("data-curve-arrow", i ? "end" : "start")
				.stroke("none")
				.hide()
		)
		this.visualization.add(this.dragElement)
		this.selectionElement.remove()
		this.selectionElement = canvas.path().fill("none").hide().addClass("selectionElement")
		this.selectionElement.node.style.pointerEvents = "none"
	}

	public draggable(drag: boolean) {
		super.draggable(drag)
		for (const head of this.heads ?? []) SnapDragHandler.snapDrag(this, drag, head)
	}

	public getSnappingInfo() {
		return { trackedSnappingPoints: this.snappingPoints, additionalSnappingPoints: [] }
	}

	/** Capture exactly one stroke, including release outside the canvas. */
	public drawStroke(done: (event: PointerEvent) => void) {
		const controller = CanvasController.instance
		const canvas = controller.canvas.node
		const grid = () =>
			new SVG.Number(controller.majorGridSizecm / controller.majorGridSubdivisions, "cm").convertToUnit("px")
				.value
		const cursor = SnapCursorController.instance
		const events = new AbortController()
		const options = { signal: events.signal }
		const samples: SVG.Point[] = []
		let anchor: SVG.Point | undefined
		let pointer: number | undefined
		let frame = 0
		const oldAction = canvas.style.touchAction
		canvas.style.touchAction = "none"
		const release = () => {
			cancelAnimationFrame(frame)
			frame = 0
			const id = pointer
			pointer = undefined
			if (id != null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
			samples.length = 0
		}
		const cancel = () => {
			release()
			anchor = undefined
			this.referencePoints = []
			this.visualization.hide()
		}
		const fit = (finish = false) => {
			frame = 0
			if (this.mode === "arc") {
				const first = anchor ?? samples[0],
					last = samples.at(-1)
				this.referencePoints = first.eq(last) ? [] : [first, new SVG.Point(arcBend(first, last)), last]
			} else {
				this.referencePoints = fitFreehand(samples, finish ? grid() : 0, 1 / controller.currentZoom).map(
					(p) => new SVG.Point(p)
				)
			}
			if (this.referencePoints.length) {
				this.visualization.show()
				// A preview needs no hit geometry, selection outline or layout reads.
				if (!finish && this.mode === "freehand")
					this.componentVisualization.plot(pathData(freehandSegments(this.referencePoints)))
				else this.update()
			} else this.visualization.hide()
		}
		const point = (event: PointerEvent) => {
			let p = CanvasController.eventToPoint(event, false)
			if (this.mode === "arc" && !event.shiftKey) p = SnapController.instance.snapPoint(p, this)
			cursor.moveTo(p)
			return p
		}
		canvas.addEventListener(
			"pointerdown",
			(event) => {
				if (pointer != null || !event.isPrimary || event.button !== 0) return
				event.preventDefault()
				pointer = event.pointerId
				canvas.setPointerCapture(pointer)
				samples.push(point(event))
				this.updateTheme()
			},
			options
		)
		canvas.addEventListener(
			"pointermove",
			(event) => {
				if (!event.isPrimary) return
				const p = point(event)
				if (pointer !== event.pointerId && !anchor) return
				if (this.mode === "arc") {
					if (anchor) samples.length = 0
					else samples.length = 1
					samples.push(p)
					fit()
					return
				}
				// Fast pen motion may produce several samples between animation frames.
				for (const sample of event.getCoalescedEvents?.() ?? []) {
					samples.push(CanvasController.eventToPoint(sample, false))
				}
				samples.push(p)
				if (!frame) frame = requestAnimationFrame(() => fit())
			},
			options
		)
		canvas.addEventListener(
			"pointerup",
			(event) => {
				if (event.pointerId !== pointer) return
				samples.push(point(event))
				cancelAnimationFrame(frame)
				fit(true)
				if (this.mode === "arc" && !this.referencePoints.length) anchor ??= samples[0]
				release()
				if (this.referencePoints.length) done(event)
			},
			options
		)
		canvas.addEventListener(
			"lostpointercapture",
			(event) => {
				if (event.pointerId === pointer) cancel()
			},
			options
		)
		canvas.addEventListener("pointercancel", cancel, options)
		window.addEventListener("blur", cancel, options)
		return () => {
			events.abort()
			release()
			canvas.style.touchAction = oldAction
		}
	}

	public placeFinish() {
		// The freehand tool has no trailing preview knot.
		this.finishedPlacing = this.referencePoints.length >= 2
	}

	public viewSelected(show: boolean) {
		this.resizable(show && this.isSelected && SelectionController.instance.currentlySelectedComponents.length === 1)
		super.viewSelected(show)
	}

	public updateTheme() {
		const width = this.strokeInfo.width.convertToUnit("px").value
		this.componentVisualization.stroke({
			color: this.strokeInfo.color === "default" ? defaultStroke : this.strokeInfo.color,
			width,
			opacity: this.strokeInfo.opacity,
			linecap: "round",
			linejoin: "round",
			dasharray: this.strokeDasharray,
		})
		this.dragElement.stroke({ width: Math.max(5, width) })
	}

	// Retain all filtered samples, but give long strokes a manageable number of handles.
	protected resizeIndices(): number[] {
		const n = this.referencePoints.length - 1
		if (this.mode !== "freehand" || n < 12) return super.resizeIndices()
		const spans = Math.min(64, Math.ceil(n / 4))
		return Array.from({ length: spans + 1 }, (_, i) => Math.round((i * n) / spans))
	}

	protected movePointTo(index: number, position: SVG.Point) {
		if (this.mode === "freehand") {
			const indices = this.resizeIndices()
			const current = indices.indexOf(index)
			const delta = position.sub(this.referencePoints[index])
			// Blend the displacement down to zero at both adjacent handles.
			for (const adjacent of [indices[current - 1], indices[current + 1]]) {
				if (adjacent == null) continue
				const step = Math.sign(adjacent - index)
				for (let j = index + step; j !== adjacent; j += step) {
					const weight = 0.5 + 0.5 * Math.cos((Math.PI * (j - index)) / (adjacent - index))
					this.referencePoints[j] = this.referencePoints[j].add(
						new SVG.Point(delta.x * weight, delta.y * weight)
					)
				}
			}
		}
		if (this.mode !== "arc") return super.movePointTo(index, position)
		const [start, bend, end] = this.referencePoints
		const first = index === 0 ? position.clone() : start,
			last = index === 2 ? position.clone() : end
		if (first.eq(last)) return
		const ratio = bendRatio(start, index === 1 ? position : bend, end)
		this.referencePoints = [first, new SVG.Point(arcBend(first, last, ratio)), last]
		this.update()
	}

	private paintStroke(curve: Cubic[], d: string) {
		const count = this.arrows.filter((arrow) => arrow.value).length
		if (!count || !curve.length) {
			for (const head of this.heads) head.hide()
			this.componentVisualization.plot(d)
			return
		}
		const clone = (seg: Cubic): Cubic => ({
			start: { ...seg.start },
			a: { ...seg.a },
			b: { ...seg.b },
			end: { ...seg.end },
		})
		const source = curve.map(clone)
		const painted = curve.map(clone)
		const { size: normalSize, path } = arrowGeometry("stealth", this.strokeInfo.width.convertToUnit("pt").value)
		// Short arcs must still fit both heads without their bases overlapping.
		const length = curve.reduce((sum, { start, end }) => sum + Math.hypot(end.x - start.x, end.y - start.y), 0)
		const size = Math.min(normalSize, length / (count + 0.25))
		// Read the direction where the stroke will meet the head, past a hook shorter than the head.
		const look = Math.min(length * 0.3, Math.max(size * 0.85, 12))
		for (const [i, head] of this.heads.entries()) {
			if (!this.arrows[i].value || !painted.length) {
				head.hide()
				continue
			}
			const atStart = i === 0
			const tipDir = outwardTangent(source, atStart, 0)
			const approach = outwardTangent(source, atStart, look)
			const square = tipDir.x * approach.x + tipDir.y * approach.y > Math.cos((10 * Math.PI) / 180)
			const dir = square ? tipDir : approach
			if (!square) straightenTip(painted, atStart, look, dir)
			const segment = atStart ? painted[0] : painted.at(-1)
			const tip = atStart ? segment.start : segment.end
			const angle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI
			head.show()
				.plot(path)
				.fill({
					color: this.strokeInfo.color === "default" ? defaultStroke : this.strokeInfo.color,
					opacity: this.strokeInfo.opacity,
				})
				.attr(
					"transform",
					"translate(" + tip.x + " " + tip.y + ") rotate(" + angle + ") scale(" + size + ") translate(-1 -.5)"
				)
			trimTip(painted, size / 2, atStart)
		}
		this.componentVisualization.plot(
			painted.length ? pathData(painted) : "M" + curve[0].start.x + " " + curve[0].start.y
		)
	}

	public update() {
		if (this.referencePoints.length < 2) return
		const [start, bend, end] = this.referencePoints
		const curve =
			this.mode === "arc" ? arcSegments(start, bend, end)
			: this.mode === "freehand" ? freehandSegments(this.referencePoints)
			: interpolateSpline(this.referencePoints)
		const d = curve.length ? pathData(curve) : "M" + start.x + " " + start.y
		this.paintStroke(curve, d)
		this.dragElement.plot(d)
		this.selectionElement.plot(d)
		this.outline = splineOutline(curve)
		this._bbox = this.visualization.bbox()
		this.position = new SVG.Point(this.bbox.cx, this.bbox.cy)
		this.referencePosition = new SVG.Point(this.bbox.w / 2, this.bbox.h / 2)
		// A group retains references to its members' snap points.
		const pins = this.mode === "legacy" ? this.referencePoints : [start, this.referencePoints.at(-1)]
		this.snappingPoints = pins.map((point, i) => {
			const snap = this.snappingPoints[i] ?? new SnapPoint(this, "", point)
			snap.updateRelPosition(point)
			return snap
		})
		this.recalculateSnappingPoints()
		this.recalculateResizePoints()
	}

	protected recalculateSelectionVisuals() {
		this.selectionElement.plot(this.dragElement.attr("d"))
	}

	public isInsideSelectionRectangle(rect: SVG.Box) {
		return this.outline.some(
			({ x, y }, i) =>
				i > 0 &&
				lineRectIntersection(
					[
						[this.outline[i - 1].x, this.outline[i - 1].y],
						[x, y],
					],
					rect
				)
		)
	}

	public connectionOutlines() {
		return this.outline.length ?
				[contactOutline(this.outline, false, this.strokeInfo.width.convertToUnit("px").value / 2)]
			:	[]
	}

	public toJson(): SplineSaveObject {
		const data = { ...(super.toJson() as SplineSaveObject), type: "spline" }
		if (this.mode !== "legacy") data.curveMode = this.mode
		if (this.arrows[0].value) data.startArrow = "stealth"
		if (this.arrows[1].value) data.endArrow = "stealth"
		return data
	}

	protected applyJson(save: SplineSaveObject) {
		super.applyJson(save)
		this.arrows[0].value = save.startArrow === "stealth"
		this.arrows[1].value = save.endArrow === "stealth"
		this.updateTheme()
		this.update()
	}

	public static fromJson(save: SplineSaveObject) {
		if (!(save.points?.length >= 2)) return null
		const mode =
			save.curveMode === "arc" && save.points.length === 3 ? "arc"
			: save.curveMode === "freehand" ? "freehand"
			: "legacy"
		return new SplineComponent(mode)
	}

	public copyForPlacement() {
		return new SplineComponent(this.mode)
	}
}
