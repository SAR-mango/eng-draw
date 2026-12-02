import * as SVG from "@svgdotjs/svg.js"
import {
	basicDirections,
	CanvasController,
	CircuitComponent,
	defaultBasicDirection,
	ShapeComponent,
	ShapeSaveObject,
	SnapPoint,
	strokeStyleChoices,
	TikzNodeCommand,
} from "../internal"
import { rectRectIntersection, roundTikz } from "../utils/selectionHelper"
import { contactOutline, ContactOutline, XY } from "../snapDrag/connectedNodeMath"

// the text fields are shared with ellipses and live in ShapeSaveObject
export type RectangleSaveObject = ShapeSaveObject

export class RectangleComponent extends ShapeComponent {
	private static jsonID = "rect"
	static {
		CircuitComponent.jsonSaveMap.set(RectangleComponent.jsonID, RectangleComponent)
	}

	declare protected dragElement: SVG.Rect

	public constructor(createAsText: boolean = false) {
		super(createAsText)
		this.displayName = "Rectangle"

		this.componentVisualization = CanvasController.instance.canvas.rect(0, 0)
		this.componentVisualization.hide()

		this.dragElement = CanvasController.instance.canvas.rect(0, 0)
		this.dragElement.attr({
			fill: "transparent",
			stroke: "none",
		})

		this.visualization.add(this.componentVisualization)

		this.visualization.add(this.dragElement)

		this.selectionElement = CanvasController.instance.canvas.rect(0, 0).hide()
		this.selectionElement.node.classList.add("selectionElement")
		this.selectionElement.node.style.pointerEvents = "none"
	}

	/** A rectangle that shows the placeholder when empty (the text tool makes those) is a Text box. */
	public get typeName(): string {
		return this.createAsText ? "Text box" : "Rectangle"
	}

	public recalculateSnappingPoints(matrix?: SVG.Matrix): void {
		let relPositions: { anchorname: string; relPos: SVG.Point }[] = []
		let halfSize = this.size.div(2)
		for (const anchor of basicDirections) {
			if (anchor.key == defaultBasicDirection.key) {
				continue
			}
			relPositions.push({ relPos: halfSize.mul(anchor.direction), anchorname: anchor.name })
		}
		if (!this.snappingPoints || this.snappingPoints.length == 0) {
			for (const element of relPositions) {
				this.snappingPoints.push(new SnapPoint(this, element.anchorname, element.relPos.add(halfSize)))
			}
		} else {
			for (let index = 0; index < relPositions.length; index++) {
				const relPos = relPositions[index].relPos
				const snappingPoint = this.snappingPoints[index]
				snappingPoint.updateRelPosition(relPos.add(halfSize))
				snappingPoint.recalculate()
			}
		}
	}

	/** The stroke is drawn inside the edge, one stroke width wide, so its center line is half a width inside. */
	public connectionOutlines(): ContactOutline[] {
		const strokeWidth = this.strokeInfo.width.convertToUnit("px").value
		const inset = Math.min(strokeWidth / 2, this.size.x / 2, this.size.y / 2)
		const matrix = this.getTransformMatrix()
		const corners = [
			new SVG.Point(inset, inset),
			new SVG.Point(this.size.x - inset, inset),
			new SVG.Point(this.size.x - inset, this.size.y - inset),
			new SVG.Point(inset, this.size.y - inset),
		].map((point) => point.transform(matrix))
		return [contactOutline(corners, true, strokeWidth / 2)]
	}

	/** The corners and edge midpoints (the nodes without the center). */
	public connectionTouchPoints(): XY[] {
		const matrix = this.getTransformMatrix()
		const w = this.size.x
		const h = this.size.y
		const local: [number, number][] = [
			[0, 0],
			[w / 2, 0],
			[w, 0],
			[w, h / 2],
			[w, h],
			[w / 2, h],
			[0, h],
			[0, h / 2],
		]
		return local.map(([x, y]) => {
			const point = new SVG.Point(x, y).transform(matrix)
			return { x: point.x, y: point.y }
		})
	}

	public isInsideSelectionRectangle(selectionRectangle: SVG.Box): boolean {
		const rect = new SVG.Box(
			this.position.x - this.size.x / 2,
			this.position.y - this.size.y / 2,
			this.size.x,
			this.size.y
		)
		return rectRectIntersection(rect, selectionRectangle, this.rotationDeg)
	}

	public toJson(): RectangleSaveObject {
		const data = super.toJson() as RectangleSaveObject
		data.type = RectangleComponent.jsonID
		data.size = this.size.simplifyForJson()
		return data
	}

	protected applyJson(saveObject: RectangleSaveObject): void {
		super.applyJson(saveObject)

		this.update()
		this.componentVisualization.show()
		this.updateTheme()
	}

	static fromJson(saveObject: RectangleSaveObject): RectangleComponent {
		let rectComponent = new RectangleComponent()
		return rectComponent
	}

	/**
	 * override placeFinish: change the default look of the component if the rectangle was created as a text component
	 */
	public placeFinish(): void {
		super.placeFinish()
		// a text box finished without an area was removed
		if (this.createAsText && !this.hasNoArea()) {
			this.strokeOpacityProperty.value = new SVG.Number(0, "%")
			this.strokeInfo.opacity = this.strokeOpacityProperty.value.value / 100
			this.updateTheme()

			this.strokeStyleProperty.value = strokeStyleChoices[0]

			this.update()
		}
	}

	protected buildTikzCommand(command: TikzNodeCommand): void {
		command.options.push("shape=rectangle")
		super.buildTikzCommand(command)

		let strokeWidth = this.strokeInfo.width.convertToUnit("px").value

		command.options.push(
			"minimum width=" +
				roundTikz(new SVG.Number(this.size.x - strokeWidth, "px").convertToUnit("cm").value) +
				"cm"
		)
		command.options.push(
			"minimum height=" +
				roundTikz(new SVG.Number(this.size.y - strokeWidth, "px").convertToUnit("cm").value) +
				"cm"
		)
	}

	public copyForPlacement(): CircuitComponent {
		return new RectangleComponent(this.createAsText)
	}
}
