import * as SVG from "@svgdotjs/svg.js"
import {
	AbstractConstructor,
	CanvasController,
	defaultStroke,
	generateLabelRender,
	MathJaxProperty,
	PathComponent,
	PathSaveObject,
	PropertyCategories,
	SectionHeaderProperty,
	SliderProperty,
	approxCompare,
	interpolate,
	BooleanProperty,
	EnvironmentVariableController,
} from "../internal"

export type CurrentLabel = {
	label: string
	dist?: number
	start?: boolean
	below?: boolean
	backwards?: boolean
}

export type CurrentOptions = {
	isVoltageSource?: boolean
	isShort?: boolean
}

const arrowStrokeWidth = 0.5
const currentArrowScale = 16
const defaultRlen = 1.4
const cmtopx = 4800 / 127 // 96px/2.54

export interface Currentable {
	currentLabel: MathJaxProperty
	currentLabelRendering: SVG.Element
	currentArrowRendering: SVG.Element
	currentRendering: SVG.Element

	currentDistance: SliderProperty
	currentPosition: BooleanProperty
	currentDirection: BooleanProperty
	currentLabelPosition: BooleanProperty
}

export function Currentable<TBase extends AbstractConstructor<PathComponent>>(Base: TBase) {
	abstract class Currentable extends Base {
		protected currentLabel: MathJaxProperty
		protected currentLabelRendering: SVG.Element
		protected currentArrowRendering: SVG.Element
		protected currentRendering: SVG.Element

		protected currentDistance: SliderProperty
		protected currentPosition: BooleanProperty
		protected currentDirection: BooleanProperty
		protected currentLabelPosition: BooleanProperty

		private defaultDirectionIsBackwards = false
		private defaultPositionIsAtStart = false

		constructor(...args: any[]) {
			super(...args)
			this.currentLabel = new MathJaxProperty(undefined, undefined, "current:label")
			this.currentDirection = new BooleanProperty("Backwards", false, undefined, undefined, "current:backwards")
			this.currentLabelPosition = new BooleanProperty("Label below", false, undefined, undefined, "current:below")
			this.currentPosition = new BooleanProperty("At start", false, undefined, undefined, "current:start")
			this.currentDistance = new SliderProperty(
				"Distance",
				0,
				1,
				0.1,
				new SVG.Number(0.5, ""),
				true,
				"How far along the line the current arrow is.",
				"current:distance"
			)
		}

		protected generateCurrentRender(): void {
			this.properties.showLabelSettings(PropertyCategories.current, this.currentLabel)
			this.currentLabelRendering = generateLabelRender(this.currentLabelRendering, this.currentLabel)
			this.currentLabelRendering.fill(defaultStroke)

			this.currentRendering?.remove()
			this.currentRendering = new SVG.G()
			this.currentRendering.add(this.currentLabelRendering)
			this.visualization.add(this.currentRendering)
			this.update()
			this.updateTheme()
		}

		protected abstract updateCurrentRender(): void

		protected generateCurrentArrow(
			start: SVG.Point,
			end: SVG.Point,
			northwestDelta: SVG.Point,
			southeastDelta: SVG.Point,
			scale: SVG.Point,
			options?: CurrentOptions
		): { arrow: SVG.Element; labelPos: SVG.Point; labelAnchorDir: SVG.Point } {
			if (!options) {
				options = {}
			}

			const group = new SVG.G()

			const scaleFactor = Math.abs(scale.x)

			let distance = this.currentDistance.value.value

			const globalSettings = EnvironmentVariableController.instance.getGlobalSettings()
			const globalVoltageConvention = globalSettings.voltageConvention

			// overwrite default values if voltage source and voltage convention is noold or EF
			const currentFlip =
				options.isVoltageSource && (globalVoltageConvention == "noold" || globalVoltageConvention == "EF")
			this.defaultDirectionIsBackwards = currentFlip
			this.defaultPositionIsAtStart = currentFlip

			// init default values
			let directionBackwards = this.defaultDirectionIsBackwards
			let positionStart = this.defaultPositionIsAtStart
			let labelPositionBelow = this.currentLabelPosition.value

			// overwrite default values for position and direction if set explicitly
			if (this.currentPosition.value != null) {
				positionStart = this.currentPosition.value
			}
			if (this.currentDirection.value != null) {
				directionBackwards = this.currentDirection.value
			}

			let labelBelow = labelPositionBelow ? -1 : 1

			let diff = end.sub(start)
			let angle = Math.atan2(diff.y, diff.x)
			let endTrans = end.rotate(angle, start, true)

			// in which direction the anchor of the current label should point
			const sin4 = 0.06976 // the sin of 4 degrees
			let labelAnchor = new SVG.Point(
				approxCompare(Math.sin(angle), 0, sin4),
				-approxCompare(Math.cos(angle), 0, sin4)
			).mul(-labelBelow)

			const midTrans = start.add(endTrans).div(2)
			const compStart = midTrans.add(new SVG.Point(northwestDelta.x * scaleFactor, 0))
			const compEnd = midTrans.add(new SVG.Point(southeastDelta.x * scaleFactor, 0))

			const arrowScale = (cmtopx * defaultRlen) / (currentArrowScale / scaleFactor) + 2 * arrowStrokeWidth

			let arrowPositionTrans =
				positionStart ? interpolate(start, compStart, distance) : interpolate(compEnd, endTrans, distance)
			if (options.isShort) {
				arrowPositionTrans = interpolate(start, endTrans, distance)
			}
			const arrowPos = arrowPositionTrans.rotate(-angle, start, true)

			const labelOffset = new SVG.Point(0, -labelBelow * 0.12 * cmtopx)
			let labPos: SVG.Point = arrowPos.add(labelOffset.rotate(-angle, undefined, true))

			const arrowTip = CanvasController.instance.canvas.use("currarrow").fill(defaultStroke)
			const arrowAngle = angle + (directionBackwards ? Math.PI : 0)
			const arrowTipTransform = new SVG.Matrix({
				translate: [-0.85, -0.8],
			}).lmultiply({
				scale: arrowScale,
				rotate: (180 * arrowAngle) / Math.PI,
				translate: arrowPos,
			})
			arrowTip.transform(arrowTipTransform)
			group.add(arrowTip)

			return {
				arrow: group,
				labelPos: labPos,
				labelAnchorDir: labelAnchor,
			}
		}

		public toJson(): PathSaveObject {
			return super.toJson()
		}

		protected applyJson(saveObject: PathSaveObject & { current?: CurrentLabel }): void {
			super.applyJson(saveObject)
		}
	}
	return Currentable
}
