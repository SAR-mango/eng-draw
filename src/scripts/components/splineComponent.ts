import * as SVG from "@svgdotjs/svg.js"
import {
	CanvasController,
	CircuitComponent,
	defaultStroke,
	PathComponent,
	PathSaveObject,
	SelectionController,
	SnapPoint,
	Strokable,
	StrokeInfo,
} from "../internal"
import { contactOutline } from "../snapDrag/connectedNodeMath"
import { lineRectIntersection } from "../utils/selectionHelper"
import { interpolateSpline, splineOutline } from "../utils/spline"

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
		this.displayName = "Spline"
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

	public placeStep(pos: SVG.Point) {
		// A tap may arrive without a move event to position the live endpoint.
		if (!this.isPlaced && this.referencePoints.length) this.referencePoints[this.referencePoints.length - 1] = pos
		return super.placeStep(pos)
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
