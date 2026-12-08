import * as SVG from "@svgdotjs/svg.js"
import { CanvasController } from "../controllers/canvasController"
import { MainController } from "../controllers/mainController"
import { SelectionController } from "../controllers/selectionController"
import { Undo } from "../controllers/undoController"
import { PropertyCategories } from "../controllers/propertiesController"
import { SectionHeaderProperty } from "../properties/sectionHeaderProperty"
import { TextAreaProperty } from "../properties/textAreaProperty"
import { annotationPrefix, formatSiunitx, readingOrder } from "../utils/designators"
import { gridStep } from "../utils/rfGeometry"
import { defaultStroke } from "../utils/utils"
import { setAnnotationInstaller, type AnnotationRole } from "./annotationHooks"
import { CircuitComponent } from "./circuitComponent"
import { RectangleComponent } from "./rectangleComponent"

type SymbolHost = CircuitComponent & {
	referenceSymbol?: { tikzName: string }
	displayName: string
	position: SVG.Point
	_annotation?: HostApi
}

type SavedAnnotation = {
	text?: string
	dx?: number
	dy?: number
}

type AnnotationSave = {
	label?: SavedAnnotation
	value?: SavedAnnotation
}

const gap = gridStep * 0.35

export class AnnotationText extends RectangleComponent {
	public readonly annotationRole: AnnotationRole
	public readonly annotationHost: CircuitComponent
	private leader: SVG.Line | null = null
	private dropping = false

	public constructor(host: CircuitComponent, role: AnnotationRole) {
		super(true)
		this.annotationRole = role
		this.annotationHost = host
		this.displayName = role === "label" ? "Label" : "Value"
		this.finishedPlacing = true
		this.size = new SVG.Point(36, 18)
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
		const self = this
		;(this as unknown as { _annotation: HostApi })._annotation = {
			strip() {},
			shift() {},
			write() {},
			read() {},
			setText() {},
			detach() {},
			showLeader() {
				self.showLeader()
			},
			hideLeader() {
				self.hideLeader()
			},
		}
		this.leader.node.style.pointerEvents = "none"
		this.draggable(true)
		this.update()
		this.updateTheme()
		this.componentVisualization.show()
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
			const api = (this.annotationHost as SymbolHost & { _annotation?: HostApi })._annotation
			api?.detach(this.annotationRole)
		}
		super.remove()
	}
}

type HostApi = {
	strip: () => void
	shift: (dx: number, dy: number) => void
	write: (save: object) => void
	read: (save: object) => void
	showLeader?: () => void
	hideLeader?: () => void
	setText: (role: AnnotationRole, text: string) => void
	detach: (role: AnnotationRole) => void
}

function worldTop(host: CircuitComponent): { cx: number; top: number; bottom: number } | null {
	const node = host.componentVisualization?.node as SVGGraphicsElement | undefined
	const canvas = CanvasController.instance?.canvas?.node
	if (!node?.getBBox || !canvas?.getScreenCTM) return null
	let box: DOMRect
	try {
		box = node.getBBox()
	} catch {
		return null
	}
	if (!box.width && !box.height) return null
	const matrix = canvas.getScreenCTM()?.inverse().multiply(node.getScreenCTM())
	if (!matrix) return null
	const corners = [
		[box.x, box.y],
		[box.x + box.width, box.y],
		[box.x, box.y + box.height],
		[box.x + box.width, box.y + box.height],
	].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix))
	const ys = corners.map((point) => point.y)
	const xs = corners.map((point) => point.x)
	return {
		cx: (Math.min(...xs) + Math.max(...xs)) / 2,
		top: Math.min(...ys),
		bottom: Math.max(...ys),
	}
}

function install(host: CircuitComponent) {
	const symbolHost = host as SymbolHost & { _annotation?: HostApi }
	if (symbolHost._annotation) return
	if (!annotationPrefix(symbolHost.referenceSymbol?.tikzName ?? "")) return
	let labelBox: AnnotationText | null = null
	let valueBox: AnnotationText | null = null
	let syncing = false
	const header = new SectionHeaderProperty("Annotation", undefined, "annotation:header")
	const labelProperty = new TextAreaProperty("", undefined, "annotation:label", "label")
	const valueProperty = new TextAreaProperty("", undefined, "annotation:value", "value")
	host.properties.add(PropertyCategories.info, header)
	host.properties.add(PropertyCategories.info, labelProperty)
	host.properties.add(PropertyCategories.info, valueProperty)

	const boxFor = (role: AnnotationRole) => (role === "label" ? labelBox : valueBox)
	const setBox = (role: AnnotationRole, box: AnnotationText | null) => {
		if (role === "label") labelBox = box
		else valueBox = box
	}

	const placeDefault = (role: AnnotationRole) => {
		const bounds = worldTop(host)
		if (!bounds) {
			const y = host.position.y + (role === "label" ? -gridStep : gridStep)
			return new SVG.Point(host.position.x, y)
		}
		const y = role === "label" ? bounds.top - gap - 9 : bounds.bottom + gap + 9
		return new SVG.Point(bounds.cx, y)
	}

	const ensure = (role: AnnotationRole, text: string, at?: SVG.Point) => {
		let box = boxFor(role)
		if (!text) {
			if (box) {
				setBox(role, null)
				box.remove()
			}
			return
		}
		if (!box) {
			box = new AnnotationText(host, role)
			setBox(role, box)
			box.moveTo(at ?? placeDefault(role))
			box.onTextChange((value) => {
				if (syncing) return
				const next = role === "value" ? (formatSiunitx(value) ?? value) : value
				syncing = true
				if (next !== value) box.setTextContent(next)
				const property = role === "label" ? labelProperty : valueProperty
				property.value = next
				syncing = false
				if (!next) ensure(role, "")
			})
		} else if (at) {
			box.moveTo(at)
		}
		if (box.textContent !== text) {
			syncing = true
			box.setTextContent(text)
			syncing = false
		}
		box.update()
	}

	const setText = (role: AnnotationRole, text: string) => {
		const property = role === "label" ? labelProperty : valueProperty
		syncing = true
		property.value = text
		syncing = false
		ensure(role, text)
	}

	labelProperty.addChangeListener((ev) => {
		if (syncing) return
		ensure("label", ev.value ?? "")
	})
	valueProperty.addChangeListener((ev) => {
		if (syncing) return
		const formatted = formatSiunitx(ev.value ?? "")
		const text = formatted ?? ev.value ?? ""
		if (formatted && formatted !== ev.value) {
			syncing = true
			valueProperty.value = formatted
			syncing = false
		}
		ensure("value", text)
	})

	symbolHost._annotation = {
		strip() {
			const list = host.properties.get(PropertyCategories.info) ?? []
			host.properties.set(
				PropertyCategories.info,
				list.filter(
					(property) => property !== header && property !== labelProperty && property !== valueProperty
				)
			)
			labelBox?.remove()
			valueBox?.remove()
			labelBox = null
			valueBox = null
		},
		shift(dx, dy) {
			const selected = SelectionController.instance.currentlySelectedComponents
			const delta = new SVG.Point(dx, dy)
			for (const box of [labelBox, valueBox]) {
				if (!box || selected.includes(box)) continue
				box.moveRel(delta)
			}
		},
		write(save) {
			const record: AnnotationSave = {}
			const writeRole = (role: AnnotationRole, box: AnnotationText | null) => {
				if (!box || !box.textContent) return
				record[role] = {
					text: box.textContent,
					dx: box.position.x - host.position.x,
					dy: box.position.y - host.position.y,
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
	return components.filter((component): component is SymbolHost => {
		const symbol = (component as SymbolHost).referenceSymbol
		return !!symbol && !!annotationPrefix(symbol.tikzName) && !(component as AnnotationText).annotationRole
	})
}

export function annotateSymbols(components: CircuitComponent[], mode: "rows" | "columns") {
	const symbols = annotatable(components)
	const ordered = readingOrder(
		symbols.map((host) => ({ host, x: host.position.x, y: host.position.y })),
		mode,
		gridStep * 4
	)
	const counts = new Map<string, number>()
	for (const item of ordered) {
		const prefix = annotationPrefix(item.host.referenceSymbol?.tikzName ?? "") ?? "X"
		const index = (counts.get(prefix) ?? 0) + 1
		counts.set(prefix, index)
		item.host._annotation?.setText("label", `$${prefix}_{${index}}$`)
	}
	Undo.addState()
}

/** Remove annotation labels. Values the user typed stay. */
export function clearAnnotations(components: CircuitComponent[]) {
	for (const host of annotatable(components)) host._annotation?.setText("label", "")
	Undo.addState()
}

setAnnotationInstaller(install)

export function annotateDrawing(mode: "rows" | "columns") {
	annotateSymbols(MainController.instance.circuitComponents, mode)
}
