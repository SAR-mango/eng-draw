import * as SVG from "@svgdotjs/svg.js"
import { CanvasController } from "../controllers/canvasController"
import { MainController, Modes } from "../controllers/mainController"
import { Undo } from "../controllers/undoController"
import { PropertyCategories } from "../controllers/propertiesController"
import { BooleanProperty } from "../properties/booleanProperty"
import { SectionHeaderProperty } from "../properties/sectionHeaderProperty"
import { TextAreaProperty } from "../properties/textAreaProperty"
import {
	annotationFrameWidth,
	annotationInkShift,
	annotationSide,
	annotationLayout,
	type AnnotationBody,
} from "../utils/annotationLayout"
import {
	usesAmplifierLayout,
	symbolTextMode,
	annotationPrefix,
	formatSiunitx,
	readingOrder,
	referenceText,
} from "../utils/designators"
import { lineRectIntersection } from "../utils/selectionHelper"
import { gridStep } from "../utils/rfGeometry"
import { defaultStroke } from "../utils/utils"
import { setAnnotationInstaller, type AnnotationRole } from "./annotationHooks"
import { CircuitComponent } from "./circuitComponent"
import { PathSymbolComponent } from "./pathSymbolComponent"
import { WireComponent } from "./wireComponent"
import { GroupComponent } from "./groupComponent"
import { RectangleComponent, type RectangleSaveObject } from "./rectangleComponent"
import { TextAlign, TextJustify } from "./shapeComponent"

type SymbolHost = CircuitComponent & {
	referenceSymbol?: { tikzName: string }
}

type SavedAnnotation = {
	text?: string
	dx?: number
	dy?: number
	auto?: boolean
	rotation?: number
	align?: number
	justify?: number
	chosen?: boolean
	style?: Pick<RectangleSaveObject, "fill" | "stroke" | "scale"> & { text?: Partial<RectangleSaveObject["text"]> }
}

type AnnotationSave = {
	enabled?: boolean
	manual?: boolean
	hidden?: boolean
	label?: SavedAnnotation
	value?: SavedAnnotation
}

export function annotationStep() {
	const canvas = CanvasController.instance
	return ((96 / 2.54) * canvas.majorGridSizecm) / (2 * canvas.majorGridSubdivisions)
}

export function snapAnnotation(point: SVG.Point) {
	const step = annotationStep()
	return new SVG.Point(Math.round(point.x / step) * step, Math.round(point.y / step) * step)
}

export class AnnotationText extends RectangleComponent {
	public automatic = true
	/** Painted width of the glyphs, without the padding of the box. */
	public inkWidth = 0
	/** Box height fitted to this string. The width is shared with the other field. */
	public frameHeight = 16
	/** The user picked Align or Justify, so placement must not replace it. */
	public alignmentChosen = false
	private measuring = false
	private leader: SVG.Line | null = null
	private dropping = false

	public constructor(host: CircuitComponent, role: AnnotationRole) {
		super(true)
		this.annotationRole = role
		this.visualization.attr("data-annotation", role)
		this.annotationHost = host
		this.displayName =
			symbolTextMode(symbolName(host)) === "pair" ?
				role === "label" ?
					"Label 1"
				:	"Label 2"
			: role === "label" ? "Label"
			: "Value"
		this.finishedPlacing = true
		this.textInnerSep.value = new SVG.Number(0, "pt")
		this.size = new SVG.Point(24, 16)
		this.referencePosition = this.size.div(2)
		// A fresh SVG rect paints black until a fill is written. No fill, and no stroke, until the user sets one.
		// Opacity stays at 1 so choosing a color actually shows; a 0% opacity never reached updateTheme and left the black rect.
		this.strokeInfo.width = new SVG.Number(0)
		this.strokeWidthProperty.value = this.strokeInfo.width
		this.fillInfo.color = "default"
		this.fillInfo.opacity = 1
		this.leader = CanvasController.instance.canvas
			.line()
			.stroke({
				color: defaultStroke,
				width: (0.4 * 96) / 72,
				dasharray: "4 3",
				linecap: "round",
			})
			.fill("none")
			.hide()
		this.leader.node.style.pointerEvents = "none"
		this.draggable(MainController.instance.mode === Modes.DRAG_PAN)
		this.watchTextAlignment(() => {
			this.alignmentChosen = true
		})
		this.update()
		this.updateTheme()
		this.componentVisualization.show()
	}

	// Labels have one center on the fine grid. Their corners are not electrical terminals.
	public recalculateSnappingPoints() {
		this.snappingPoints = []
	}
	public resizable() {}
	public connectionOutlines() {
		return []
	}
	public connectionTouchPoints() {
		return []
	}
	public connectedNodeAnchors() {
		return []
	}
	public prepareConnectedNodeDrag() {
		return null
	}

	public moveTo(point: SVG.Point) {
		if (!point.eq(this.position, 1e-6)) {
			this.automatic = false
			const host = this.annotationHost
			const body = layoutBody(host)
			const side = annotationSide(point.x - body.cx, (body.x2 - body.x) / 2, !isVertical(host), annotationStep())
			this.alignmentChosen = false
			this.pinToSymbolSide(usesAmplifierLayout(symbolName(host)) && host.annotations?.hasValue ? 1 : side)
		}
		super.moveTo(point)
	}

	public followTo(point: SVG.Point) {
		if (!this.position.eq(point, 1e-6)) super.moveTo(point)
	}

	public update(): void {
		super.update()
		if (!this.measuring) this.alignInk()
	}

	public fitText() {
		// Measure without wrapping first so a long value remains on a single baseline.
		this.measuring = true
		const previous = this.size.clone()
		this.size = new SVG.Point(4096, 20)
		this.referencePosition = this.size.div(2)
		this.update()
		const ink = glyphBox(this)
		const bounds = this.textSVG?.bbox()
		const inkW = ink ? ink.x2 - ink.x : 0
		const inkH = ink ? ink.y2 - ink.y : 0
		this.inkWidth = inkW > 0.5 ? inkW : Math.min(bounds?.w ?? 14, 400)
		const measuredH = inkH > 0.5 ? inkH : (bounds?.h ?? 10)
		// Small glyph differences (especially subscripts) must not change the row pitch.
		this.frameHeight =
			this.textContent.includes("\n") || measuredH > 19 ? annotationFrameWidth(measuredH, annotationStep())
			: symbolName(this.annotationHost) === "current arrow" ? Math.max(1.4 * gridStep, measuredH + 1)
			: 2 * gridStep
		this.measuring = false
		this.size = previous
		this.referencePosition = this.size.div(2)
	}

	public edgeShift(before: number, after: number) {
		const { align } = this.textPlacement()
		const side =
			align === TextAlign.RIGHT ? -1
			: align === TextAlign.LEFT ? 1
			: 0
		return (side * (after - before)) / 2
	}

	public width() {
		return this.size.x
	}

	/** Give this field the shared width. `shiftX` keeps a vertical column's near edge in place. */
	public applySharedWidth(width: number, shiftX = 0) {
		this.size = new SVG.Point(width, this.frameHeight)
		this.referencePosition = this.size.div(2)
		if (shiftX) this.position = new SVG.Point(this.position.x + shiftX, this.position.y)
		this.update()
	}

	/** Line the glyphs up with the Align and Justify controls. */
	public alignInk() {
		if (!this.textSVG || !this.bbox) return
		const ink = glyphBox(this)
		if (!ink) return
		const place = this.textPlacement()
		const align =
			place.align === TextAlign.RIGHT ? "right"
			: place.align === TextAlign.LEFT || place.align === TextAlign.JUSTIFY ? "left"
			: "center"
		const justify =
			place.justify === TextJustify.START ? "top"
			: place.justify === TextJustify.END ? "bottom"
			: "center"
		const { dx, dy } = annotationInkShift(align, justify, this.bbox, ink)
		if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return
		const matrix = this.textSVG.matrixify()
		matrix.translateO(dx, dy)
		this.textSVG.transform(matrix)
	}

	/** Align or Justify from the selection buttons. `mode` is -1, 0, or 1. */
	public alignGlyphsTo(horizontal: boolean, mode: number) {
		this.alignmentChosen = true
		if (horizontal) {
			this.setHorizontalTextAlign(
				mode < 0 ? TextAlign.LEFT
				: mode > 0 ? TextAlign.RIGHT
				: TextAlign.CENTER
			)
		} else {
			this.setVerticalTextAlign(
				mode < 0 ? TextJustify.START
				: mode > 0 ? TextJustify.END
				: TextJustify.CENTER
			)
		}
		this.update()
	}

	/** A vertical part starts with the text against the body. A chosen alignment is left alone. */
	public pinToSymbolSide(side: 1 | -1 | 0) {
		if (this.alignmentChosen) return
		this.setHorizontalTextAlign(
			side > 0 ? TextAlign.LEFT
			: side < 0 ? TextAlign.RIGHT
			: TextAlign.CENTER
		)
	}

	/** Retain the same text and frame controls as a rectangle through save, clipboard and history. */
	public savedStyle(): SavedAnnotation["style"] {
		const { text, stroke, fill, scale } = super.toJson()
		if (!text) return
		const { fontFamily, fontSize, innerSep, color } = text
		if (
			!fill &&
			!scale &&
			!fontFamily &&
			!fontSize &&
			innerSep?.value === 0 &&
			(!color || color === "#000000") &&
			stroke?.width?.value === 0 &&
			!stroke.style &&
			stroke.opacity == null &&
			(!stroke.color || stroke.color === "rgb(0,0,0)")
		)
			return
		return { stroke, fill, scale, text: { fontFamily, fontSize, innerSep, color } }
	}

	public restoreStyle(saved: SavedAnnotation) {
		if (saved.style) {
			const shape = this.toJson()
			super.applyJson({ ...shape, ...saved.style, text: { ...shape.text, ...saved.style.text } })
			this.fitText()
		}
		this.automatic = saved.auto === true
		this.alignmentChosen = !!saved.chosen
		this.setHorizontalTextAlign(saved.align ?? TextAlign.CENTER)
		this.setVerticalTextAlign(saved.justify ?? TextJustify.CENTER)
		if (saved.rotation) this.rotate(saved.rotation)
		this.update()
	}

	public showLeader() {
		const from = this.position
		const to = this.annotationHost.bodyCenter
		this.leader?.plot(from.x, from.y, to.x, to.y).show()
	}

	public hideLeader() {
		this.leader?.hide()
	}

	public remove(): void {
		this.leader?.remove()
		if (!this.dropping) {
			this.dropping = true
			this.annotationHost.annotations?.detach(this.annotationRole)
		}
		super.remove()
	}
}

function symbolName(host: SymbolHost) {
	return host.templateName ?? host.referenceSymbol?.tikzName ?? ""
}

function bodyBox(host: CircuitComponent) {
	const node = host.componentVisualization?.node as SVGGraphicsElement
	if (!node?.getScreenCTM()) return host.bbox
	const canvas = CanvasController.instance.canvas.node
	const matrix = canvas.getScreenCTM().inverse().multiply(node.getScreenCTM())
	const { x, y, width, height } = node.getBBox()
	return new SVG.Box(x, y, width, height).transform(new SVG.Matrix(matrix))
}

type Obstacle = SVG.Box | [[number, number], [number, number]]

// Measure the visible text, excluding the extra padding used for picking it.
function textArea(box: AnnotationText) {
	const b = box.bbox
	return new SVG.Box(b.x + 2, b.y + 1, b.w - 4, b.h - 2)
}

function hits(area: SVG.Box, occupied: Obstacle[]) {
	return occupied.some((other) =>
		Array.isArray(other) ?
			lineRectIntersection(other, area)
		:	area.x < other.x2 && area.x2 > other.x && area.y < other.y2 && area.y2 > other.y
	)
}

/** Lead direction: the longest span between terminals, so a rotated part changes which way its text sits. */
function isVertical(host: CircuitComponent) {
	const points = host.connectionTouchPoints()
	let best = 0
	let vertical = false
	for (let i = 0; i < points.length; i++) {
		for (let j = i + 1; j < points.length; j++) {
			const dx = points[j].x - points[i].x
			const dy = points[j].y - points[i].y
			const span = dx * dx + dy * dy
			if (span > best) {
				best = span
				vertical = Math.abs(dy) > Math.abs(dx)
			}
		}
	}
	if (best > 1) return vertical
	const body = bodyBox(host)
	return !!body && body.h > body.w
}

function layoutBody(host: CircuitComponent): AnnotationBody {
	const body = bodyBox(host) ?? host.bbox
	// The inductor arches and switch lever sit to one side of the terminal axis.
	const center = host instanceof PathSymbolComponent ? host.bodyCenter : undefined
	return { x: body.x, y: body.y, x2: body.x2, y2: body.y2, cx: center?.x ?? body.cx, cy: center?.y ?? body.cy }
}

function textSize(box: AnnotationText | null) {
	if (!box) return undefined
	return { w: box.width(), h: box.frameHeight }
}

/** Place a label and value together so they share a center or an edge, stepping out if something is in the way. */
function placeAnnotations(
	host: CircuitComponent,
	label: AnnotationText | null,
	value: AnnotationText | null,
	occupied: Obstacle[]
) {
	const body = layoutBody(host)
	const step = annotationStep()
	const labelSize = textSize(label)
	const valueSize = textSize(value)
	const vertical = annotationPrefix(symbolName(host)) !== "U" && isVertical(host)
	const kinds = vertical ? (["right", "left", "across"] as const) : (["across", "right", "left"] as const)
	const areaFor = (at: { x: number; y: number }, size: { w: number; h: number }) =>
		new SVG.Box(at.x - size.w / 2 - 0.5, at.y - size.h / 2 - 0.5, size.w + 1, size.h + 1)
	const clear = (at: { label?: { x: number; y: number }; value?: { x: number; y: number } }) => {
		if (at.label && labelSize && hits(areaFor(at.label, labelSize), occupied)) return false
		if (at.value && valueSize && hits(areaFor(at.value, valueSize), occupied)) return false
		return true
	}
	for (const kind of kinds) {
		for (let shift = 0; shift < 6; shift++) {
			const column = kind !== "across"
			const side: 1 | -1 = kind === "left" ? -1 : 1
			const at = annotationLayout({
				body,
				vertical: column,
				side,
				label: labelSize,
				value: valueSize,
				step,
				shift,
			})
			if (clear(at)) return { ...at, side: column ? side : (0 as const) }
		}
	}
	return {
		...annotationLayout({ body, vertical, side: 1, label: labelSize, value: valueSize, step }),
		side: vertical ? (1 as const) : (0 as const),
	}
}

/** Bounds of the drawn glyphs, which sit inside the text box and are not always centered in it. */
function glyphBox(box: AnnotationText) {
	const canvas = CanvasController.instance.canvas.node
	const inverse = canvas.getScreenCTM()?.inverse()
	if (!inverse) return null
	let x = Infinity
	let y = Infinity
	let x2 = -Infinity
	let y2 = -Infinity
	let found = false
	for (const glyph of box.visualization.node.querySelectorAll("path, use, tspan")) {
		const rect = (glyph as SVGGraphicsElement).getBoundingClientRect()
		if (rect.width < 0.2 && rect.height < 0.2) continue
		found = true
		const start = new DOMPoint(rect.left, rect.top).matrixTransform(inverse)
		const end = new DOMPoint(rect.right, rect.bottom).matrixTransform(inverse)
		x = Math.min(x, start.x, end.x)
		y = Math.min(y, start.y, end.y)
		x2 = Math.max(x2, start.x, end.x)
		y2 = Math.max(y2, start.y, end.y)
	}
	if (!found) return null
	return { x, y, x2, y2, cx: (x + x2) / 2, cy: (y + y2) / 2 }
}

function obstacles(components: CircuitComponent[], ignoreHost: CircuitComponent): Obstacle[] {
	return components.flatMap((component): Obstacle[] => {
		if (component === ignoreHost || component.annotationHost === ignoreHost) return []
		if (component instanceof GroupComponent && !component.templateName)
			return obstacles(component.groupedComponents, ignoreHost)
		if (!component.bbox) return []
		if (component instanceof AnnotationText) return [textArea(component)]
		if (component instanceof PathSymbolComponent) {
			const leads = component.junctionLeads().map(
				([a, b]): Obstacle => [
					[a.x, a.y],
					[b.x, b.y],
				]
			)
			return [bodyBox(component), ...leads]
		}
		if (component instanceof WireComponent) {
			const points = component.pointsFromCornerPoints()
			return points.slice(1).map((p, i) => [
				[points[i].x, points[i].y],
				[p.x, p.y],
			])
		}
		return [component.bbox]
	})
}

const roles = ["label", "value"] as const

/** The host owns both fields. Numbering, text measurement and initial placement are separate operations. */
class AnnotationPair {
	private previous: SVG.Point
	private vertical: boolean
	private boxes: Partial<Record<AnnotationRole, AnnotationText>> = {}
	private parked?: SavedAnnotation
	private manual = false
	private resetPending = false
	private cleared: Partial<Record<AnnotationRole, SavedAnnotation & { width: number }>> = {}
	private readonly header: SectionHeaderProperty
	private readonly fields: Record<AnnotationRole, TextAreaProperty>
	private readonly enabled = new BooleanProperty(
		"Auto number",
		false,
		false,
		"Include this component in circuit annotation",
		"annotation:enabled"
	)
	public override: boolean | undefined

	constructor(private host: CircuitComponent) {
		this.previous = host.bodyCenter.clone()
		const name = symbolName(host)
		const mode = symbolTextMode(name)
		const eligible = mode === "numbered"
		const pair = mode === "pair"
		const heading =
			eligible ? "Annotation"
			: pair ? "Labels"
			: "Label"
		this.header = new SectionHeaderProperty(heading, undefined, "annotation:header:" + mode)
		this.fields = {
			label: new TextAreaProperty(
				"",
				undefined,
				eligible ? "annotation:label"
				: pair ? "annotation:label1"
				: "annotation:single",
				pair ? "label 1" : "label"
			),
			value: new TextAreaProperty(
				"",
				undefined,
				pair ? "annotation:label2" : "annotation:value",
				pair ? "label 2" : "value"
			),
		}
		if (mode === "none") return
		host.properties.add(PropertyCategories.info, this.header)
		if (eligible) {
			this.enabled.value = !!MainController.instance.annotationMode
			this.enabled.addChangeListener(({ value }) => {
				this.override = value ?? undefined
				if (!value) this.suspend()
				refreshAnnotations()
			})
			host.properties.add(PropertyCategories.info, this.enabled)
		}
		host.properties.add(PropertyCategories.info, this.fields.label)
		if (eligible || pair) host.properties.add(PropertyCategories.info, this.fields.value)
		for (const role of roles) {
			const property = this.fields[role]
			property.addChangeListener(({ value }) => {
				this.edit(role, value ?? "")
			})
			property.onCommit = () => {
				if (this.cleared[role] && (role === "value" || name === "current arrow")) this.collapseColumn()
				if (this.cleared[role] && role === "label" && this.enabled.value) {
					this.override = false
					this.enabled.value = false
				}
				delete this.cleared[role]
			}
		}
	}

	get hasValue() {
		return !!this.boxes.value
	}
	get hasLayout() {
		return !!(this.boxes.label || this.parked || this.boxes.value)
	}
	get manualReference() {
		return this.manual ? (this.boxes.label?.textContent ?? this.parked?.text) : undefined
	}

	private edit(role: AnnotationRole, raw: string) {
		if (role === "label") {
			this.manual = !!raw
			this.parked = undefined
		}
		const text =
			role === "value" && symbolTextMode(symbolName(this.host)) !== "pair" ? (formatSiunitx(raw) ?? raw) : raw
		const box = this.boxes[role]
		if (!text && box) this.cleared[role] = { ...this.layoutOf(box, false), width: box.width() }
		const previous = this.cleared[role]
		this.set(role, text, previous)
		const replacement = this.boxes[role]
		if (previous && replacement) {
			const shift = replacement.edgeShift(previous.width, replacement.width())
			if (shift) replacement.followTo(replacement.position.add(new SVG.Point(shift, 0)))
		}
		if (text) delete this.cleared[role]
	}

	private layoutOf(box: AnnotationText, round = true): SavedAnnotation {
		const offset = (n: number) => (round ? +n.toFixed(3) : n)
		const place = box.textPlacement()
		return {
			text: box.textContent,
			dx: offset(box.position.x - this.host.bodyCenter.x),
			dy: offset(box.position.y - this.host.bodyCenter.y),
			auto: box.automatic || undefined,
			rotation: box.rotationDeg || undefined,
			align: place.align === TextAlign.CENTER ? undefined : place.align,
			justify: place.justify === TextJustify.CENTER ? undefined : place.justify,
			chosen: box.alignmentChosen || undefined,
			style: box.savedStyle(),
		}
	}

	/** Grow a side-aligned frame away from its attachment edge. Never re-run collision placement on text edits. */
	private fit(preserveEdges: boolean, created?: AnnotationText) {
		const boxes = Object.values(this.boxes)
		if (!boxes.length) return
		const width = annotationFrameWidth(Math.max(...boxes.map((box) => box.inkWidth)), annotationStep())
		for (const box of boxes) {
			const shift = preserveEdges && box !== created ? box.edgeShift(box.width(), width) : 0
			box.applySharedWidth(width, shift)
		}
	}

	private set(role: AnnotationRole, text: string, saved?: SavedAnnotation, restoring = false) {
		let box = this.boxes[role]
		if (!text) {
			if (box) {
				delete this.boxes[role]
				MainController.instance.removeComponent(box)
				this.fit(true)
			}
			return
		}
		const created = !box
		if (!box) {
			box = new AnnotationText(this.host, role)
			this.boxes[role] = box
			this.previous = this.host.bodyCenter.clone()
			this.vertical = isVertical(this.host)
			box.onTextCommit((raw) => {
				this.fields[role].value = raw
				this.edit(role, raw)
				this.fields[role].onCommit?.(raw)
			})
			for (const p of box.properties.get(PropertyCategories.text) ?? []) {
				// A selection change can replace the form before a text area's focusout.
				// Keep the component's copy current while editing the detached text box.
				if (p.id === "text:area")
					p.addChangeListener(({ value }) => {
						this.fields[role].value = value
						if (role === "label") this.manual = !!value
					})
				if (p.id === "text:color") p.addChangeListener(() => box.alignInk())
				if (["text:fontfamily", "text:fontsize", "text:innersep"].includes(p.id))
					p.addChangeListener(() => {
						box.fitText()
						this.fit(true)
					})
			}
		}
		box.setTextContent(text)
		if (saved) box.restoreStyle(saved)
		box.fitText()
		this.fit(!restoring, created ? box : undefined)
		if (saved?.dx != null && saved.dy != null) {
			box.followTo(this.host.bodyCenter.add(new SVG.Point(saved.dx, saved.dy)))
		} else if (created && !restoring) {
			this.place(role)
		}
	}

	/** The reference drawing anchors gate text to the symbol origin, independent of unequal leads. */
	private placeSymbolFields(body: AnnotationBody) {
		const name = symbolName(this.host)
		const { label, value } = this.boxes
		const { x, y } = this.host.position
		const put = (box: AnnotationText | undefined, cx: number, cy: number, side: 0 | 1 = 0) => {
			if (!box || !box.automatic) return
			box.pinToSymbolSide(side)
			box.followTo(snapAnnotation(new SVG.Point(cx, cy)))
			box.update()
		}
		if (usesAmplifierLayout(name) || name.startsWith("flipflop ") || name.startsWith("latch")) {
			const paired = !!value && usesAmplifierLayout(name)
			const analog = name === "buffer" || name === "op amp"
			// Exclude the hit rectangle's stroke padding and keep half-grid spacing at all zooms.
			const extent = (distance: number) => (Math.floor((2 * distance) / gridStep + 1e-4) * gridStep) / 2
			const gap = analog && !paired ? gridStep / 2 : gridStep
			const left = analog ? body.x : x - extent(x - body.x)
			for (const box of [label, value]) {
				if (!box) continue
				if (paired && !box.automatic) box.pinToSymbolSide(1)
				const dy = gap + Math.max(0, box.frameHeight / 2 - gridStep)
				put(
					box,
					paired ? left + box.width() / 2 : x,
					box === label ? y - extent(y - body.y) - dy : y + extent(body.y2 - y) + dy,
					paired ? 1 : 0
				)
			}
			return true
		}
		if (["sground", "tlground", "vcc", "supply-up-flat"].includes(name)) {
			if (label) {
				const below = body.cy > y
				put(label, body.cx, below ? body.y2 + label.frameHeight / 2 : body.y - label.frameHeight / 2)
			}
			return true
		}
		if (name === "current arrow") {
			if (this.vertical) {
				const edge = x + gridStep / 2
				if (label) put(label, edge + label.width() / 2, y - (value ? gridStep / 2 : 0), 1)
				if (value) put(value, edge + value.width() / 2, y + (label ? gridStep : 0), 1)
			} else {
				if (label) put(label, x, y - Math.max(gridStep, label.frameHeight / 2))
				if (value) put(value, x, y + Math.max(gridStep, value.frameHeight / 2))
			}
			return true
		}
		return false
	}

	/** Only centered symbols expand a lone centered label into a pair. A moved column retains its side. */
	private place(added?: AnnotationRole) {
		const { label, value } = this.boxes
		if (!label && !value) return
		const body = layoutBody(this.host)
		if (this.placeSymbolFields(body)) return
		const step = annotationStep()
		const existing =
			added === "label" ? value
			: added === "value" ? label
			: undefined
		const centered = this.host instanceof PathSymbolComponent || !!this.host.templateName
		if (!this.resetPending && existing && centered && label && value) {
			const dx = existing.position.x - body.cx
			const side = annotationSide(dx, (body.x2 - body.x) / 2, !this.vertical, step)
			const pitch = Math.max(gridStep, (label.frameHeight + value.frameHeight) / 4)
			const dy = existing.position.y - body.cy
			const row = existing === label ? -pitch : pitch
			if (side && (Math.abs(dy) < step * 0.6 || Math.abs(dy - row) < step * 0.6)) {
				for (const box of [label, value]) {
					box.pinToSymbolSide(side)
					box.followTo(
						snapAnnotation(new SVG.Point(existing.position.x, body.cy + (box === label ? -pitch : pitch)))
					)
					box.update()
				}
				return
			}
		}
		const hold = !this.resetPending && existing && (!centered || !existing.automatic) ? existing : null
		const occupied = obstacles(MainController.instance.circuitComponents, this.host)
		if (hold) occupied.push(textArea(hold))
		const at = placeAnnotations(this.host, label === hold ? null : label, value === hold ? null : value, occupied)
		for (const role of roles) {
			const box = this.boxes[role]
			if (!box || box === hold || !at[role]) continue
			box.pinToSymbolSide(at.side)
			const point = snapAnnotation(new SVG.Point(at[role].x, at[role].y))
			// A fractional pin length can put the body between annotation grid lines.
			if (this.host instanceof PathSymbolComponent && !this.host.bodyCenter.eq(this.host.position)) {
				if (!at.side) point.x = body.cx
				else point.y += body.cy - Math.round(body.cy / step) * step
			}
			box.followTo(point)
			box.update()
		}
	}

	private collapseColumn() {
		const { label, value } = this.boxes
		if ((label?.automatic || value?.automatic) && this.placeSymbolFields(layoutBody(this.host))) return
		if (label?.automatic && this.vertical && (this.host instanceof PathSymbolComponent || this.host.templateName))
			label.followTo(snapAnnotation(new SVG.Point(label.position.x, layoutBody(this.host).cy)))
	}

	resizeGate() {
		if (this.boxes.label || this.boxes.value) this.placeSymbolFields(layoutBody(this.host))
	}

	follow() {
		const delta = this.host.bodyCenter.sub(this.previous)
		this.previous = this.host.bodyCenter.clone()
		if (!this.boxes.label && !this.boxes.value) return
		for (const box of Object.values(this.boxes)) box.followTo(box.position.add(delta))
		const vertical = isVertical(this.host)
		if (
			this.vertical !== undefined &&
			this.vertical !== vertical &&
			Object.values(this.boxes).every((box) => box.automatic)
		) {
			this.vertical = vertical
			this.place()
		}
		this.vertical = vertical
	}

	write(save: object) {
		const record: AnnotationSave = {
			enabled: this.override,
			manual: this.manual || undefined,
			hidden: this.parked ? true : undefined,
		}
		for (const role of roles) if (this.boxes[role]) record[role] = this.layoutOf(this.boxes[role])
		if (this.parked) record.label = this.parked
		if (record.label || record.value || this.override != null)
			(save as { annotation?: AnnotationSave }).annotation = record
	}

	read(save: object) {
		const record = (save as { annotation?: AnnotationSave }).annotation
		if (!record) return
		this.override = record.enabled
		this.enabled.value = this.override ?? !!MainController.instance.annotationMode
		const text = record.label?.text
		// Older drawings did not tag hand-entered labels. Keep anything outside the generated syntax.
		this.manual = record.manual ?? (!!text && !/^\$[A-Z]_\{\d+\}\$$|^(?:[QDBSUA]|TL|ST)\d+$/.test(text))
		if (record.hidden || (record.label && !text)) this.parked = record.label
		for (const role of roles) {
			const saved = record[role]
			if (!saved?.text || (role === "label" && this.parked)) continue
			this.fields[role].value = saved.text
			this.set(role, saved.text, saved, true)
		}
		if (roles.some((role) => this.boxes[role] && record[role]?.dx == null)) this.place()
	}

	configure(clearOverride: boolean, reset: boolean) {
		if (clearOverride) this.override = undefined
		this.enabled.value = this.override ?? !!MainController.instance.annotationMode
		if (!this.enabled.value) this.suspend()
		else if (reset) {
			this.resetPending = true
			this.parked = undefined
			this.manual = false
			this.set("label", "")
			if (this.boxes.value) {
				this.boxes.value.automatic = true
				this.boxes.value.alignmentChosen = false
			}
		}
	}

	number(reference?: string) {
		this.enabled.value = this.override ?? !!MainController.instance.annotationMode
		if (!this.enabled.value) return
		const text = this.manualReference ?? reference
		if (!text || this.boxes.label?.textContent === text) return
		this.fields.label.value = text
		this.set("label", text, this.parked)
		this.resetPending = false
		this.parked = undefined
	}

	private suspend() {
		if (this.boxes.label) this.parked = this.layoutOf(this.boxes.label)
		this.fields.label.value = ""
		this.set("label", "")
	}

	detach(role: AnnotationRole) {
		if (!this.boxes[role]) return
		delete this.boxes[role]
		this.fields[role].value = ""
		if (role === "label") {
			this.manual = false
			if (this.enabled.value) this.enabled.value = this.override = false
		}
		this.fit(true)
		if (role === "value" || symbolName(this.host) === "current arrow") this.collapseColumn()
	}

	strip() {
		const list = this.host.properties.get(PropertyCategories.info) ?? []
		this.host.properties.set(
			PropertyCategories.info,
			list.filter(
				(p) => p !== this.header && p !== this.enabled && p !== this.fields.label && p !== this.fields.value
			)
		)
		for (const role of roles) this.set(role, "")
	}
}

function annotatable(components: CircuitComponent[]): SymbolHost[] {
	return components.flatMap((component) => {
		if (component instanceof GroupComponent && !component.templateName)
			return annotatable(component.groupedComponents)
		return component.annotations && annotationPrefix(symbolName(component)) ? [component] : []
	})
}

export function drawingHasAnnotationTargets(components: CircuitComponent[]) {
	return annotatable(components).length > 0
}

export type AnnotationMode = "rows" | "columns"

export function refreshAnnotations() {
	const { circuitComponents, annotationMode } = MainController.instance
	const targets = annotatable(circuitComponents).filter((host) => host.annotations.override ?? !!annotationMode)
	if (!targets.length) return
	const ordered = readingOrder(
		targets.map((host) => ({ host, x: host.position.x, y: host.position.y })),
		annotationMode ?? "rows",
		annotationStep()
	)
	const reserved = new Set(
		targets.map((host) => host.annotations.manualReference?.replace(/^\$([A-Z])_\{(\d+)\}\$$/, "$1$2"))
	)
	const counts = new Map<string, number>()
	for (const { host } of ordered) {
		if (host.annotations.manualReference) {
			host.annotations.number()
			continue
		}
		const prefix = annotationPrefix(symbolName(host))
		let index = counts.get(prefix) ?? 0
		do {
			index++
		} while (reserved.has(prefix + index))
		counts.set(prefix, index)
		host.annotations.number(referenceText(prefix, index))
	}
}

export function setAnnotationMode(mode?: AnnotationMode) {
	const main = MainController.instance
	main.cancelPreview()
	const hosts = annotatable(main.circuitComponents)
	const hasOverrides = hosts.some((host) => host.annotations.override != null)
	const hasLayout = !!mode && hosts.some((host) => host.annotations.hasLayout)
	const apply = (clearOverride = false, reset = false) => {
		main.annotationMode = mode
		for (const host of hosts) host.annotations.configure(clearOverride, reset)
		refreshAnnotations()
		Undo.addState()
	}
	if (!hasOverrides && !hasLayout) return apply()
	const dialog = document.getElementById("annotationDialog") as HTMLDialogElement
	const override = document.getElementById("annotationOverride") as HTMLInputElement
	dialog.querySelector("form").reset()
	dialog.returnValue = ""
	override.parentElement.hidden = !hasOverrides
	document.getElementById("annotationLayout").hidden = !hasLayout
	document.getElementById("annotationAction").textContent =
		mode ? "Number components by " + mode + "?" : "Turn off automatic numbering? Positions will be saved."
	document.getElementById("annotationCancel").onclick = () => dialog.close("cancel")
	dialog.onkeydown = (event) => event.stopPropagation()
	dialog.onclose = () => {
		if (dialog.returnValue === "apply")
			apply(override.checked, hasLayout && !!dialog.querySelector('[value="reset"]:checked'))
	}
	dialog.showModal()
}

setAnnotationInstaller((host) => {
	host.annotations ??= new AnnotationPair(host)
})
