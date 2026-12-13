import * as SVG from "@svgdotjs/svg.js"
import {
	CanvasController,
	CircuitComponent,
	defaultStroke,
	PathComponent,
	PathSaveObject,
	SelectionController,
	SnapCursorController,
	SnapPoint,
	Strokable,
	StrokeInfo,
} from "../internal"
import { contactOutline } from "../snapDrag/connectedNodeMath"
import { lineRectIntersection } from "../utils/selectionHelper"
import { curveEndpoint, fitFreehand, interpolateSpline, splineOutline } from "../utils/spline"

type SplineSaveObject = PathSaveObject & { stroke?: StrokeInfo }

/** The editable points are interpolation knots. Control handles are derived and never saved. */
export class SplineComponent extends Strokable(PathComponent) {
	static {
		CircuitComponent.jsonSaveMap.set("spline", SplineComponent)
	}

	declare public componentVisualization: SVG.Path
	declare protected dragElement: SVG.Path
	declare public selectionElement: SVG.Path
	private outline: { x: number; y: number }[] = []

	public constructor() {
		super()
		this.displayName = "Freehand curve"
		this.pointLimit = -1
		this.snappingPoints = []
		this.strokeInfo.width = this.strokeWidthProperty.value = new SVG.Number("0.4pt")
		const canvas = CanvasController.instance.canvas
		this.componentVisualization = canvas.path().fill("none").attr("data-spline", "true")
		this.dragElement = canvas.path().fill("none").stroke({ color: "transparent", linecap: "round" })
		this.dragElement.node.style.pointerEvents = "stroke"
		this.visualization.add(this.componentVisualization).add(this.dragElement)
		this.selectionElement.remove()
		this.selectionElement = canvas.path().fill("none").hide().addClass("selectionElement")
		this.selectionElement.node.style.pointerEvents = "none"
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
			this.referencePoints = []
			this.visualization.hide()
		}
		const fit = () => {
			frame = 0
			this.referencePoints = fitFreehand(samples, grid(), 1 / controller.currentZoom).map((p) => new SVG.Point(p))
			if (this.referencePoints.length) {
				this.visualization.show()
				this.update()
			} else this.visualization.hide()
		}
		const point = (event: PointerEvent) => {
			const p = CanvasController.eventToPoint(event, false)
			cursor.moveTo(new SVG.Point(curveEndpoint(p, grid())))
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
				if (pointer !== event.pointerId) return
				// Fast pen motion may produce several samples between animation frames.
				for (const sample of event.getCoalescedEvents?.() ?? []) {
					samples.push(CanvasController.eventToPoint(sample, false))
				}
				samples.push(p)
				if (!frame) frame = requestAnimationFrame(fit)
			},
			options
		)
		canvas.addEventListener(
			"pointerup",
			(event) => {
				if (event.pointerId !== pointer) return
				samples.push(point(event))
				cancelAnimationFrame(frame)
				fit()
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

	public update() {
		if (!this.referencePoints.length) return
		const curve = interpolateSpline(this.referencePoints)
		const first = this.referencePoints[0]
		const d =
			"M" +
			first.x +
			" " +
			first.y +
			curve.map(({ a, b, end }) => "C" + [a.x, a.y, b.x, b.y, end.x, end.y].join(" ")).join("")
		this.componentVisualization.plot(d)
		this.dragElement.plot(d)
		this.selectionElement.plot(d)
		this.outline = splineOutline(curve)
		this._bbox = this.componentVisualization.bbox()
		this.position = new SVG.Point(this.bbox.cx, this.bbox.cy)
		this.referencePosition = new SVG.Point(this.bbox.w / 2, this.bbox.h / 2)
		// A group retains references to its members' snap points.
		this.snappingPoints = this.referencePoints.map((point, i) => {
			const snap = this.snappingPoints[i] ?? new SnapPoint(this, "", point)
			snap.updateRelPosition(point)
			return snap
		})
		this.recalculateSnappingPoints()
		this.recalculateResizePoints()
	}

	protected recalculateSelectionVisuals() {
		this.selectionElement.plot(this.componentVisualization.attr("d"))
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
		return { ...(super.toJson() as SplineSaveObject), type: "spline" }
	}

	protected applyJson(save: SplineSaveObject) {
		super.applyJson(save)
		this.updateTheme()
		this.update()
	}

	public static fromJson(save: SplineSaveObject) {
		return save.points?.length >= 2 ? new SplineComponent() : null
	}

	public copyForPlacement() {
		return new SplineComponent()
	}
}
