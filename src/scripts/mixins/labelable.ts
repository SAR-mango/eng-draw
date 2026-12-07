import * as SVG from "@svgdotjs/svg.js"
import {
	AbstractConstructor,
	basicDirections,
	BooleanProperty,
	CanvasController,
	ChoiceEntry,
	ChoiceProperty,
	CircuitComponent,
	ColorProperty,
	ComponentSaveObject,
	defaultBasicDirection,
	DirectionInfo,
	MathJaxProperty,
	SliderProperty,
} from "../internal"

/**
 * A type encompassing all information needed for the label
 */
export type Label = {
	value: string
	rendering?: SVG.Element
	distance?: SVG.Number
	color?: string | "default"
}

export type PositionedLabel = Label & {
	anchor?: string
	position?: string
	relativeToComponent?: boolean
}

export type PathLabel = Label & {
	otherSide?: boolean
}

export function PositionLabelable<TBase extends AbstractConstructor<CircuitComponent>>(Base: TBase) {
	abstract class PositionLabelable extends Base {
		public anchorChoice: ChoiceProperty<DirectionInfo>
		public positionChoice: ChoiceProperty<DirectionInfo>

		protected mathJaxLabel: MathJaxProperty
		protected labelReferenceChoices: ChoiceEntry[] = [
			{ key: "canvas", name: "Canvas" },
			{ key: "component", name: "Component" },
		]
		protected labelReferenceProperty: ChoiceProperty<ChoiceEntry>
		protected labelRendering: SVG.Element
		protected labelDistance: SliderProperty
		protected labelColor: ColorProperty

		constructor(...args: any[]) {
			super(...args)
			this.mathJaxLabel = new MathJaxProperty(undefined, undefined, "label:label")
			this.labelReferenceProperty = new ChoiceProperty(
				"Relative to",
				this.labelReferenceChoices,
				this.labelReferenceChoices[0],
				undefined,
				"label:relative"
			)
			this.anchorChoice = new ChoiceProperty(
				"Anchor",
				basicDirections,
				defaultBasicDirection,
				undefined,
				"label:anchor"
			)
			this.positionChoice = new ChoiceProperty(
				"Position",
				basicDirections,
				defaultBasicDirection,
				undefined,
				"label:position"
			)
			this.labelDistance = new SliderProperty(
				"Gap",
				-0.5,
				1,
				0.01,
				new SVG.Number(0.12, "cm"),
				undefined,
				undefined,
				"label:gap"
			)
			this.labelColor = new ColorProperty("Color", null, undefined, undefined, "label:color")
		}

		public toJson(): ComponentSaveObject {
			return super.toJson()
		}

		protected applyJson(saveObject: ComponentSaveObject & { label?: PositionedLabel }): void {
			super.applyJson(saveObject)
		}

		protected generateLabelRender() {
			this.labelRendering?.remove()
			this.labelRendering = null
		}

		protected anchorPos: DirectionInfo
		protected labelPos: DirectionInfo
		protected abstract updatePositionedLabel(): void
	}
	return PositionLabelable
}

export function PathLabelable<TBase extends AbstractConstructor<CircuitComponent>>(Base: TBase) {
	abstract class PathLabelable extends Base {
		protected mathJaxLabel: MathJaxProperty
		protected labelRendering: SVG.Element
		protected labelDistance: SliderProperty
		protected labelColor: ColorProperty
		protected labelSide: BooleanProperty

		constructor(...args: any[]) {
			super(...args)
			this.mathJaxLabel = new MathJaxProperty(undefined, undefined, "label:label")
			this.labelDistance = new SliderProperty(
				"Gap",
				-0.5,
				1,
				0.01,
				new SVG.Number(0.12, "cm"),
				undefined,
				undefined,
				"label:gap"
			)
			this.labelColor = new ColorProperty("Color", null, undefined, undefined, "label:color")
			this.labelSide = new BooleanProperty("Switch side", undefined, undefined, undefined, "label:side")
		}

		public toJson(): ComponentSaveObject {
			return super.toJson()
		}

		protected applyJson(saveObject: ComponentSaveObject & { label?: PathLabel }): void {
			super.applyJson(saveObject)
		}

		protected generateLabelRender(): void {
			this.labelRendering?.remove()
			this.labelRendering = null
		}

		protected abstract updatePathLabel(): void
	}
	return PathLabelable
}

export function generateLabelRender(labelRendering: SVG.Element, _mathJaxLabel: MathJaxProperty): SVG.Element {
	if (labelRendering) {
		let removeIDs = new Set<string>()
		for (const element of labelRendering.find("use")) {
			removeIDs.add(element.node.getAttribute("xlink:href"))
		}

		for (const id of removeIDs) {
			CanvasController.instance.canvas.find(id)[0]?.remove()
		}
		labelRendering.remove()
	}

	labelRendering = new SVG.G()
	labelRendering.addClass("pointerNone")
	return labelRendering
}
