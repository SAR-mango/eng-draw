import * as SVG from "@svgdotjs/svg.js"
import {
	BooleanProperty,
	wireArrowTarget,
	CanvasController,
	ChoiceEntry,
	ChoiceProperty,
	CircuitComponent,
	ColorProperty,
	ComponentSymbol,
	CornerSignsProperty,
	defaultStroke,
	emptyJunctionCorners,
	isJunctionSymbol,
	JunctionCornerSigns,
	themeInkColor,
	resolvedInk,
	applyCurrentColor,
	keepPolarityUpright,
	EnumOption,
	MainController,
	NodeComponent,
	NodeSaveObject,
	PropertyCategories,
	SaveController,
	SectionHeaderProperty,
	SliderProperty,
	SnappingInfo,
	SnapPoint,
	SymbolOption,
	Variant,
	familyChoiceForTikz,
	familyForTikz,
	FamilyChoice,
	isMultiInputIeeeGate,
	ieeeGateKind,
	isDigitalGate,
	ieeeGateBubbleR,
	gridStep,
	pickerDisplayName,
	ieeeGateInputChoices,
	ieeeGateLayout,
	clampIeeeGateInputs,
	WireComponent,
	Undo,
} from "../internal"
import { drawingRuns } from "./wireJunctions"
import { installAnnotations } from "./annotationHooks"
import { libraryGlyphPt, libraryStrokePx } from "../utils/libraryScale"
import { sequentialHalfHeight } from "../utils/symbolDesign"
import { symbolLeads } from "./pinCentering"
import type { PinLead } from "../utils/pinCentering"
import { placeMathJax } from "../utils/textHelper"
import { XY } from "../snapDrag/connectedNodeMath"

// TODO don't use <use> element as the component visualisation, but directly the symbol's children

export type NodeSymbolSaveObject = NodeSaveObject & {
	id: string
	symbolVersion?: number
	powerPins?: boolean
	autoJunction?: boolean
	options?: string[]
	color?: string
	corners?: Partial<JunctionCornerSigns>
	inputs?: number
	toggledPins?: string[]
	pre?: boolean
	rst?: boolean
}

/**
 * The class representing all node components which are based on static symbols from the symbol database, i.e. node circuitikz symbols
 */
export class NodeSymbolComponent extends NodeComponent {
	private static jsonID = "node"
	static {
		CircuitComponent.jsonSaveMap.set(NodeSymbolComponent.jsonID, NodeSymbolComponent)
	}
	/**
	 * All the possible symbol variants for this node component.
	 */
	public referenceSymbol: ComponentSymbol

	protected optionProperties: Map<BooleanProperty, SymbolOption>
	protected optionEnumProperties: Map<ChoiceProperty<ChoiceEntry>, EnumOption>
	protected componentVariant: Variant

	protected scaleProperty: SliderProperty
	protected fillColorProperty: ColorProperty | null = null
	protected colorProperty: ColorProperty | null = null
	private polarityMarks: SVG.Element[] = []
	private cornerSigns: CornerSignsProperty | null = null
	private sequentialBubbles: SVG.G | null = null
	private toggledPins: string[] = []
	private bubbleX?: (index: number) => number
	private previewCover?: SVG.Circle
	private inputCountProperty: ChoiceProperty<ChoiceEntry> | null = null
	public autoJunction = false
	private powerPins?: BooleanProperty
	private prePin: BooleanProperty | null = null
	private rstPin: BooleanProperty | null = null
	private latchMarks: SVG.G | null = null

	constructor(symbol: ComponentSymbol) {
		super()
		this.displayName = pickerDisplayName(symbol)
		this.referenceSymbol = symbol

		this.optionProperties = new Map()
		this.optionEnumProperties = new Map()

		const bodyScale = symbol.placementScale
		this.scaleState = new SVG.Point(bodyScale, bodyScale)
		this.scaleProperty = new SliderProperty(
			"Scale",
			0.1,
			10,
			0.01,
			new SVG.Number(bodyScale),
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

		if (symbol.tikzName !== "circ") {
			this.colorProperty = new ColorProperty("Color", null, true, undefined, "stroke:color")
			this.colorProperty.addChangeListener(() => {
				this.updateTheme()
				this.update()
			})
			this.properties.add(
				PropertyCategories.stroke,
				new SectionHeaderProperty("Stroke", undefined, "stroke:header")
			)
			this.properties.add(PropertyCategories.stroke, this.colorProperty)
		}

		// initialize UI for options handling
		if (symbol.possibleOptions.length > 0 || symbol.possibleEnumOptions.length > 0) {
			this.properties.add(
				PropertyCategories.options,
				new SectionHeaderProperty("Options", undefined, "options:header")
			)
			for (const option of symbol.possibleOptions) {
				// arrowmos scatters channel arrows over a MOSFET. That control stays off menu symbols.
				if (option.name === "arrowmos") continue
				const property = new BooleanProperty(
					option.displayName ?? option.name,
					false,
					false,
					undefined,
					"options:option" + option.name
				)
				property.addChangeListener((ev) => {
					this.updateOptions()
				})
				this.optionProperties.set(property, option)
				this.properties.add(PropertyCategories.options, property)
			}
			for (const enumOption of symbol.possibleEnumOptions) {
				let choices: ChoiceEntry[] = enumOption.selectNone ? [{ key: "-", name: "Default" }] : []
				enumOption.options.forEach((option) => {
					choices.push({ key: option.name, name: option.displayName ?? option.name })
				})
				const property = new ChoiceProperty(
					enumOption.displayName,
					choices,
					choices[0],
					undefined,
					"options:enum_" + enumOption.displayName
				)

				property.addChangeListener((ev) => {
					this.updateOptions()
				})
				this.optionEnumProperties.set(property, enumOption)
				this.properties.add(PropertyCategories.options, property)
			}
		}

		this.addFamilyProperties(symbol)
		this.addGateInputProperty(symbol)
		this.addLatchPinProperties(symbol)

		this.componentVariant = symbol.getVariant(this.optionsFromProperties())
		this.size = new SVG.Point(this.componentVariant.viewBox.w, this.componentVariant.viewBox.h)
		this.defaultTextPosition = this.componentVariant.textPosition.point.add(this.componentVariant.mid)

		this.componentVisualization = CanvasController.instance.canvas.use(this.componentVariant.symbol)
		if (
			symbol.tikzName === "op amp" ||
			(symbol.tikzName === "buffer" && symbol.version >= 2) ||
			isJunctionSymbol(symbol.tikzName)
		) {
			this.componentVisualization.remove()
			this.componentVisualization = this.cloneInlineSymbol(symbol.tikzName)
		} else if (isDigitalGate(symbol.tikzName)) {
			this.componentVisualization.remove()
			this.componentVisualization = CanvasController.instance.canvas
				.group()
				.attr("data-symbol-id", symbol.tikzName)
			this.applyIeeeGateArtwork()
		}
		if (isJunctionSymbol(symbol.tikzName)) {
			this.cornerSigns = new CornerSignsProperty(
				emptyJunctionCorners(),
				symbol.tikzName === "multiplying junction" ? "times" : "plus"
			)
			this.cornerSigns.addChangeListener(() => {
				this.syncJunctionCorners()
				this.update()
			})
			this.properties.add(
				PropertyCategories.options,
				new SectionHeaderProperty("Signs", undefined, "options:junction-corners-header")
			)
			this.properties.add(PropertyCategories.options, this.cornerSigns)
			this.syncJunctionCorners()
		}
		this.componentVisualization.fill("none")
		this.componentVisualization.stroke(defaultStroke)
		this.componentVisualization.node.style.color = defaultStroke
		// Unfilled bodies are only painted on the stroke. The box still has to catch the pointer,
		// including where a stretched symbol grows past its original click rectangle.
		this.componentVisualization.node.style.pointerEvents = "bounding-box"
		this.referencePosition = this.componentVariant.mid
		this.visualization.add(this.componentVisualization)
		this.dragElement = this.componentVisualization

		if (symbol.tikzName === "circ") {
			const defaultColor = themeInkColor()
			this.properties.add(PropertyCategories.fill, new SectionHeaderProperty("Fill", undefined, "fill:header"))
			this.fillColorProperty = new ColorProperty("Color", defaultColor, false, undefined, "fill:color")
			this.fillColorProperty.addChangeListener(() => {
				this.updateTheme()
			})
			this.properties.add(PropertyCategories.fill, this.fillColorProperty)
		}

		this.updateTheme()

		if (!isDigitalGate(symbol.tikzName)) {
			this.snappingPoints = this.componentVariant.pins.map(
				(pin) => new SnapPoint(this, pin.name, pin.point.add(this.componentVariant.mid))
			)
		}
		if (symbol.version >= 2 && ["op amp", "buffer", "ieeestd buffer port"].includes(symbol.tikzName)) {
			this.powerPins = new BooleanProperty(
				"Power pins",
				this.originalPowerPins,
				false,
				undefined,
				"options:power-pins"
			)
			this.powerPins.addChangeListener(() => {
				this.syncPowerPins()
				this.update()
			})
			this.properties.add(PropertyCategories.options, this.powerPins)
		}
		// The symbol is not assigned until after CircuitComponent's constructor, so annotation is installed here.
		installAnnotations(this)
	}

	/** Op amps saved before compact pins had both supplies drawn permanently. */
	private get originalPowerPins() {
		return this.referenceSymbol.version === 2 && this.referenceSymbol.tikzName === "op amp"
	}

	private syncPowerPins() {
		if (!this.powerPins) return
		const drawing = this.componentVisualization as SVG.G
		drawing.node.querySelector("[data-power-pins]")?.remove()
		for (const point of this.snappingPoints) point.show(false)
		this.snappingPoints = this.componentVariant.pins
			.filter((pin) => pin.name !== "up" && pin.name !== "down")
			.map((pin) => new SnapPoint(this, pin.name, pin.point.add(this.componentVariant.mid)))
		if (!this.powerPins.value) return
		const name = this.referenceSymbol.tikzName
		const digital = name === "ieeestd buffer port"
		const edge =
			(digital ? 0.625
			: name === "op amp" ? 1.32
			: 1.2) * gridStep
		const pin = (digital ? 1 : 2) * gridStep
		drawing
			.path(`M0 -${edge}V-${pin}M0 ${edge}V${pin}`)
			.attr("data-power-pins", true)
			.fill("none")
			.stroke({ color: "currentColor", linecap: "round" })
		this.snappingPoints.push(
			new SnapPoint(this, "up", new SVG.Point(0, -pin)),
			new SnapPoint(this, "down", new SVG.Point(0, pin))
		)
	}

	private addLatchPinProperties(symbol: ComponentSymbol) {
		if (familyForTikz(symbol.tikzName)?.label !== "Latch") return
		if (!this.properties.get(PropertyCategories.options)?.some((property) => property.id == "options:header")) {
			this.properties.add(
				PropertyCategories.options,
				new SectionHeaderProperty("Options", undefined, "options:header")
			)
		}
		const refresh = () => {
			this.syncLatchPins()
			this.update()
		}
		this.prePin = new BooleanProperty("PRE", false, false, "Show a preset pin on the top edge", "latch:pre")
		this.rstPin = new BooleanProperty("RST", false, false, "Show a reset pin on the bottom edge", "latch:rst")
		this.prePin.addChangeListener(refresh)
		this.rstPin.addChangeListener(refresh)
		this.properties.add(PropertyCategories.options, this.prePin)
		this.properties.add(PropertyCategories.options, this.rstPin)
	}

	/** Optional preset and reset pins on the top and bottom edges, with LaTeX names inside the body. */
	private syncLatchPins() {
		this.latchMarks?.remove()
		this.latchMarks = null
		const mid = this.componentVariant.mid
		const pins = this.componentVariant.pins.map((pin) => new SnapPoint(this, pin.name, pin.point.add(mid)))
		const edge = sequentialHalfHeight(this.referenceSymbol.version) * gridStep
		const show = (on: boolean, name: string, y: number) => {
			if (!on) return
			pins.push(new SnapPoint(this, name, new SVG.Point(0, y).add(mid)))
		}
		show(!!this.prePin?.value, "PRE", -edge)
		show(!!this.rstPin?.value, "RST", edge)
		this.snappingPoints = pins
		if (!this.prePin?.value && !this.rstPin?.value) return

		const marks = CanvasController.instance.canvas.group()
		const place = (tex: string, y: number) => {
			const inside = y - Math.sign(y) * gridStep * (this.referenceSymbol.version >= 2 ? 0.8 : 0.55)
			placeMathJax(
				marks.node,
				`\\mathrm{${tex}}`,
				0,
				inside,
				libraryGlyphPt(this.referenceSymbol.tikzName, 1, this.referenceSymbol.version)
			)
		}
		if (this.prePin?.value) place("PRE", -edge)
		if (this.rstPin?.value) place("RST", edge)
		this.latchMarks = marks
		this.visualization.add(marks)
	}

	private addGateInputProperty(symbol: ComponentSymbol) {
		if (!isMultiInputIeeeGate(symbol.tikzName)) return
		if (!this.properties.get(PropertyCategories.options)?.some((property) => property.id == "options:header")) {
			this.properties.add(
				PropertyCategories.options,
				new SectionHeaderProperty("Options", undefined, "options:header")
			)
		}
		this.inputCountProperty = new ChoiceProperty(
			"Inputs",
			ieeeGateInputChoices,
			ieeeGateInputChoices[0],
			undefined,
			"options:gate-inputs"
		)
		this.inputCountProperty.addChangeListener(() => {
			this.applyIeeeGateArtwork()
			this.update()
			this.annotations?.resizeGate()
			this.updateTheme()
		})
		this.properties.add(PropertyCategories.options, this.inputCountProperty)
	}

	private gateInputCount(): number {
		return clampIeeeGateInputs(Number(this.inputCountProperty?.value.key ?? ieeeGateInputChoices[0].key))
	}

	private applyIeeeGateArtwork() {
		const tikzName = this.referenceSymbol.tikzName
		const schmitt = this.optionsFromProperties().some((option) => option.name == "schmitt")
		const layout = ieeeGateLayout(
			tikzName,
			this.gateInputCount(),
			schmitt,
			this.toggledPins,
			this.referenceSymbol.version
		)
		if (!layout) return
		const opposite = {
			and: "NAND",
			nand: "AND",
			or: "NOR",
			nor: "OR",
			xor: "XNOR",
			xnor: "XOR",
			buffer: "NOT",
			not: "Buffer",
		}
		this.displayName =
			this.toggledPins.includes("out") ? opposite[layout.kind] : pickerDisplayName(this.referenceSymbol)
		this.toggledPins = this.toggledPins.filter((name) => layout.pins.some((pin) => pin.name === name))
		this.bubbleX = layout.bubbleX
		this.componentVisualization.node.innerHTML = layout.svg
		this.componentVisualization.node.setAttribute("data-gate-inputs", String(layout.inputs))
		this.componentVisualization.stroke({
			linecap: "round",
			linejoin: "round",
		})
		this.componentVariant = {
			...this.componentVariant,
			viewBox: new SVG.Box(layout.viewBox.x, layout.viewBox.y, layout.viewBox.w, layout.viewBox.h),
			pins: layout.pins.map((pin) => ({
				name: pin.name,
				x: new SVG.Number(pin.x),
				y: new SVG.Number(pin.y),
				isDefault: false,
				point: new SVG.Point(pin.x, pin.y),
			})),
		}
		this.referencePosition = this.componentVariant.mid
		this.size = new SVG.Point(layout.viewBox.w, layout.viewBox.h)
		this.defaultTextPosition = new SVG.Point(0, -layout.halfHeight)
		for (const point of this.snappingPoints ?? []) {
			point.show(false)
		}
		this.snappingPoints = this.componentVariant.pins.map(
			(pin) => new SnapPoint(this, pin.name, pin.point.add(this.componentVariant.mid))
		)
		this.installBubbleDeletes()
	}

	/** Hovering a bubble the user placed shows an X; clicking that X removes it. */
	private installBubbleDeletes() {
		for (const mark of this.componentVisualization.node.querySelectorAll(".bubble-delete")) {
			const remove = (event: Event) => {
				event.preventDefault()
				event.stopPropagation()
				const pin = (event.currentTarget as Element).parentElement?.getAttribute("data-user-bubble")
				if (!pin || !this.toggledPins.includes(pin)) return
				this.toggledPins = this.toggledPins.filter((name) => name !== pin)
				this.refreshBubbles()
				this.update()
				Undo.addState()
			}
			mark.addEventListener("mousedown", remove)
			mark.addEventListener("touchstart", remove, { passive: false })
			mark.addEventListener("click", (event) => {
				event.preventDefault()
				event.stopPropagation()
			})
		}
	}

	private acceptsBubbles(): boolean {
		return isMultiInputIeeeGate(this.referenceSymbol.tikzName)
	}

	/** Inputs, and outputs that are not already an inverted gate. Not buffer, NOT, or sequential pins. */
	private pinAcceptsBubble(name: string): boolean {
		const kind = ieeeGateKind(this.referenceSymbol.tikzName)
		if (!kind) return false
		if (name === "out") return kind === "and" || kind === "or" || kind === "xor"
		return name.startsWith("in")
	}

	private refreshBubbles() {
		if (isDigitalGate(this.referenceSymbol.tikzName)) {
			this.applyIeeeGateArtwork()
			return
		}
		this.sequentialBubbles?.remove()
		this.sequentialBubbles = null
		const pins = this.componentVariant.pins.filter((pin) => this.toggledPins.includes(pin.name))
		this.toggledPins = pins.map((pin) => pin.name)
		if (!pins.length) return
		this.sequentialBubbles = new SVG.G().attr("pointer-events", "none")
		this.visualization.add(this.sequentialBubbles)
		for (const { point } of pins) {
			this.sequentialBubbles
				.circle(2 * ieeeGateBubbleR)
				.center(point.x - Math.sign(point.x) * ieeeGateBubbleR, point.y)
				.fill("none")
				.stroke({ color: "currentColor" })
		}
	}

	/** A bubble dropped at a logic pin belongs to the gate, including after rotation or copying. */
	private bubbleTarget(pos: SVG.Point) {
		if (this.referenceSymbol.tikzName !== "inversion bubble") return null
		let closest: { gate: NodeSymbolComponent; index: number; pin: SnapPoint } | null = null
		let distance = gridStep / 2
		for (const gate of MainController.instance.circuitComponents) {
			if (!(gate instanceof NodeSymbolComponent) || !gate.acceptsBubbles()) continue
			gate.snappingPoints.forEach((pin, index) => {
				const name = gate.componentVariant.pins[index]?.name
				if (!name || !gate.pinAcceptsBubble(name)) return
				const d = Math.hypot(pin.x - pos.x, pin.y - pos.y)
				if (d < distance) {
					distance = d
					closest = { gate, index, pin }
				}
			})
		}
		return closest
	}

	private arrowReversed = false

	public currentArrowTarget(pos: SVG.Point) {
		if (this.referenceSymbol.tikzName !== "current arrow") return
		const wires = drawingRuns().map((run) => run.points)
		return wireArrowTarget(pos, wires, gridStep)
	}

	public placeRotate(angleDeg: number) {
		if (this.currentArrowTarget(this.position)) {
			this.arrowReversed = !this.arrowReversed
			this.rotate(180)
		} else super.placeRotate(angleDeg)
	}

	public placeMove(pos: SVG.Point) {
		const arrow = this.currentArrowTarget(pos)
		if (arrow) {
			this.rotationDeg = arrow.angle + (this.arrowReversed ? 180 : 0)
			this.simplifyRotationAngle()
			return this.moveTo(new SVG.Point(arrow.x, arrow.y))
		}
		const target = this.bubbleTarget(pos)
		if (!target) {
			this.previewCover?.hide()
			return super.placeMove(pos)
		}
		this.moveTo(target.pin)
		const { gate, index } = target
		const pin = gate.componentVariant.pins[index].point
		const center = new SVG.Point(gate.bubbleX(index), pin.y).transform(gate.getTransformMatrix())
		// Cover the original lead only while previewing. On drop the gate draws a shortened lead.
		this.previewCover ??= (this.visualization as SVG.G)
			.circle(2 * ieeeGateBubbleR)
			.fill("#fff")
			.stroke("none")
			.back()
		this.previewCover.center(center.x, center.y).show()
		this.componentVisualization.transform(new SVG.Matrix().translate(center.x, center.y))
	}

	public placeStep(pos: SVG.Point): boolean {
		if (this.referenceSymbol.tikzName === "current arrow") {
			this.placeMove(pos)
			return true
		}
		if (this.referenceSymbol.tikzName === "inversion bubble") {
			const target = this.bubbleTarget(pos)
			if (!target) return false
			return this.attachBubble(target)
		}
		return super.placeStep(pos)
	}

	private attachBubble(target: { gate: NodeSymbolComponent; index: number }): boolean {
		const { gate, index } = target
		const name = gate.componentVariant.pins[index].name
		gate.toggledPins =
			gate.toggledPins.includes(name) ?
				gate.toggledPins.filter((pin) => pin !== name)
			:	[...gate.toggledPins, name]
		gate.refreshBubbles()
		gate.update()
		MainController.instance.removeComponent(this)
		return true
	}

	private addFamilyProperties(symbol: ComponentSymbol) {
		const family = familyForTikz(symbol.tikzName)
		if (!family || !family.choice) return
		this.properties.add(
			PropertyCategories.options,
			new SectionHeaderProperty("Symbol", undefined, "options:family_header")
		)
		if (family.choice) {
			const selected = familyChoiceForTikz(family, symbol.tikzName) ?? family.choice.options[0]
			const choice = new ChoiceProperty<FamilyChoice>(
				family.choice.label,
				family.choice.options,
				selected,
				undefined,
				family.choice.id
			)
			choice.addChangeListener((ev) => {
				this.applyFamilySymbol(ev.value.tikzName)
			})
			this.properties.add(PropertyCategories.options, choice)
		}
	}

	private cloneInlineSymbol(tikzName: string): SVG.G {
		const drawing = CanvasController.instance.canvas.group().attr("data-symbol-id", tikzName)
		drawing.svg(this.componentVariant.symbol.node.innerHTML)
		this.polarityMarks = Array.from(drawing.node.querySelectorAll("[data-polarity], [data-junction-corner]")).map(
			(node) => SVG.adopt(node as HTMLElement) as SVG.Element
		)
		return drawing
	}

	private applyFamilySymbol(tikzName: string) {
		if (this.referenceSymbol.tikzName === tikzName) return
		const next = MainController.instance.drawingSymbol(tikzName, this.referenceSymbol.version)
		if (!next) return
		this.referenceSymbol = next
		this.displayName = familyForTikz(tikzName)?.label ?? next.displayName
		this.componentVariant = next.getVariant(this.optionsFromProperties()) ?? next.getVariant([])
		this.referencePosition = this.componentVariant.mid
		if (this.componentVisualization.node.tagName.toLowerCase() === "use") {
			this.componentVisualization.node.setAttribute("href", "#" + this.componentVariant.symbol.id())
		} else {
			const previous = this.componentVisualization
			const wasDraggable = this.visualization.node.classList.contains("draggable")
			if (wasDraggable) this.draggable(false)
			this.componentVisualization = this.cloneInlineSymbol(tikzName)
			this.componentVisualization.fill("none")
			this.componentVisualization.stroke(defaultStroke)
			this.componentVisualization.node.style.color = defaultStroke
			this.componentVisualization.node.style.pointerEvents = "bounding-box"
			this.visualization.add(this.componentVisualization)
			previous.remove()
			this.dragElement = this.componentVisualization
			if (wasDraggable) this.draggable(true)
			if (this.cornerSigns) {
				this.cornerSigns.setCenterKind(tikzName === "multiplying junction" ? "times" : "plus")
				this.syncJunctionCorners()
			}
		}
		this.size = new SVG.Point(this.componentVariant.viewBox.w, this.componentVariant.viewBox.h)
		this.defaultTextPosition = this.componentVariant.textPosition.point.add(this.componentVariant.mid)
		this.snappingPoints = this.componentVariant.pins.map(
			(pin) => new SnapPoint(this, pin.name, pin.point.add(this.componentVariant.mid))
		)
		if (this.sequentialBubbles) this.refreshBubbles()
		if (this.prePin) this.syncLatchPins()
		this.syncPowerPins()
		this.update()
		this.updateTheme()
	}

	protected labelBoundsCenter(): SVG.Point {
		return new SVG.Point(this.componentVariant.viewBox.cx, this.componentVariant.viewBox.cy)
	}

	public resizable(resize: boolean): void {}

	protected optionsFromProperties(): SymbolOption[] {
		const selectedOptions: SymbolOption[] = []
		this.optionProperties.forEach((option, property) => {
			if (property.value) {
				selectedOptions.push(option)
			}
		})
		this.optionEnumProperties.forEach((option, property) => {
			if (property.value.key != "-") {
				selectedOptions.push(
					option.options.find((o) => {
						return o.name == property.value.key
					})
				)
			}
		})
		return selectedOptions
	}

	protected setPropertiesFromOptions(options: SymbolOption[]) {
		this.optionProperties.forEach((value, property) => {
			if (options.find((op) => op.name == value.name)) {
				property.value = true
			} else {
				property.value = false
			}
		})
		this.optionEnumProperties.forEach((enumOption, property) => {
			let foundOption = false
			for (const option of enumOption.options) {
				if (options.find((op) => op.name == option.name)) {
					foundOption = true
					property.value = property.entries.find((entry) => entry.key == option.name)
					break
				}
			}
			if (!foundOption) {
				property.value = property.entries[0]
			}
		})
		this.updateOptions()
	}

	protected updateOptions() {
		this.componentVariant =
			this.referenceSymbol.getVariant(this.optionsFromProperties()) ?? this.referenceSymbol.getVariant([])
		this.referencePosition = this.componentVariant.mid
		if (isDigitalGate(this.referenceSymbol.tikzName)) {
			this.applyIeeeGateArtwork()
		} else if (this.componentVisualization.node.tagName.toLowerCase() === "use") {
			this.componentVisualization.node.setAttribute("href", "#" + this.componentVariant.symbol.id())
			this.size = new SVG.Point(this.componentVariant.viewBox.w, this.componentVariant.viewBox.h)
			this.defaultTextPosition = this.componentVariant.textPosition.point.add(this.componentVariant.mid)
			this.snappingPoints = this.componentVariant.pins.map(
				(pin) => new SnapPoint(this, pin.name, pin.point.add(this.componentVariant.mid))
			)
		} else {
			this.size = new SVG.Point(this.componentVariant.viewBox.w, this.componentVariant.viewBox.h)
			this.defaultTextPosition = this.componentVariant.textPosition.point.add(this.componentVariant.mid)
			this.snappingPoints = this.componentVariant.pins.map(
				(pin) => new SnapPoint(this, pin.name, pin.point.add(this.componentVariant.mid))
			)
		}
		if (this.prePin) this.syncLatchPins()
		this.syncPowerPins()
		this.update()
	}

	public getSnappingInfo(): SnappingInfo {
		// Pins are the connection nodes. A second center snap on the same origin
		// (circ has no pins; ocirc/grounds already pin "center") stacked a duplicate
		// mark, and on op amps/junctions it sat in the body while dragging.
		return {
			trackedSnappingPoints: this.snappingPoints,
			additionalSnappingPoints:
				this.snappingPoints.length > 0 ? [] : [new SnapPoint(this, "center", this.componentVariant.mid)],
		}
	}

	public beginTextEdit(ev?: MouseEvent): boolean {
		// A junction dot may be above the wire handle in the drawing order.
		if (this.referenceSymbol.tikzName === "circ" && !this.parentGroup) {
			for (const component of MainController.instance.circuitComponents.slice().reverse()) {
				if (!(component instanceof WireComponent) || !component.isPlaced) continue
				const index = component.nodeAt(this.position)
				if (index >= 0) return component.editNode(index)
			}
		}
		return super.beginTextEdit(ev)
	}

	public updateTheme() {
		super.updateTheme()
		if (this.fillColorProperty?.value) {
			const color = this.fillColorProperty.value.toRgb()
			this.componentVisualization.fill(color)
			this.componentVisualization.stroke("none")
			applyCurrentColor(this.componentVisualization, color)
		} else {
			const ink = resolvedInk(this.colorProperty?.value)
			this.componentVisualization.fill("none")
			this.componentVisualization.stroke(ink)
			applyCurrentColor(this.componentVisualization, ink)
			applyCurrentColor(this.sequentialBubbles, ink)
		}
	}

	private syncJunctionCorners() {
		if (!this.cornerSigns) {
			return
		}
		const signs = this.cornerSigns.value
		for (const group of this.componentVisualization.node.querySelectorAll("[data-junction-corner]")) {
			const corner = group.getAttribute("data-junction-corner") as keyof JunctionCornerSigns
			const sign = signs[corner] ?? ""
			const token =
				sign === "+" ? "plus"
				: sign === "-" ? "minus"
				: ""
			if (token) group.removeAttribute("display")
			else group.setAttribute("display", "none")
			for (const path of group.querySelectorAll("[data-corner-sign]")) {
				if (path.getAttribute("data-corner-sign") === token) path.removeAttribute("display")
				else path.setAttribute("display", "none")
			}
		}
	}

	public toSVG(defs: Map<string, SVG.Element>): SVG.Element {
		const copiedSVG = super.toSVG(defs)
		for (const mark of copiedSVG.node.querySelectorAll(".bubble-delete")) mark.remove()
		if (this.referenceSymbol.tikzName === "circ") {
			const circ = defs.get(this.componentVariant.symbol.id())
			if (circ) {
				circ.node.setAttribute("stroke", "none")
				circ.node.querySelectorAll("*").forEach((node) => {
					if (node instanceof Element) {
						node.setAttribute("stroke", "none")
					}
				})
			}
			for (const use of copiedSVG.find("use")) {
				use.stroke("none")
			}
		}
		return copiedSVG
	}

	public pinLeads: PinLead[] = []

	public update() {
		let m = this.getTransformMatrix()
		const width = libraryStrokePx(this.scaleState.x, this.componentVariant.artworkScale)
		this.componentVisualization.stroke({ width }).transform(m)
		this.latchMarks?.transform(m)
		this.sequentialBubbles?.stroke({ width }).transform(m)
		if (this.polarityMarks.length) keepPolarityUpright(this.polarityMarks, m, this.scaleState.x, this.scaleState.y)
		this._bbox = this.componentVariant.viewBox.transform(m)

		this.updatePositionedLabel()

		this.recalculateSelectionVisuals()
		this.recalculateSnappingPoints()
		const art =
			this.componentVisualization instanceof SVG.Use ? this.componentVariant.symbol : this.componentVisualization
		// A sequential input bubble sits directly on the terminal, covering the lead.
		const pins =
			this.sequentialBubbles ?
				this.snappingPoints.filter(
					(_, index) => !this.toggledPins.includes(this.componentVariant.pins[index]?.name)
				)
			:	this.snappingPoints
		this.pinLeads = symbolLeads(this, art.node, pins)
		this.annotations?.follow()
		this.updateTheme()
	}

	/** A symbol without pins, such as a terminal dot, connects at its center during a Ctrl-drag. */
	public connectedNodeAnchors(): XY[] {
		const anchors = super.connectedNodeAnchors()
		if (anchors.length === 0) {
			anchors.push({ x: this.position.x, y: this.position.y })
		}
		return anchors
	}

	protected recalculateSelectionVisuals(): void {
		if (this.selectionElement) {
			// use the saved position instead of the bounding box (bbox position fails in safari)
			let bbox = this.componentVariant.viewBox
			let maxStroke = this.componentVariant.maxStroke

			this.selectionElement.size(bbox.w + maxStroke, bbox.h + maxStroke).transform(
				this.getTransformMatrix().multiply(
					new SVG.Matrix({
						translate: [bbox.x - maxStroke / 2, bbox.y - maxStroke / 2],
					})
				)
			)
		}
	}

	public toJson(): NodeSymbolSaveObject {
		let data = super.toJson() as NodeSymbolSaveObject
		data.type = NodeSymbolComponent.jsonID
		data.id = this.referenceSymbol.tikzName
		if (this.referenceSymbol.version > 1) data.symbolVersion = this.referenceSymbol.version
		if (this.powerPins && this.powerPins.value !== this.originalPowerPins) data.powerPins = this.powerPins.value
		if (this.autoJunction) data.autoJunction = true

		if (this.componentVariant.options.length > 0) {
			data.options = this.componentVariant.options.map((option) => option.displayName ?? option.name)
		}
		if (this.fillColorProperty?.value) {
			data.color = this.fillColorProperty.value.toRgb()
		} else if (this.colorProperty?.value) {
			data.color = this.colorProperty.value.toRgb()
		}
		if (this.cornerSigns && Object.values(this.cornerSigns.value).some(Boolean)) {
			data.corners = { ...this.cornerSigns.value }
		}
		if (this.inputCountProperty && this.gateInputCount() != 2) {
			data.inputs = this.gateInputCount()
		}

		if (this.toggledPins.length) data.toggledPins = [...this.toggledPins]
		if (this.prePin?.value) data.pre = true
		if (this.rstPin?.value) data.rst = true
		return data
	}

	protected applyJson(saveObject: NodeSymbolSaveObject): void {
		super.applyJson(saveObject)
		let options = saveObject.options ?? []
		this.setPropertiesFromOptions(this.referenceSymbol.getOptionsFromOptionNames(options))
		this.scaleProperty.value = new SVG.Number(Math.abs(this.scaleState.x))
		if (saveObject.color && this.fillColorProperty) {
			this.fillColorProperty.value = new SVG.Color(saveObject.color)
		} else if (saveObject.color && this.colorProperty) {
			this.colorProperty.value = new SVG.Color(saveObject.color)
		}
		if (this.cornerSigns) {
			this.cornerSigns.value = { ...emptyJunctionCorners(), ...saveObject.corners }
			this.syncJunctionCorners()
		}
		if (this.inputCountProperty && saveObject.inputs) {
			const count = String(clampIeeeGateInputs(saveObject.inputs))
			const entry = this.inputCountProperty.entries.find((choice) => choice.key == count)
			if (entry) this.inputCountProperty.value = entry
			this.applyIeeeGateArtwork()
		}
		if (Array.isArray(saveObject.toggledPins) && this.acceptsBubbles()) {
			this.toggledPins = [...new Set(saveObject.toggledPins)]
			this.refreshBubbles()
		}
		this.autoJunction = this.referenceSymbol.tikzName === "circ" && !!saveObject.autoJunction
		if (this.powerPins) this.powerPins.value = saveObject.powerPins ?? this.originalPowerPins
		if (this.prePin && saveObject.pre) this.prePin.value = true
		if (this.rstPin && saveObject.rst) this.rstPin.value = true
		if (this.prePin) this.syncLatchPins()
		this.syncPowerPins()
		this.update()
		this.updateTheme()
	}

	public static fromJson(saveObject: NodeSymbolSaveObject): NodeSymbolComponent {
		let symbol: ComponentSymbol

		if (SaveController.instance.currentlyLoadedSaveVersion != "") {
			symbol = MainController.instance.drawingSymbol(saveObject.id, saveObject.symbolVersion)
		} else {
			let idParts = saveObject.id.split("_")
			symbol = MainController.instance.drawingSymbol(idParts[1].replaceAll("-", " "))
			saveObject.options = idParts.slice(2)
		}
		if (symbol) {
			let nodeComponent: NodeSymbolComponent = new NodeSymbolComponent(symbol)
			return nodeComponent
		} else {
			console.error("no node symbol found for saveObject: " + JSON.stringify(saveObject))
			return null
		}
	}

	public copyForPlacement(): NodeSymbolComponent {
		let newComponent = new NodeSymbolComponent(this.referenceSymbol)
		newComponent.rotationDeg = this.referenceSymbol.tikzName === "current arrow" ? 0 : this.rotationDeg
		if (this.powerPins) newComponent.powerPins.value = this.powerPins.value
		newComponent.scaleState = new SVG.Point(this.scaleState)
		if (this.fillColorProperty?.value && newComponent.fillColorProperty) {
			newComponent.fillColorProperty.value = this.fillColorProperty.value
			newComponent.updateTheme()
		} else if (this.colorProperty?.value && newComponent.colorProperty) {
			newComponent.colorProperty.value = this.colorProperty.value
			newComponent.updateTheme()
		}
		if (this.inputCountProperty && newComponent.inputCountProperty) {
			newComponent.inputCountProperty.value = this.inputCountProperty.value
			newComponent.applyIeeeGateArtwork()
		}
		newComponent.toggledPins = [...this.toggledPins]
		if (newComponent.prePin && this.prePin) newComponent.prePin.value = this.prePin.value
		if (newComponent.rstPin && this.rstPin) newComponent.rstPin.value = this.rstPin.value
		if (newComponent.prePin) newComponent.syncLatchPins()
		newComponent.setPropertiesFromOptions(this.optionsFromProperties())
		if (newComponent.toggledPins.length) newComponent.refreshBubbles()
		return newComponent
	}
}
