import * as SVG from "@svgdotjs/svg.js"
import { CanvasController } from "../controllers/canvasController"
import { MainController, Modes } from "../controllers/mainController"
import { Undo } from "../controllers/undoController"
import { PropertyCategories } from "../controllers/propertiesController"
import { SectionHeaderProperty } from "../properties/sectionHeaderProperty"
import { TextAreaProperty } from "../properties/textAreaProperty"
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

function defaultPosition(box: AnnotationText, occupied: Obstacle[], paired: boolean) {
	const host = box.annotationHost
	const body = bodyBox(host) ?? new SVG.Box(host.position.x, host.position.y, 0, 0)
	const step = annotationStep()
	const gap = 1
	const { w: width, h: height } = textArea(box)
	const sign = box.annotationRole === "label" ? -1 : 1
	// Capacitor plates run across the lead axis. Use the leads for orientation and
	// the artwork for clearance, independent of how far the leads were stretched.
	const terminals = host instanceof PathSymbolComponent ? host.connectionTouchPoints() : []
	const side =
		terminals.length === 2 ?
			Math.abs(terminals[1].y - terminals[0].y) > Math.abs(terminals[1].x - terminals[0].x)
		:	body.h > body.w * 1.2 || !!host.templateName
	const up = (n: number) => Math.ceil(n / step) * step
	const down = (n: number) => Math.floor(n / step) * step
	const above = down(body.y - gap - height / 2)
	const below = up(body.y2 + gap + height / 2)
	const right = up(body.x2 + gap + width / 2)
	const left = down(body.x - gap - width / 2)
	const stack = body.cy + (paired ? sign * up(Math.max(height / 2, 7) + 0.5) : 0)
	const candidates = [
		new SVG.Point(body.cx, sign < 0 ? above : below),
		new SVG.Point(body.cx, sign < 0 ? below : above),
		new SVG.Point(right, stack),
		new SVG.Point(left, stack),
	]
	// Prefer a stacked pair beside vertical parts and above/below horizontal parts.
	// If an adjacent wire or label is in the way, try the other faces, then step outward.
	for (let ring = 0; ring < 7; ring++) {
		for (const index of side ? [2, 3, 0, 1] : [0, 1, 2, 3]) {
			const pt = snapAnnotation(candidates[index])
			const area = new SVG.Box(pt.x - width / 2 - 0.5, pt.y - height / 2 - 0.5, width + 1, height + 1)
			if (
				!occupied.some((other) =>
					Array.isArray(other) ?
						lineRectIntersection(other, area)
					:	area.x < other.x2 && area.x2 > other.x && area.y < other.y2 && area.y2 > other.y
				)
			)
				return pt
			if (index < 2) candidates[index].y += Math.sign(pt.y - body.cy) * step
			else candidates[index].x += Math.sign(pt.x - body.cx) * step
		}
	}
	return snapAnnotation(new SVG.Point(body.cx, sign < 0 ? above : below))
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
	let labelBox: AnnotationText | null = null
	let valueBox: AnnotationText | null = null
	let syncing = false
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
		const created = !box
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
				else box.fitText()
			})
		}
		if (box.textContent !== text) {
			syncing = true
			box.setTextContent(text)
			box.fitText()
			syncing = false
			// Freeze the center while typing. Commit recalculates clearance once using the final glyphs.
			if (!at && created) {
				const occupied = obstacles(MainController.instance.circuitComponents)
				const other = role === "label" ? valueBox : labelBox
				if (other?.automatic) {
					other.followTo(defaultPosition(other, occupied, true))
					occupied.push(textArea(other))
				}
				box.followTo(defaultPosition(box, occupied, !!other?.automatic))
			}
		}
		if (at) box.followTo(at)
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
	const hosts = new Set<CircuitComponent>()
	const paired = new Set<CircuitComponent>()
	for (const box of boxes) {
		if (hosts.has(box.annotationHost)) paired.add(box.annotationHost)
		hosts.add(box.annotationHost)
	}
	for (const box of boxes) {
		box.followTo(defaultPosition(box, occupied, paired.has(box.annotationHost)))
		occupied.push(textArea(box))
	}
}

export function setAnnotationMode(mode?: AnnotationMode) {
	const main = MainController.instance
	main.annotationMode = mode
	if (!mode) for (const host of annotatable(main.circuitComponents)) host.annotations.setText("label", "")
	Undo.addState()
}

setAnnotationInstaller(install)
