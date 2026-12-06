import * as SVG from "@svgdotjs/svg.js"
import {
	DirectionInfo,
	CanvasController,
	basicDirections,
	defaultBasicDirection,
	SnappingInfo,
	SnapDragHandler,
	AdjustDragHandler,
	defaultStroke,
	MainController,
	SelectionController,
	NodeComponent,
	NodeSaveObject,
	FillInfo,
	Fillable,
	StrokeInfo,
	Strokable,
	closestBasicDirection,
	BooleanProperty,
	ChoiceEntry,
	ChoiceProperty,
	ColorProperty,
	convertTextToNativeSVGText,
	MathjaxParser,
	PropertyCategories,
	RadioButtonProperty,
	SectionHeaderProperty,
	SliderProperty,
	strokeStyleChoices,
	TextAreaProperty,
	defaultTextPlaceholder,
	textConverter,
	themeInkColor,
	TikzNodeCommand,
} from "../internal"
import { drawingFonts, drawingFont, DrawingFont } from "../utils/drawingFonts"
import { resizeSVG, roundTikz } from "../utils/selectionHelper"

export type FontSize = ChoiceEntry & {
	size: number
}
export const fontSizes: FontSize[] = [
	{ key: "tiny", name: "tiny", size: 5 },
	{ key: "scriptsize", name: "scriptsize", size: 7 },
	{ key: "footnotesize", name: "footnotesize", size: 8 },
	{ key: "small", name: "small", size: 9 },
	{ key: "normalsize", name: "normalsize", size: 10 },
	{ key: "large", name: "large", size: 12 },
	{ key: "Large", name: "Large", size: 14.4 },
	{ key: "LARGE", name: "LARGE", size: 17.28 },
	{ key: "huge", name: "huge", size: 20.74 },
	{ key: "Huge", name: "Huge", size: 24.88 },
]
export const defaultFontSize = fontSizes[4]

export type Text = {
	text: string
	align?: TextAlign
	justify?: TextJustify
	fontFamily?: string
	fontSize?: string | number
	innerSep?: SVG.Number
	color?: string | "default"
	showPlaceholderText?: boolean
	useHyphenation?: boolean
}

export enum TextAlign {
	LEFT,
	CENTER,
	RIGHT,
	JUSTIFY,
}

export enum TextJustify {
	START = -1,
	CENTER = 0,
	END = 1,
}

type TextAlignOption = { key: string; name: string; isMaterialSymbol: boolean; numberID: any }

/**
 * Box the text of a shape is laid out in, in local coordinates: half its size around the shape's center, and how far
 * inside that box the text area starts in addition to the inner sep.
 */
export type TextFrame = {
	halfSize: SVG.Point
	inset: SVG.Number
}

export type ShapeSaveObject = NodeSaveObject & {
	fill?: FillInfo
	stroke?: StrokeInfo
	size: SVG.Point
	text?: Text
}

export const dashArrayToPattern = (linewidth: SVG.Number, dasharray: number[]): string => {
	let pattern = []
	for (let index = 0; index < dasharray.length - 1; index += 2) {
		const onElement = dasharray[index]
		const offElement = dasharray[index + 1]
		pattern.push("on " + linewidth.times(onElement).toString())
		pattern.push("off " + linewidth.times(offElement).toString())
	}
	return "dash pattern={" + pattern.join(" ") + "}"
}

export abstract class ShapeComponent extends Strokable(Fillable(NodeComponent)) {
	protected placePoint: SVG.Point

	// text inside the shape
	private textAreaProperty: TextAreaProperty
	private textAreaPlaceHolder: BooleanProperty
	private textAreaHyphenation: BooleanProperty
	private textAreaAlign: RadioButtonProperty<TextAlignOption>
	private textAreaJustify: RadioButtonProperty<TextAlignOption>
	private textFontFamily: ChoiceProperty<DrawingFont>
	private textFontSize: SliderProperty
	private textInnerSep: SliderProperty
	private textColor: ColorProperty
	private textSVG: SVG.G

	protected createAsText: boolean
	private useHyphenation: boolean

	public constructor(createAsText: boolean = false) {
		super()
		this.strokeWidthProperty.value = new SVG.Number("0.4pt")
		this.strokeInfo.width = this.strokeWidthProperty.value
		this.resizeVisualizations = new Map<DirectionInfo, SVG.Element>()

		this.snappingPoints = []
		CanvasController.instance.canvas.add(this.visualization)

		this.createAsText = createAsText
		this.useHyphenation = false
		this.addTextProperties()
	}

	private addTextProperties() {
		const createAsText = this.createAsText
		this.properties.add(PropertyCategories.text, new SectionHeaderProperty("Text", undefined, "text:header"))
		this.textAreaProperty = new TextAreaProperty("", undefined, "text:area")
		if (createAsText) {
			this.strokeStyleProperty.value = strokeStyleChoices[1]
		}
		this.textAreaProperty.addChangeListener((ev) => {
			this.update()
		})
		this.properties.add(PropertyCategories.text, this.textAreaProperty)

		this.textAreaPlaceHolder = new BooleanProperty(
			"Placeholder",
			createAsText,
			undefined,
			undefined,
			"text:placeholder"
		)
		this.textAreaPlaceHolder.addChangeListener((ev) => {
			this.createAsText = ev.value
			this.update()
		})
		this.properties.add(PropertyCategories.text, this.textAreaPlaceHolder)

		this.textAreaHyphenation = new BooleanProperty(
			"Hyphenation",
			this.useHyphenation,
			undefined,
			undefined,
			"text:hyphenation"
		)
		this.textAreaHyphenation.addChangeListener((ev) => {
			this.useHyphenation = ev.value
			this.update()
		})
		this.properties.add(PropertyCategories.text, this.textAreaHyphenation)

		this.textAreaAlign = new RadioButtonProperty<TextAlignOption>(
			"Align",
			[
				{ key: "LEFT", name: "format_align_left", isMaterialSymbol: true, numberID: TextAlign.LEFT },
				{ key: "CENTER", name: "format_align_center", isMaterialSymbol: true, numberID: TextAlign.CENTER },
				{ key: "RIGHT", name: "format_align_right", isMaterialSymbol: true, numberID: TextAlign.RIGHT },
				{ key: "JUSTIFY", name: "format_align_justify", isMaterialSymbol: true, numberID: TextAlign.JUSTIFY },
			],
			{ key: "CENTER", name: "format_align_center", isMaterialSymbol: true, numberID: TextAlign.CENTER },
			undefined,
			"text:align"
		)
		this.textAreaAlign.addChangeListener((ev) => {
			this.update()
		})
		this.properties.add(PropertyCategories.text, this.textAreaAlign)

		this.textAreaJustify = new RadioButtonProperty<TextAlignOption>(
			"Justify",
			[
				{ key: "START", name: "vertical_align_top", isMaterialSymbol: true, numberID: TextJustify.START },
				{ key: "CENTER", name: "vertical_align_center", isMaterialSymbol: true, numberID: TextJustify.CENTER },
				{ key: "END", name: "vertical_align_bottom", isMaterialSymbol: true, numberID: TextJustify.END },
			],
			{ key: "CENTER", name: "vertical_align_center", isMaterialSymbol: true, numberID: TextJustify.CENTER },
			undefined,
			"text:justify"
		)
		this.textAreaJustify.addChangeListener((ev) => {
			this.update()
		})
		this.properties.add(PropertyCategories.text, this.textAreaJustify)

		this.textFontFamily = new ChoiceProperty("Font", drawingFonts, drawingFonts[0], "", "text:fontfamily")
		this.textFontFamily.addChangeListener(() => this.update())
		this.properties.add(PropertyCategories.text, this.textFontFamily)

		this.textFontSize = new SliderProperty(
			"Font size",
			4,
			72,
			0.5,
			new SVG.Number(10, "pt"),
			undefined,
			undefined,
			"text:fontsize"
		)
		this.textFontSize.addChangeListener((ev) => {
			this.update()
		})
		this.properties.add(PropertyCategories.text, this.textFontSize)

		this.textInnerSep = new SliderProperty(
			"Inner sep",
			0,
			10,
			0.1,
			new SVG.Number(5, "pt"),
			undefined,
			undefined,
			"text:innersep"
		)
		this.textInnerSep.addChangeListener((ev) => {
			this.update()
		})
		this.properties.add(PropertyCategories.text, this.textInnerSep)

		const defaultTextColor = themeInkColor()
		this.textColor = new ColorProperty("Color", defaultTextColor, undefined, undefined, "text:color")
		this.textColor.addChangeListener((ev) => {
			this.updateText()
		})
		this.properties.add(PropertyCategories.text, this.textColor)
	}

	/**
	 * Where the text goes. Default (rectangle): the whole shape, with the text starting one stroke width inside it.
	 */
	protected textFrame(): TextFrame {
		return { halfSize: this.size.div(2), inset: this.strokeInfo.width }
	}

	public moveTo(position: SVG.Point): void {
		this.position = position
		this.update()
	}

	public rotate(angleDeg: number): void {
		this.rotationDeg += angleDeg
		this.simplifyRotationAngle()
		this.update()
	}

	protected recalculateResizePoints() {
		const halfsize = this.size.div(2)
		const transformMatrix = this.getTransformMatrix()
		for (const [dir, viz] of this.resizeVisualizations) {
			let pos = halfsize.add(halfsize.mul(dir.direction)).transform(transformMatrix)
			viz.center(pos.x, pos.y)
		}
	}

	protected applyJson(saveObject: ShapeSaveObject): void {
		super.applyJson(saveObject)
		this.placePoint = this.position
		this.size = new SVG.Point(saveObject.size)
		this.referencePosition = this.size.div(2)

		if (saveObject.text) {
			// Older saves leave out left and top for a shape with text. For an empty shape that shows the placeholder
			// they wrote neither, whatever it was set to; new shapes are centered, so that is read.
			const empty = saveObject.text.text == undefined || saveObject.text.text === ""
			let text: Text = {
				text: saveObject.text.text == undefined ? "" : saveObject.text.text,
				align: saveObject.text.align ?? (empty ? TextAlign.CENTER : TextAlign.LEFT),
				justify: saveObject.text.justify ?? (empty ? TextJustify.CENTER : TextJustify.START),
				showPlaceholderText: saveObject.text.showPlaceholderText ?? false,
				useHyphenation: saveObject.text.useHyphenation ?? false,
			}
			this.createAsText = text.showPlaceholderText
			this.useHyphenation = text.useHyphenation
			this.textAreaProperty.value = text.text
			this.textAreaPlaceHolder.value = this.createAsText
			this.textAreaHyphenation.value = this.useHyphenation
			this.textAreaAlign.value =
				Object.values(this.textAreaAlign.options).find((item) => item.numberID == text.align) ??
				this.textAreaAlign.options[0]
			this.textAreaJustify.value =
				Object.values(this.textAreaJustify.options).find((item) => item.numberID == text.justify) ??
				this.textAreaJustify.options[0]

			this.textFontFamily.value = drawingFont(saveObject.text.fontFamily)
			this.textFontSize.value = this.parseSavedFontSize(saveObject.text.fontSize)

			if (saveObject.text.innerSep) {
				if (!(typeof saveObject.text.innerSep == "string")) {
					// SVG.Number as object
					this.textInnerSep.value = new SVG.Number(
						saveObject.text.innerSep.value,
						saveObject.text.innerSep.unit
					)
				} else {
					// SVG.Number as string
					this.textInnerSep.value = new SVG.Number(saveObject.text.innerSep)
				}
			} else {
				this.textInnerSep.value = new SVG.Number("5pt")
			}

			if (saveObject.text.color) {
				this.textColor.value = new SVG.Color(saveObject.text.color)
			}
		}
	}

	public toJson(): ShapeSaveObject {
		const data = super.toJson() as ShapeSaveObject
		data.size = this.size

		// the text settings are saved whenever the shape shows text: its own, or the placeholder of an empty one
		const text = this.textAreaProperty.value ?? ""
		if (text !== "" || this.createAsText) {
			const textData: Text = {
				text: text,
				// always written: older saves left out left and top (see applyJson)
				align: this.textAreaAlign.value.numberID,
				justify: this.textAreaJustify.value.numberID,
			}
			if (this.textFontFamily.value.key !== drawingFonts[0].key) {
				textData.fontFamily = this.textFontFamily.value.key
			}
			if (this.textFontSize.value.value !== 10) {
				textData.fontSize = this.textFontSize.value.value
			}
			if (this.textInnerSep.value.value !== 5) {
				textData.innerSep = this.textInnerSep.value
			}
			if (this.textColor.value) {
				textData.color = this.textColor.value.toString()
			}
			textData.showPlaceholderText = this.createAsText || undefined
			textData.useHyphenation = this.useHyphenation || undefined
			data.text = textData
		}

		return data
	}

	private parseSavedFontSize(saved: Text["fontSize"]): SVG.Number {
		if (typeof saved === "number" && !Number.isNaN(saved)) {
			return new SVG.Number(saved, "pt")
		}
		if (typeof saved === "string") {
			const named = fontSizes.find((item) => item.key == saved)
			if (named) {
				return new SVG.Number(named.size, "pt")
			}
			const parsed = Number.parseFloat(saved)
			if (!Number.isNaN(parsed)) {
				return new SVG.Number(parsed, "pt")
			}
		}
		return new SVG.Number(10, "pt")
	}

	public getTransformMatrix(): SVG.Matrix {
		return new SVG.Matrix({
			scaleX: this.scaleState.x,
			scaleY: this.scaleState.y,
			translate: [-this.referencePosition.x, -this.referencePosition.y],
			origin: [this.referencePosition.x, this.referencePosition.y],
		}).lmultiply(
			new SVG.Matrix({
				rotate: -this.rotationDeg,
				translate: [this.position.x, this.position.y],
			})
		)
	}

	public update(): void {
		let strokeWidth = this.strokeInfo.width.convertToUnit("px").value

		let transformMatrix = this.getTransformMatrix()
		const halfSize = this.size.div(2)

		this.dragElement.size(this.size.x, this.size.y)
		this.dragElement.transform(transformMatrix)

		this.componentVisualization.size(
			this.size.x < strokeWidth ? 0 : this.size.x - strokeWidth,
			this.size.y < strokeWidth ? 0 : this.size.y - strokeWidth
		)
		this.componentVisualization.center(halfSize.x, halfSize.y)
		this.componentVisualization.transform(transformMatrix)

		this.defaultTextPosition = halfSize
		this._bbox = this.dragElement.bbox().transform(transformMatrix)

		//update resize pointers
		if (this.isResizing) {
			for (const [direction, viz] of this.resizeVisualizations.entries()) {
				const directionTransformed = direction.direction.transform(
					new SVG.Matrix({
						rotate: -this.rotationDeg,
						scaleX: this.scaleState.x,
						scaleY: this.scaleState.y,
					})
				)
				viz.node.style.cursor = closestBasicDirection(directionTransformed).pointer
			}
		}

		this.recalculateSelectionVisuals()
		this.recalculateSnappingPoints()
		this.recalculateResizePoints()
		this.updatePositionedLabel()
		this.updateText()
	}

	private updateText() {
		this.textSVG?.remove()

		if (this.textAreaProperty.value || this.createAsText) {
			let textData: Text = {
				text: this.textAreaProperty.value || (this.createAsText ? defaultTextPlaceholder : ""),
			}
			textData.align = this.textAreaAlign.value.numberID ?? TextAlign.LEFT
			textData.justify = this.textAreaJustify.value.numberID ?? TextJustify.START
			textData.fontFamily = this.textFontFamily.value.key
			textData.fontSize = this.textFontSize.value.value

			textData.color = this.textColor.value?.toString() || "var(--bs-emphasis-color)"

			const frame = this.textFrame()
			const inset = this.textInnerSep.value.convertToUnit("px").value + frame.inset.convertToUnit("px").value
			let w = 2 * frame.halfSize.x - 2 * inset
			let h = 2 * frame.halfSize.y - 2 * inset
			const textPos = this.position.sub(new SVG.Point(w > 0 ? w : 0, h > 0 ? h : 0).div(2))
			const textBox = new SVG.Box(textPos.x, textPos.y, w > 0 ? w : 0, h > 0 ? h : 0)

			if (this.textSVG) {
				let removeIDs = new Set<string>()
				for (const element of this.textSVG.find("use")) {
					removeIDs.add(element.node.getAttribute("xlink:href"))
				}

				for (const id of removeIDs) {
					CanvasController.instance.canvas.find(id)[0]?.remove()
				}
			}
			this.textSVG = convertTextToNativeSVGText(textData, textBox, this.useHyphenation)

			let transformMatrix = new SVG.Matrix({
				scaleX: this.scaleState.x,
				scaleY: this.scaleState.y,
				origin: [this.position.x, this.position.y],
			}).lmultiply(
				new SVG.Matrix({
					rotate: -this.rotationDeg,
					origin: [this.position.x, this.position.y],
				})
			)
			this.textSVG.transform(transformMatrix)
			this.textSVG.node.style.pointerEvents = "none"

			this.visualization.add(this.textSVG)
		}
	}

	protected buildTikzCommand(command: TikzNodeCommand): void {
		super.buildTikzCommand(command)

		if (this.textAreaProperty.value) {
			let options: string[] = []
			const frame = this.textFrame()

			//treat justify like left aligned
			let alignDir =
				this.textAreaAlign.value.numberID == TextAlign.JUSTIFY ? -1 : this.textAreaAlign.value.numberID - 1
			let dir = new SVG.Point(alignDir, this.textAreaJustify.value.numberID)

			// which anchor and position corresponds to the direction?
			let anchor = basicDirections.find((item) => item.direction.eq(dir)).name
			let pos = this.position.add(dir.mul(frame.halfSize).rotate(this.rotationDeg))
			options.push("anchor=" + anchor)

			switch (this.textAreaAlign.value.numberID) {
				case TextAlign.LEFT:
					options.push("align=left")
					break
				case TextAlign.CENTER:
					options.push("align=center")
					break
				case TextAlign.RIGHT:
					options.push("align=right")
					break
				default:
					options.push("align=justify")
					break
			}

			// text dimensions
			let innerSep = this.textInnerSep.value.plus(frame.inset)
			let textWidth = new SVG.Number(2 * frame.halfSize.x, "px").minus(innerSep.times(2)).convertToUnit("cm")

			options.push(`text width=${roundTikz(textWidth.value)}cm`)
			options.push(`inner sep=${innerSep.toString()}`)

			// shape rotation
			if (this.rotationDeg != 0) {
				options.push("rotate=" + this.rotationDeg)
			}

			//escape special characters
			const replaceDict = {
				"#": "\\#",
				"$": "\\$",
				"%": "\\%",
				"&": "\\&",
				"_": "\\_",
				"{": "\\{",
				"}": "\\}",
				"~": "\\textasciitilde",
				"^": "\\textasciicircum",
				"\\": "\\textbackslash",
				"\n": "\\\\",
			}
			const mathjaxParser = new MathjaxParser()
			const lineSections: string[] = []
			const explicitInputLines = this.textAreaProperty.value.split("\n").map((line) => line.trim())
			for (const inputLine of explicitInputLines) {
				const parsedLine = mathjaxParser.parse(inputLine)
				const lineElements = []
				for (const element of parsedLine) {
					if (element.type == "text") {
						lineElements.push(
							element.text.replaceAll(/[\#\%\$\&\_\{\}\~\^\\\n]/g, (match) => replaceDict[match])
						)
					} else {
						lineElements.push("$" + element.text + "$")
					}
				}
				lineSections.push(lineElements.join(" "))
			}
			let escapedText = lineSections.join("\\\\")

			let fontSizePt = this.textFontSize.value.value
			let fontStr = fontSizePt == 10 ? "" : `\\fontsize{${fontSizePt}pt}{${fontSizePt * 1.2}pt}\\selectfont `
			let latexStr = `${this.textFontFamily.value.tikz} ${fontStr}${escapedText}`
			latexStr =
				this.textColor.value ?
					"\\textcolor" + this.textColor.value.toTikzString() + "{" + latexStr + "}"
				:	latexStr

			command.additionalNodes.push({ options: options, position: pos, content: latexStr, additionalNodes: [] })
		}
	}

	public toSVG(defs: Map<string, SVG.Element>): SVG.Element {
		const copiedSVG = super.toSVG(defs)
		if (this.textSVG) {
			let texts = copiedSVG.find("text") as SVG.List<SVG.Text>
			for (const textElement of texts) {
				let transform = textElement.transform()
				let fontSize = new SVG.Number(textElement.attr("font-size")).convertToUnit("px").value
				let fill = textElement.fill()

				let g = new SVG.G()
				g.fill(fill)
				g.transform(transform)

				let tspans = textElement.find("tspan") as SVG.List<SVG.Tspan>
				for (const tspanElement of tspans) {
					let pathString = textConverter(textElement.attr("font-family")).getD(
						tspanElement.node.textContent,
						{
							x: Number.parseFloat(tspanElement.node.getAttribute("x")),
							y: Number.parseFloat(tspanElement.node.getAttribute("y")),
							fontSize: fontSize,
						}
					)
					let path = new SVG.Path({ d: pathString })
					g.add(path)
				}
				textElement.parent().add(g)
				textElement.remove()
			}

			if (!this.textAreaProperty.value && !this.textAreaPlaceHolder.value) {
				copiedSVG.removeElement(copiedSVG.find(".textSVG")[0])
			}
			this.textSVG.removeClass("textSVG")
			copiedSVG.findOne(".textSVG")?.removeClass("textSVG")
		}

		return copiedSVG
	}

	protected recalculateSelectionVisuals(): void {
		if (this.selectionElement) {
			this.selectionElement
				.size(this.size.x, this.size.y)
				.center(this.size.x / 2, this.size.y / 2)
				.transform(this.getTransformMatrix())
		}
	}

	public updateTheme(): void {
		let strokeColor = this.strokeInfo.color
		if (strokeColor == "default") {
			strokeColor = defaultStroke
		}

		this.componentVisualization?.stroke({
			color: strokeColor,
			opacity: this.strokeInfo.opacity,
			width: this.strokeInfo.opacity == 0 ? 0 : this.strokeInfo.width.convertToUnit("px").value,
			dasharray: this.strokeStyleProperty.value.dasharray
				.map((factor) => this.strokeInfo.width.times(factor).toString())
				.join(" "),
		})

		let fillColor = this.fillInfo.color
		if (fillColor == "default") {
			fillColor = "none"
		}
		this.componentVisualization?.fill({
			color: fillColor,
			opacity: this.fillInfo.opacity,
		})

		let labelColor = defaultStroke
		if (this.labelColor.value) {
			labelColor = this.labelColor.value.toString()
		}

		this.labelRendering?.fill(labelColor)
	}

	public remove(): void {
		for (const [dir, viz] of this.resizeVisualizations) {
			AdjustDragHandler.snapDrag(this, viz, false)
			viz.remove()
		}
		SnapDragHandler.snapDrag(this, false)
		this.visualization.remove()
		this.draggable(false)
		this.resizable(false)
		this.viewSelected(false)
		this.selectionElement?.remove()
	}

	public getSnappingInfo(): SnappingInfo {
		return {
			trackedSnappingPoints: this.snappingPoints,
			additionalSnappingPoints: [],
		}
	}

	public viewSelected(show: boolean): void {
		this.resizable(this.isSelected && show && SelectionController.instance.currentlySelectedComponents.length == 1)
		super.viewSelected(show)
	}

	public getAdjustmentHandleElements(): SVG.Element[] {
		return Array.from(this.resizeVisualizations.values())
	}

	public resizable(resize: boolean): void {
		// general method: work with positions in non rotated reference frame (rotation of rotated positions has to be compensated --> inverse transform Matrix). Rotation is done in update via the transformMatrix
		if (resize == this.isResizing) {
			return
		}
		this.isResizing = resize
		if (resize) {
			let originalPos: SVG.Point
			let originalSize: SVG.Point
			let transformMatrixInv: SVG.Matrix
			const getInitialDim = () => {
				originalPos = this.position.clone()
				originalSize = this.size.clone()
				transformMatrixInv = this.getTransformMatrix().inverse()
			}

			for (const direction of basicDirections) {
				if (direction.key == defaultBasicDirection.key || direction.key == "center") {
					continue
				}

				let viz = resizeSVG()
				this.resizeVisualizations.set(direction, viz)

				let startPoint: SVG.Point
				let oppositePoint: SVG.Point
				AdjustDragHandler.snapDrag(this, viz, true, {
					dragStart: (pos) => {
						getInitialDim()
						let positionLocal = originalPos.transform(transformMatrixInv)
						startPoint = positionLocal.add(direction.direction.mul(originalSize).div(2))
						oppositePoint = positionLocal.add(direction.direction.mul(originalSize).div(-2))
					},
					dragMove: (pos, ev) => {
						pos = pos.transform(transformMatrixInv)
						const pointerEvent = ev as MouseEvent | TouchEvent
						const moveOpposite = !!(pointerEvent && (pointerEvent.ctrlKey || pointerEvent.metaKey))
						let dirAbs = new SVG.Point(Math.abs(direction.direction.x), Math.abs(direction.direction.y))
						let delta = pos.sub(startPoint)

						if (moveOpposite) {
							const centerLocal = originalPos.transform(transformMatrixInv)
							this.size.x = direction.direction.x ? Math.abs(2 * (pos.x - centerLocal.x)) : originalSize.x
							this.size.y = direction.direction.y ? Math.abs(2 * (pos.y - centerLocal.y)) : originalSize.y
							this.referencePosition = this.size.div(2)
							this.position = originalPos.clone()
						} else {
							this.size.x = direction.direction.x ? Math.abs(pos.x - oppositePoint.x) : originalSize.x
							this.size.y = direction.direction.y ? Math.abs(pos.y - oppositePoint.y) : originalSize.y
							this.referencePosition = this.size.div(2)
							this.position = originalPos.add(delta.mul(dirAbs.div(2)).rotate(this.rotationDeg))
						}
						this.update()
					},
					dragEnd: () => {
						return true
					},
				})
			}
			this.update()
		} else {
			for (const [dir, viz] of this.resizeVisualizations) {
				AdjustDragHandler.snapDrag(this, viz, false)
				viz.remove()
			}
			this.resizeVisualizations.clear()
		}
	}

	public placeMove(pos: SVG.Point, ev?: Event): void {
		if (!this.placePoint) {
			// not started placing
		} else {
			let secondPoint: SVG.Point
			if (ev && (ev as MouseEvent | TouchEvent).ctrlKey) {
				// get point on one of the two diagonals
				let diff = pos.sub(this.placePoint)
				if (diff.x * diff.y < 0) {
					secondPoint = new SVG.Point(pos.x - pos.y, pos.y - pos.x)
						.add(this.placePoint.x + this.placePoint.y)
						.div(2)
				} else {
					secondPoint = new SVG.Point(
						this.placePoint.x - this.placePoint.y,
						this.placePoint.y - this.placePoint.x
					)
						.add(pos.x + pos.y)
						.div(2)
				}
			} else {
				secondPoint = pos
			}
			this.position = this.placePoint.add(secondPoint).div(2)
			this.size = new SVG.Point(
				Math.abs(secondPoint.x - this.placePoint.x),
				Math.abs(secondPoint.y - this.placePoint.y)
			)
			this.referencePosition = this.size.div(2)
			this.update()
		}
	}

	public placeStep(pos: SVG.Point, ev?: Event): boolean {
		if (this.finishedPlacing) {
			return true
		}
		if (!this.placePoint) {
			this.placePoint = pos
			this.position = pos
			this.size = new SVG.Point()
			this.referencePosition = this.size.div(2)
			this.componentVisualization.show()
			this.updateTheme()
			return false
		}

		this.placeMove(pos, ev)
		return true
	}

	/** No first corner, or both corners on one point. */
	protected hasNoArea(): boolean {
		return !this.placePoint || (Math.abs(this.size.x) < 1e-3 && Math.abs(this.size.y) < 1e-3)
	}

	public placeFinish(): void {
		if (this.finishedPlacing) {
			return
		}
		this.finishedPlacing = true
		if (this.hasNoArea()) {
			// Enter before the first corner, or two clicks on one point: no shape (a wire needs two points the same
			// way). Finishing used to leave an empty shape at the canvas origin.
			MainController.instance.removeComponent(this)
			return
		}
		this.update()
		this.componentVisualization.show()
		this.updateTheme()
	}
}
