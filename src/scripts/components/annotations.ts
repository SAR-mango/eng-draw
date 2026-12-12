import * as SVG from "@svgdotjs/svg.js"
import { CanvasController } from "../controllers/canvasController"
import { MainController, Modes } from "../controllers/mainController"
import { Undo } from "../controllers/undoController"
import { PropertyCategories } from "../controllers/propertiesController"
import { SectionHeaderProperty } from "../properties/sectionHeaderProperty"
import { TextAreaProperty } from "../properties/textAreaProperty"
import { annotationLayout, type AnnotationBody } from "../utils/annotationLayout"
import { annotationPrefix, formatSiunitx, readingOrder } from "../utils/designators"
import { lineRectIntersection } from "../utils/selectionHelper"
import { defaultStroke } from "../utils/utils"
import { setAnnotationInstaller, type AnnotationRole } from "./annotationHooks"
import { CircuitComponent } from "./circuitComponent"
import { PathSymbolComponent } from "./pathSymbolComponent"
import { WireComponent } from "./wireComponent"
import { GroupComponent } from "./groupComponent"
import { RectangleComponent } from "./rectangleComponent"

type SymbolHost = CircuitComponent & {
	referenceSymbol?: { tikzName: string }
}

type SavedAnnotation = {
	text?: string
	dx?: number
	dy?: number
	auto?: boolean
	rotation?: number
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

	public fitText() {
		// Measure without wrapping first so a long value remains on a single baseline.
		this.size = new SVG.Point(4096, 20)
		this.update()
		const bounds = this.textSVG.bbox()
		this.size = new SVG.Point(Math.max(14, Math.ceil(bounds.w) + 6), Math.max(16, Math.ceil(bounds.h) + 3))
		this.referencePosition = this.size.div(2)
		this.update()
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
			if (clear(at)) return { ...at, column, side }
		}
	}
	return {
		...annotationLayout({ body, vertical, side: 1, label: labelSize, value: valueSize, step }),
		column: vertical,
		side: 1 as const,
	}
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

/**
 * Shift the boxes so the glyphs, not the padding around them, share a center or an edge.
 * Horizontal text shares the body's center line. A side column shares the edge nearer the body.
 */
function alignGlyphs(items: { box: AnnotationText; at: { x: number; y: number } }[], vertical: boolean, side: 1 | -1) {
	const drawn = items
		.map((item) => ({ ...item, ink: glyphBox(item.box) }))
		.filter(
			(
				item
			): item is {
				box: AnnotationText
				at: { x: number; y: number }
				ink: NonNullable<ReturnType<typeof glyphBox>>
			} => !!item.ink
		)
	if (!drawn.length) return
	if (!vertical) {
		const target = drawn[0].at.x
		for (const item of drawn) {
			const dx = target - item.ink.cx
			if (Math.abs(dx) > 0.15) item.box.followTo(item.box.position.add(new SVG.Point(dx, 0)))
		}
		return
	}
	const target =
		side > 0 ? Math.min(...drawn.map((item) => item.ink.x)) : Math.max(...drawn.map((item) => item.ink.x2))
	for (const item of drawn) {
		const dx = side > 0 ? target - item.ink.x : target - item.ink.x2
		if (Math.abs(dx) > 0.15) item.box.followTo(item.box.position.add(new SVG.Point(dx, 0)))
	}
}

function settleAnnotations(
	host: CircuitComponent,
	label: AnnotationText | null,
	value: AnnotationText | null,
	occupied: Obstacle[]
) {
	const at = placeAnnotations(host, label, value, occupied)
	moveAnnotation(label, at.label)
	moveAnnotation(value, at.value)
	const items = [
		label && at.label ? { box: label, at: at.label } : null,
		value && at.value ? { box: value, at: at.value } : null,
	].filter((item): item is { box: AnnotationText; at: { x: number; y: number } } => !!item)
	alignGlyphs(items, at.column, at.side)
}

function obstacles(components: CircuitComponent[]): Obstacle[] {
	return components.flatMap((component): Obstacle[] => {
		if (component instanceof GroupComponent && !component.templateName)
			return obstacles(component.groupedComponents)
		if (!component.bbox || (component instanceof AnnotationText && component.automatic)) return []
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
	let lastVertical: boolean | null = null
	let labelBox: AnnotationText | null = null
	let valueBox: AnnotationText | null = null
	let syncing = false
	const reflow = () => {
		const label = labelBox?.automatic ? labelBox : null
		const value = valueBox?.automatic ? valueBox : null
		if (!label && !value) return
		settleAnnotations(host, label, value, obstacles(MainController.instance.circuitComponents))
	}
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

	const ensure = (role: AnnotationRole, text: string, at?: SVG.Point) => {
		let box = boxFor(role)
		if (!text) {
			if (box) {
				setBox(role, null)
				MainController.instance.removeComponent(box)
			}
			return
		}
		if (!box) {
			box = new AnnotationText(host, role)
			setBox(role, box)
			previous = host.position.clone()
			box.onTextCommit((value) => {
				if (syncing) return
				const next = role === "value" ? (formatSiunitx(value) ?? value) : value
				syncing = true
				if (next !== value) box.setTextContent(next)
				const property = role === "label" ? labelProperty : valueProperty
				property.value = next
				syncing = false
				if (!next) ensure(role, "")
				else {
					box.fitText()
					if (box.automatic) reflow()
				}
			})
		}
		if (box.textContent !== text) {
			syncing = true
			box.setTextContent(text)
			box.fitText()
			syncing = false
		}
		if (at) box.followTo(at)
		else if (box.automatic) reflow()
	}

	const setText = (role: AnnotationRole, text: string) => {
		const property = role === "label" ? labelProperty : valueProperty
		if (property.value === text && boxFor(role)?.textContent === text) return
		syncing = true
		property.value = text
		syncing = false
		ensure(role, text)
	}

	labelProperty.addChangeListener((ev) => {
		if (syncing) return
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
		ensure("value", text, clearedValue && !clearedValue.automatic ? clearedValue.position : undefined)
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
			const vertical = isVertical(host)
			const turned = lastVertical !== null && vertical !== lastVertical
			lastVertical = vertical
			if (turned) {
				reflow()
				return
			}
			if (!delta.x && !delta.y) return
			for (const box of [labelBox, valueBox]) if (box) box.followTo(box.position.add(delta))
		},
		write(save, includeLayout = false) {
			const record: AnnotationSave = {}
			const writeRole = (role: AnnotationRole, box: AnnotationText | null) => {
				if (!box || !box.textContent) return
				record[role] = {
					text: box.textContent,
					rotation: box.rotationDeg || undefined,
					dx: box.automatic && !includeLayout ? undefined : +(box.position.x - host.position.x).toFixed(3),
					dy: box.automatic && !includeLayout ? undefined : +(box.position.y - host.position.y).toFixed(3),
					auto: box.automatic || undefined,
				}
			}
			writeRole("label", labelBox)
			writeRole("value", valueBox)
			if (record.label || record.value) (save as { annotation?: AnnotationSave }).annotation = record
		},
		read(save) {
			const record = (save as { annotation?: AnnotationSave }).annotation
			if (!record) return
			const restore = (role: AnnotationRole, saved?: SavedAnnotation) => {
				if (!saved?.text) return
				const at =
					saved.dx != null && saved.dy != null ?
						new SVG.Point(host.position.x + saved.dx, host.position.y + saved.dy)
					:	undefined
				const property = role === "label" ? labelProperty : valueProperty
				syncing = true
				property.value = saved.text
				syncing = false
				ensure(role, saved.text, at)
				boxFor(role).automatic = saved.auto ?? !at
				if (saved.rotation) boxFor(role).rotate(saved.rotation)
			}
			restore("label", record.label)
			restore("value", record.value)
		},
		setText,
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

export function refreshAnnotations() {
	const { circuitComponents, annotationMode } = MainController.instance
	if (annotationMode) {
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
			host.annotations.setText("label", "$" + prefix + "_{" + index + "}$")
		}
	}
	const occupied = obstacles(circuitComponents)
	// Use the same order on first edit, paste, undo and reload, even if the value was typed first.
	const boxes = circuitComponents.filter(
		(item): item is AnnotationText => item instanceof AnnotationText && item.automatic
	)
	const order = new Map(circuitComponents.map((item, index) => [item, index]))
	boxes.sort(
		(a, b) =>
			order.get(a.annotationOwner) - order.get(b.annotationOwner) ||
			a.annotationRole.localeCompare(b.annotationRole)
	)
	const groups = new Map<CircuitComponent, { label?: AnnotationText; value?: AnnotationText }>()
	for (const box of boxes) {
		const pair = groups.get(box.annotationHost) ?? {}
		if (box.annotationRole === "label") pair.label = box
		else pair.value = box
		groups.set(box.annotationHost, pair)
	}
	for (const [host, pair] of groups) {
		settleAnnotations(host, pair.label ?? null, pair.value ?? null, occupied)
		if (pair.label) occupied.push(textArea(pair.label))
		if (pair.value) occupied.push(textArea(pair.value))
	}
}

export function setAnnotationMode(mode?: AnnotationMode) {
	const main = MainController.instance
	main.annotationMode = mode
	if (!mode) for (const host of annotatable(main.circuitComponents)) host.annotations.setText("label", "")
	Undo.addState()
}

setAnnotationInstaller(install)
