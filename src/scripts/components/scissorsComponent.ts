import * as SVG from "@svgdotjs/svg.js"
import {
	AdjustDragHandler,
	CanvasController,
	CircuitComponent,
	ColorProperty,
	NodeComponent,
	NodeSaveObject,
	PropertyCategories,
	SectionHeaderProperty,
	SelectionController,
	SliderProperty,
	SnappingInfo,
	themeInkColor,
	SnapPoint,
	TikzNodeCommand,
} from "../internal"
import { rotationHandleSVG } from "../utils/selectionHelper"

const SCISSORS_VIEWBOX = { w: 122.88, h: 105.78 }
/** Path units are 4× the on-canvas size at a given scale slider value. */
const SCISSORS_GEOMETRY_SCALE = 0.25
const SCISSORS_PATH =
	"M95.36,19.84c11-5.17,20.18-5.08,27.52-.1l-65,37.45a12.92,12.92,0,0,1-7.22,3c-2.42.13-3.29-.56-5.39-.95a7.22,7.22,0,0,0-5.4,1l-1.71,1.56c-1.53,1.39-3.37,2.6-3.07,5,.2,1.58,1.55,2.91,3.69,4.06A15.4,15.4,0,0,1,42.56,76,17.92,17.92,0,0,1,44,82.5c-.39,7.55-3.92,14.07-12.41,19-9.68,6-17.86,5.27-25.18.86C2,98.93,0,94.82,0,90.16,0,83,3.41,77.26,8.73,72.78A73.68,73.68,0,0,1,20.66,65.1l14-10.95.25.85L95.36,19.84Zm0,66.1c11,5.17,20.18,5.08,27.52.1L69.16,55.09,55.53,62.78,95.36,85.94ZM42.29,46.56a7.4,7.4,0,0,1-2.41-1L38.17,44c-1.53-1.39-3.37-2.6-3.07-5,.2-1.59,1.55-2.92,3.69-4.06a15.44,15.44,0,0,0,3.77-5.2A17.86,17.86,0,0,0,44,23.29c-.39-7.55-3.92-14.08-12.41-19C21.93-1.63,13.75-.95,6.43,3.46,2,6.85,0,11,0,15.63,0,22.74,3.41,28.53,8.73,33a73,73,0,0,0,11.93,7.68L34.24,51.31l.6-.35.06-.18.12.08,7.27-4.3ZM32.85,30.43c3.91-2.55,4.31-6.85,2.87-10.95C34.57,16.19,32.1,13.35,28.4,11A21.36,21.36,0,0,0,15.88,7.77c-8.44.77-10,8.29-6.35,14.86a17.07,17.07,0,0,0,7.37,6.92A24.19,24.19,0,0,0,24.44,32a12.16,12.16,0,0,0,8.41-1.56ZM55.08,53.11a3.58,3.58,0,1,1-3.57-3.58,3.57,3.57,0,0,1,3.57,3.58ZM32.85,75.36c3.91,2.55,4.31,6.84,2.87,10.94-1.15,3.3-3.62,6.13-7.32,8.53A21.44,21.44,0,0,1,15.88,98c-8.44-.78-10-8.3-6.35-14.87a17,17,0,0,1,7.37-6.91,23.94,23.94,0,0,1,7.54-2.45,12.16,12.16,0,0,1,8.41,1.57Z"

export type ScissorsSaveObject = NodeSaveObject & {
	color?: string
}

export class ScissorsComponent extends NodeComponent {
	private static jsonID = "scissors"
	static {
		CircuitComponent.jsonSaveMap.set(ScissorsComponent.jsonID, ScissorsComponent)
	}

	private path: SVG.Path
	protected scaleProperty: SliderProperty
	protected fillColorProperty: ColorProperty
	private rotationHandle: SVG.Element | null = null

	constructor() {
		super()
		this.displayName = "Scissors"
		this.snapToGrid = false
		this.size = new SVG.Point(SCISSORS_VIEWBOX.w, SCISSORS_VIEWBOX.h)
		this.referencePosition = this.size.div(2)
		this.scaleState = new SVG.Point(0.4, 0.4)

		this.scaleProperty = new SliderProperty(
			"Scale",
			0.1,
			10,
			0.01,
			new SVG.Number(0.4),
			true,
			undefined,
			"manipulation:scale"
		)
		this.scaleProperty.addChangeListener((ev) => {
			this.scaleState = new SVG.Point(
				Math.sign(this.scaleState.x) * ev.value.value,
				Math.sign(this.scaleState.y) * ev.value.value
			)
			this.update()
		})
		this.properties.add(PropertyCategories.manipulation, this.scaleProperty)

		const defaultColor = themeInkColor()
		this.properties.add(PropertyCategories.fill, new SectionHeaderProperty("Fill", undefined, "fill:header"))
		this.fillColorProperty = new ColorProperty("Color", defaultColor, false, undefined, "fill:color")
		this.fillColorProperty.addChangeListener(() => this.updateTheme())
		this.properties.add(PropertyCategories.fill, this.fillColorProperty)

		this.path = CanvasController.instance.canvas.path(SCISSORS_PATH)
		this.path.attr({ "fill-rule": "evenodd" })
		this.path.node.style.pointerEvents = "none"

		this.dragElement = CanvasController.instance.canvas.rect(this.size.x, this.size.y)
		this.dragElement.attr({ fill: "transparent", stroke: "none" })

		this.visualization.add(this.path)
		this.visualization.add(this.dragElement)

		this.snappingPoints = [new SnapPoint(this, "center", this.referencePosition.clone())]
		this.updateTheme()
		this.update()
	}

	public getSnappingInfo(): SnappingInfo {
		return {
			trackedSnappingPoints: this.snappingPoints,
			additionalSnappingPoints: [],
		}
	}

	public updateTheme() {
		super.updateTheme()
		const color = this.fillColorProperty.value ? this.fillColorProperty.value.toRgb() : "#ffffff"
		this.path.fill(color)
		this.path.stroke("none")
	}

	public getTransformMatrix(): SVG.Matrix {
		return new SVG.Matrix({
			scaleX: this.scaleState.x * SCISSORS_GEOMETRY_SCALE,
			scaleY: this.scaleState.y * SCISSORS_GEOMETRY_SCALE,
			translate: [-this.referencePosition.x, -this.referencePosition.y],
			origin: [this.referencePosition.x, this.referencePosition.y],
		}).lmultiply(
			new SVG.Matrix({
				rotate: -this.rotationDeg,
				translate: [this.position.x, this.position.y],
			})
		)
	}

	public update() {
		const transform = this.getTransformMatrix()
		this.path.transform(transform)
		this.dragElement.size(this.size.x, this.size.y).transform(transform)
		this._bbox = new SVG.Box(0, 0, this.size.x, this.size.y).transform(transform)
		this.defaultTextPosition = this.referencePosition.clone()
		this.updatePositionedLabel()
		this.recalculateSelectionVisuals()
		this.recalculateSnappingPoints()
		this.recalculateResizePoints()
	}

	protected recalculateSelectionVisuals(): void {
		if (this.selectionElement) {
			this.selectionElement
				.size(this.size.x, this.size.y)
				.move(0, 0)
				.transform(this.getTransformMatrix())
		}
	}

	public viewSelected(show: boolean): void {
		this.resizable(this.isSelected && show && SelectionController.instance.currentlySelectedComponents.length == 1)
		super.viewSelected(show)
	}

	public getAdjustmentHandleElements(): SVG.Element[] {
		return this.rotationHandle ? [this.rotationHandle] : []
	}

	public resizable(resize: boolean): void {
		if (resize == this.isResizing) {
			return
		}
		this.isResizing = resize
		if (resize) {
			this.rotationHandle = rotationHandleSVG()
			AdjustDragHandler.snapDrag(this, this.rotationHandle, true, {
				dragMove: (_pos, ev) => {
					const pointer = CanvasController.eventToPoint(ev, false)
					const dx = pointer.x - this.position.x
					const dy = pointer.y - this.position.y
					if (dx * dx + dy * dy < 4) {
						return
					}
					this.rotationDeg = (Math.atan2(-dy, dx) * 180) / Math.PI
					this.simplifyRotationAngle()
					this.update()
				},
				dragEnd: () => true,
			})
			this.recalculateResizePoints()
		} else if (this.rotationHandle) {
			AdjustDragHandler.snapDrag(this, this.rotationHandle, false)
			this.rotationHandle.remove()
			this.rotationHandle = null
		}
	}

	protected recalculateResizePoints(): void {
		if (!this.rotationHandle) {
			return
		}
		const radius = this.rotationHandleRadius()
		const theta = (this.rotationDeg * Math.PI) / 180
		this.rotationHandle.center(
			this.position.x + radius * Math.cos(theta),
			this.position.y - radius * Math.sin(theta)
		)
	}

	private rotationHandleRadius(): number {
		const w = this.size.x * Math.abs(this.scaleState.x) * SCISSORS_GEOMETRY_SCALE
		const h = this.size.y * Math.abs(this.scaleState.y) * SCISSORS_GEOMETRY_SCALE
		return Math.hypot(w, h) / 2 + 14
	}

	public toJson(): ScissorsSaveObject {
		const data = super.toJson() as ScissorsSaveObject
		data.type = ScissorsComponent.jsonID
		if (this.fillColorProperty.value) {
			data.color = this.fillColorProperty.value.toRgb()
		}
		return data
	}

	protected applyJson(saveObject: ScissorsSaveObject): void {
		super.applyJson(saveObject)
		if (saveObject.color) {
			this.fillColorProperty.value = new SVG.Color(saveObject.color)
		}
		this.scaleProperty.value = new SVG.Number(Math.abs(this.scaleState.x))
		this.update()
		this.updateTheme()
	}

	public static fromJson(_saveObject: ScissorsSaveObject): ScissorsComponent {
		return new ScissorsComponent()
	}

	protected buildTikzCommand(command: TikzNodeCommand): void {
		super.buildTikzCommand(command)
		command.options = command.options.filter(
			(option) => !option.startsWith("xscale=") && !option.startsWith("yscale=")
		)
		const scaleX = this.scaleState.x * SCISSORS_GEOMETRY_SCALE
		const scaleY = this.scaleState.y * SCISSORS_GEOMETRY_SCALE
		if (scaleX != 1) {
			command.options.push("xscale=" + scaleX)
		}
		if (scaleY != 1) {
			command.options.push("yscale=" + scaleY)
		}
		command.options.push("inner sep=0")
		const color = this.fillColorProperty.value ? this.fillColorProperty.value.toTikzString() : "white"
		const shiftX = (-SCISSORS_VIEWBOX.w / 2).toFixed(2)
		const shiftY = (SCISSORS_VIEWBOX.h / 2).toFixed(2)
		command.content =
			"\\tikz{\\fill[even odd rule, fill=" +
			color +
			", yscale=-1, shift={(" +
			shiftX +
			"pt," +
			shiftY +
			"pt)}] svg {" +
			SCISSORS_PATH +
			"};}"
	}

	public copyForPlacement(): CircuitComponent {
		const copy = new ScissorsComponent()
		copy.rotationDeg = this.rotationDeg
		copy.scaleState = new SVG.Point(this.scaleState)
		copy.scaleProperty.value = new SVG.Number(Math.abs(this.scaleState.x))
		if (this.fillColorProperty.value) {
			copy.fillColorProperty.value = this.fillColorProperty.value
		}
		copy.updateTheme()
		return copy
	}

	public remove(): void {
		this.resizable(false)
		super.remove()
	}
}
