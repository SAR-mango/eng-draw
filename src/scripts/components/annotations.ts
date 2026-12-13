import * as SVG from "@svgdotjs/svg.js"
import { CanvasController } from "../controllers/canvasController"
import { MainController, Modes } from "../controllers/mainController"
import { Undo } from "../controllers/undoController"
import { PropertyCategories } from "../controllers/propertiesController"
import { SectionHeaderProperty } from "../properties/sectionHeaderProperty"
import { TextAreaProperty } from "../properties/textAreaProperty"
import {
	annotationFrameWidth,
	annotationInkShift,
	annotationLayout,
	type AnnotationBody,
} from "../utils/annotationLayout"
import { annotationPrefix, formatSiunitx, readingOrder } from "../utils/designators"
import { lineRectIntersection } from "../utils/selectionHelper"
import { defaultStroke } from "../utils/utils"
import { setAnnotationInstaller, type AnnotationRole } from "./annotationHooks"
import { CircuitComponent } from "./circuitComponent"
import { PathSymbolComponent } from "./pathSymbolComponent"
import { WireComponent } from "./wireComponent"
import { GroupComponent } from "./groupComponent"
import { RectangleComponent } from "./rectangleComponent"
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
}

type AnnotationSave = {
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
		this.displayName = role === "label" ? "Label" : "Value"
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
		this.automatic = false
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
		this.frameHeight = annotationFrameWidth(measuredH, annotationStep())
		this.measuring = false
		this.size = previous
		this.referencePosition = this.size.div(2)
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
	}

	/** A vertical part starts with the text against the body. A chosen alignment is left alone. */
	public pinToSymbolSide(side: 1 | -1) {
		if (this.alignmentChosen) return
		this.setHorizontalTextAlign(side > 0 ? TextAlign.LEFT : TextAlign.RIGHT)
	}

	public showLeader() {
		const from = this.position
		const to = this.annotationHost.position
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
	const body = bodyBox(host) ?? new SVG.Box(host.position.x, host.position.y, 0, 0)
	return { x: body.x, y: body.y, x2: body.x2, y2: body.y2, cx: body.cx, cy: body.cy }
}

function textSize(box: AnnotationText | null) {
	if (!box) return undefined
	const area = textArea(box)
	return { w: area.w, h: area.h }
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
	const vertical = isVertical(host)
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
			if (clear(at)) return at
		}
	}
	return annotationLayout({ body, vertical, side: 1, label: labelSize, value: valueSize, step })
}

function moveAnnotation(box: AnnotationText | null, at?: { x: number; y: number }) {
	if (box && at) box.followTo(new SVG.Point(at.x, at.y))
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
	for (const glyph of box.visualization.node.querySelectorAll("path, use")) {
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

function settleAnnotations(
	host: CircuitComponent,
	label: AnnotationText | null,
	value: AnnotationText | null,
	occupied: Obstacle[],
	hold?: AnnotationText | null
) {
	const at = placeAnnotations(host, label, value, occupied)
	// A field the user has dragged stays where they put it. An automatic one joins the pair.
	placeField(label, at.label, label === hold)
	placeField(value, at.value, value === hold)
}

function placeField(box: AnnotationText | null, at: { x: number; y: number } | undefined, hold: boolean) {
	if (!box || !at || hold) return
	if (isVertical(box.annotationHost)) {
		const body = layoutBody(box.annotationHost)
		box.pinToSymbolSide(at.x >= body.cx ? 1 : -1)
	}
	moveAnnotation(box, at)
	box.update()
}

function obstacles(components: CircuitComponent[], skip?: AnnotationText, ignoreHost?: CircuitComponent): Obstacle[] {
	return components.flatMap((component): Obstacle[] => {
		if (
			component === skip ||
			(ignoreHost && component instanceof AnnotationText && component.annotationHost === ignoreHost)
		)
			return []
		if (component instanceof GroupComponent && !component.templateName)
			return obstacles(component.groupedComponents, skip, ignoreHost)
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

function install(host: CircuitComponent) {
	if (host.annotations) return
	const hasValue = !!annotationPrefix(symbolName(host)) || symbolName(host) === "current arrow"
	let previous = host.position.clone()
	let labelBox: AnnotationText | null = null
	let valueBox: AnnotationText | null = null
	let syncing = false
	let labelEdited = false
	let parked: SavedAnnotation | undefined
	const header = new SectionHeaderProperty("Annotation", undefined, "annotation:header")
	const labelProperty = new TextAreaProperty("", undefined, "annotation:label", "label")
	const valueProperty = new TextAreaProperty("", undefined, "annotation:value", "value")
	host.properties.add(PropertyCategories.info, header)
	host.properties.add(PropertyCategories.info, labelProperty)
	if (hasValue) host.properties.add(PropertyCategories.info, valueProperty)

	const boxFor = (role: AnnotationRole) => (role === "label" ? labelBox : valueBox)
	const setBox = (role: AnnotationRole, box: AnnotationText | null) => {
		if (role === "label") labelBox = box
		else valueBox = box
	}

	// One width for the label and the value, so their edges can sit on the same line.
	const harmonizeFrames = () => {
		const boxes = [labelBox, valueBox].filter((box): box is AnnotationText => !!box && box.inkWidth > 0)
		if (!boxes.length) return
		const width = annotationFrameWidth(Math.max(...boxes.map((box) => box.inkWidth)), annotationStep())
		for (const box of boxes) box.applySharedWidth(width)
	}

	const ensure = (role: AnnotationRole, text: string, at?: SVG.Point) => {
		let box = boxFor(role)
		if (!text) {
			if (box) {
				setBox(role, null)
				MainController.instance.removeComponent(box)
				harmonizeFrames()
			}
			return
		}
		const created = !box
		if (!box) {
			box = new AnnotationText(host, role)
			setBox(role, box)
			previous = host.position.clone()
			box.onTextCommit((value) => {
				if (syncing) return
				if (role === "label") labelEdited = true
				const next = role === "value" ? (formatSiunitx(value) ?? value) : value
				syncing = true
				if (next !== value) box.setTextContent(next)
				const property = role === "label" ? labelProperty : valueProperty
				property.value = next
				syncing = false
				if (!next) ensure(role, "")
				else {
					box.fitText()
					harmonizeFrames()
				}
			})
		}
		if (box.textContent !== text) {
			syncing = true
			box.setTextContent(text)
			box.fitText()
			syncing = false
		}
		const remembered = role === "label" && created && !at ? parked : undefined
		const placeAt = at ?? (remembered ? pointFrom(remembered) : undefined)
		if (box.inkWidth > 0) harmonizeFrames()
		if (placeAt) box.followTo(placeAt)
		else if (created) {
			const sibling = role === "label" ? valueBox : labelBox
			settleAnnotations(
				host,
				labelBox,
				valueBox,
				obstacles(MainController.instance.circuitComponents, box, host),
				sibling?.automatic ? null : sibling
			)
		}
		if (remembered) {
			applySavedLayout(box, remembered)
			parked = undefined
		}
	}

	const layoutOf = (box: AnnotationText): SavedAnnotation => {
		const place = box.textPlacement()
		return {
			text: box.textContent,
			dx: +(box.position.x - host.position.x).toFixed(3),
			dy: +(box.position.y - host.position.y).toFixed(3),
			auto: box.automatic || undefined,
			rotation: box.rotationDeg || undefined,
			align: place.align === TextAlign.CENTER ? undefined : place.align,
			justify: place.justify === TextJustify.CENTER ? undefined : place.justify,
		}
	}
	const pointFrom = (saved: SavedAnnotation) =>
		saved.dx != null && saved.dy != null ?
			new SVG.Point(host.position.x + saved.dx, host.position.y + saved.dy)
		:	undefined
	const applySavedLayout = (box: AnnotationText, saved: SavedAnnotation) => {
		if (saved.align != null) {
			box.setHorizontalTextAlign(saved.align)
			box.alignmentChosen = true
		}
		if (saved.justify != null) {
			box.setVerticalTextAlign(saved.justify)
			box.alignmentChosen = true
		}
		box.automatic = saved.auto === true
		if (saved.rotation) box.rotate(saved.rotation)
		box.update()
	}

	const setText = (role: AnnotationRole, text: string, generated = false) => {
		if (role === "label" && generated && labelEdited) {
			if (labelBox) return
			if (parked?.text) text = parked.text
			else return
		}
		const property = role === "label" ? labelProperty : valueProperty
		if (property.value === text && boxFor(role)?.textContent === text) return
		syncing = true
		property.value = text
		syncing = false
		ensure(role, text)
	}

	labelProperty.addChangeListener((ev) => {
		if (syncing) return
		labelEdited = true
		ensure("label", ev.value ?? "")
	})
	// Replacing a value can pass through an empty string. Retain its anchor until
	// the edit is committed so a cleared and retyped manual value stays where it was.
	let clearedValue: { position: SVG.Point; automatic: boolean } | undefined
	valueProperty.onCommit = () => {
		clearedValue = undefined
	}
	valueProperty.addChangeListener((ev) => {
		if (syncing) return
		if (!ev.value && valueBox) clearedValue = { position: valueBox.position.clone(), automatic: valueBox.automatic }
		const formatted = formatSiunitx(ev.value ?? "")
		const text = formatted ?? ev.value ?? ""
		ensure("value", text, clearedValue?.position)
		if (text && clearedValue && valueBox) {
			valueBox.automatic = clearedValue.automatic
			clearedValue = undefined
		}
	})

	host.annotations = {
		strip() {
			const list = host.properties.get(PropertyCategories.info) ?? []
			host.properties.set(
				PropertyCategories.info,
				list.filter(
					(property) => property !== header && property !== labelProperty && property !== valueProperty
				)
			)
			if (labelBox) MainController.instance.removeComponent(labelBox)
			if (valueBox) MainController.instance.removeComponent(valueBox)
			labelBox = null
			valueBox = null
		},
		follow() {
			const delta = host.position.sub(previous)
			previous = host.position.clone()
			if (!delta.x && !delta.y) return
			for (const box of [labelBox, valueBox]) if (box) box.followTo(box.position.add(delta))
		},
		write(save) {
			const record: AnnotationSave = {}
			const writeRole = (role: AnnotationRole, box: AnnotationText | null) => {
				if (!box || !box.textContent) return
				const place = box.textPlacement()
				record[role] = {
					text: box.textContent,
					rotation: box.rotationDeg || undefined,
					dx: +(box.position.x - host.position.x).toFixed(3),
					dy: +(box.position.y - host.position.y).toFixed(3),
					auto: box.automatic || undefined,
					align: place.align === TextAlign.CENTER ? undefined : place.align,
					justify: place.justify === TextJustify.CENTER ? undefined : place.justify,
				}
			}
			writeRole("label", labelBox)
			writeRole("value", valueBox)
			if (!record.label && parked) record.label = { ...parked, text: labelEdited ? (parked.text ?? "") : "" }
			if (record.label || record.value) (save as { annotation?: AnnotationSave }).annotation = record
		},
		read(save) {
			const record = (save as { annotation?: AnnotationSave }).annotation
			if (!record) return
			const restore = (role: AnnotationRole, saved?: SavedAnnotation) => {
				if (role === "label" && saved && !MainController.instance.annotationMode) {
					parked = saved
					if (saved.text) labelEdited = true
					return
				}
				if (!saved?.text) {
					if (role === "label" && saved?.dx != null) parked = saved
					return
				}
				const at =
					saved.dx != null && saved.dy != null ?
						new SVG.Point(host.position.x + saved.dx, host.position.y + saved.dy)
					:	undefined
				const property = role === "label" ? labelProperty : valueProperty
				syncing = true
				property.value = saved.text
				syncing = false
				ensure(role, saved.text, at)
				const box = boxFor(role)
				box.automatic = saved.auto ?? !at
				if (saved.align != null) {
					box.setHorizontalTextAlign(saved.align)
					box.alignmentChosen = true
				} else if (isVertical(host)) {
					box.pinToSymbolSide(box.position.x >= layoutBody(host).cx ? 1 : -1)
				}
				if (saved.justify != null) {
					box.setVerticalTextAlign(saved.justify)
					box.alignmentChosen = true
				}
				box.update()
				if (saved.rotation) box.rotate(saved.rotation)
			}
			restore("label", record.label)
			restore("value", record.value)
		},
		setText,
		suspendLabel() {
			if (labelBox) parked = layoutOf(labelBox)
			setText("label", "")
		},
		detach(role) {
			setBox(role, null)
			const property = role === "label" ? labelProperty : valueProperty
			if (!syncing && property.value) {
				syncing = true
				property.value = ""
				syncing = false
			}
		},
	}
}

/** True when the drawing has a part that Circuit annotation numbers. */
export function drawingHasAnnotationTargets(components: CircuitComponent[]): boolean {
	return annotatable(components).length > 0
}

function annotatable(components: CircuitComponent[]): SymbolHost[] {
	return components.flatMap((component) => {
		if (component instanceof GroupComponent && !component.templateName)
			return annotatable(component.groupedComponents)
		return component.annotations && annotationPrefix(symbolName(component)) ? [component] : []
	})
}

export type AnnotationMode = "rows" | "columns"

/** Update reference numbers. Existing label and value boxes stay where they are; only a new box is placed. */
export function refreshAnnotations() {
	const { circuitComponents, annotationMode } = MainController.instance
	if (!annotationMode) return
	const ordered = readingOrder(
		annotatable(circuitComponents).map((host) => ({ host, x: host.position.x, y: host.position.y })),
		annotationMode,
		annotationStep()
	)
	const counts = new Map<string, number>()
	for (const { host } of ordered) {
		const prefix = annotationPrefix(symbolName(host))
		const index = (counts.get(prefix) ?? 0) + 1
		counts.set(prefix, index)
		host.annotations.setText("label", "$" + prefix + "_{" + index + "}$", true)
	}
}

export function setAnnotationMode(mode?: AnnotationMode) {
	const main = MainController.instance
	main.annotationMode = mode
	if (!mode) for (const host of annotatable(main.circuitComponents)) host.annotations.suspendLabel()
	else refreshAnnotations()
	Undo.addState()
}

setAnnotationInstaller(install)
