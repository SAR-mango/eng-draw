import * as SVG from "@svgdotjs/svg.js"
import "@svgdotjs/svg.panzoom.js"
import {
	SnapController,
	Undo,
	CircuitComponent,
	MainController,
	SelectionController,
	CanvasSettings,
	PropertyController,
} from "../internal"
import { defaultView, defaultZoom, gridZoom, userUnitsPerCm } from "../utils/defaultView"
import { applySelectionOutlineZoom } from "../utils/selectionHelper"
import { oneStepBackward, oneStepForward, toBack, toFront } from "../utils/drawOrder"

/** Subdivision counts the grid slider can stop on. */
export const GRID_SUBDIVISIONS = [4, 8, 10]

export function nearestGridSubdivision(value: number): number {
	let best = GRID_SUBDIVISIONS[0]
	let bestDistance = Math.abs(value - best)
	for (let index = 1; index < GRID_SUBDIVISIONS.length; index++) {
		const choice = GRID_SUBDIVISIONS[index]
		const distance = Math.abs(value - choice)
		if (distance < bestDistance) {
			best = choice
			bestDistance = distance
		}
	}
	return best
}

/**
 * Controller for the SVG canvas. Enables/disables zooming and panning. Manages selections
 * @class
 */
export class CanvasController {
	/**
	 * Static variable holding the instance.
	 */
	public static instance: CanvasController
	/**
	 * The (root) SVG Element. All lines and components are children of this element.
	 */
	public canvas: SVG.Svg
	/**
	 * The background (grid)
	 */
	public paper: SVG.Rect
	/**
	 * The line marking the x axis
	 */
	public xAxis: SVG.Line
	/**
	 * The line marking the y axis
	 */
	public yAxis: SVG.Line

	/** Distance between major grid lines
	 */
	public majorGridSizecm = 1
	/** How many minor grid lines are drawn for every major grid line
	 */
	public majorGridSubdivisions = 4
	public gridVisible = true

	// Accumulate tiny trackpad and pinch increments between whole-pixel grid steps.
	private requestedZoom = defaultZoom
	private panRemainder = { x: 0, y: 0 }

	/** zoom parameters; small zoomFactor for more granular control
	 */
	private zoomFactor = 0.1
	private zoomMin = 0.25
	private zoomMax = 10
	private zoomCurrent = defaultZoom
	public get currentZoom() {
		return this.zoomCurrent
	}

	/** Preserve saved zoom precision independently of the current grid subdivision. */
	public get viewZoom() {
		return this.requestedZoom
	}

	/**
	 * the last point on the canvas
	 */
	public lastCanvasPoint = new SVG.Point(0, 0)
	public lastClientX: number | null = null
	public lastClientY: number | null = null

	/**
	 * set this to the input element where a drag started to prevent the svg canvas from stealing the focus off the input element
	 */
	public draggingFromInput: HTMLElement = null

	/**
	 * Create the canvas controller.
	 * @param {SVG.Svg} canvas - the (wrapped) svg element
	 */
	constructor(canvas: SVG.Svg) {
		if (CanvasController.instance) {
			return
		}
		localStorage.removeItem("circuitikz-designer-view")
		CanvasController.instance = this

		this.canvas = canvas
		this.paper = SVG.SVG("#grid") as SVG.Rect
		this.xAxis = SVG.SVG("#xAxis") as SVG.Line
		this.yAxis = SVG.SVG("#yAxis") as SVG.Line

		document.addEventListener("mouseup", (ev) => {
			CanvasController.instance.draggingFromInput = null
		})

		const panFactor = 20
		let body = document.getElementsByTagName("body")[0]
		document.addEventListener("keydown", (ev) => {
			// pan canvas manually/ move selection slightly
			if (!ev.key) {
				return
			}
			if (ev.key.startsWith("Arrow") && ev.target == body) {
				ev.preventDefault()
				let direction = new SVG.Point()
				direction.x =
					ev.key == "ArrowRight" ? 1
					: ev.key == "ArrowLeft" ? -1
					: 0
				direction.y =
					ev.key == "ArrowUp" ? -1
					: ev.key == "ArrowDown" ? 1
					: 0

				if (SelectionController.instance.hasSelection()) {
					SelectionController.instance.moveSelectionRel(direction.mul(1 / this.zoomCurrent))
					Undo.addState(true)
				} else {
					//move canvas
					let currentViewBox = this.canvas.viewbox()
					let newPos = new SVG.Point(currentViewBox.x, currentViewBox.y).add(
						direction.mul(panFactor / this.zoomCurrent)
					)
					this.canvas.viewbox(newPos.x, newPos.y, currentViewBox.w, currentViewBox.h)
					this.movePaper()
				}
			}
		})

		this.resetView()

		// observe page size change
		new ResizeObserver(this.onResizeCanvas.bind(this)).observe(this.canvas.node)

		// init pan & zoom
		this.activatePanning()
		this.canvas.node.addEventListener("wheel", (event) => this.onWheel(event), { passive: false })

		// Drag picture with mouse
		canvas.on("panning", (event: CustomEvent<{ box: SVG.Box }>) => {
			// The plugin applies this box after dispatching the event.
			event.preventDefault()
			this.canvas.viewbox(event.detail.box)
			this.movePaper()
		})

		// Touchscreen pinch zoom updates the grid separately from trackpad wheel events.
		canvas.on("zoom", (event: CustomEvent<{ focus: SVG.Point }>) => {
			this.zoomBy(
				this.canvas.node.getBoundingClientRect().width / this.canvas.viewbox().w / this.zoomCurrent,
				event.detail.focus
			)
		})

		const rememberPointer = (event: MouseEvent) => {
			this.lastClientX = event.clientX
			this.lastClientY = event.clientY
			this.lastCanvasPoint = CanvasController.eventToPoint(event, false)
		}
		for (const type of ["pointermove", "pointerdown", "pointerup", "wheel"]) {
			this.canvas.node.addEventListener(type, rememberPointer, { capture: true, passive: true })
		}
		// SVG dragging cancels the usual focus change on mousedown. Commit the field
		// before the drag moves anything so each edit gets its own undo step.
		this.canvas.node.addEventListener(
			"pointerdown",
			() => {
				const field = document.activeElement
				if (field instanceof HTMLElement && field.closest("#properties")) field.blur()
			},
			true
		)

		this.gridVisible = true
		this.paper.removeClass("d-none")
	}

	public setSettings(settings: CanvasSettings) {
		this.majorGridSizecm = 1
		this.majorGridSubdivisions = nearestGridSubdivision(
			settings.majorGridSubdivisions || this.majorGridSubdivisions
		)
		this.gridVisible = true
		this.paper.removeClass("d-none")
		PropertyController.instance.setSliderValues(this.majorGridSizecm, this.majorGridSubdivisions)
		if (settings.viewBox) {
			this.canvas.viewbox(settings.viewBox)
			this.requestedZoom = settings.viewZoom ?? defaultZoom
			this.zoomCurrent = gridZoom(this.requestedZoom, this.majorGridSubdivisions)
			this.onResizeCanvas()
		}
	}

	public resetView() {
		const bounds = this.canvas.node.getBoundingClientRect()
		if (bounds.width < 1 || bounds.height < 1) return
		const view = defaultView(bounds.width, bounds.height)
		this.panRemainder = { x: 0, y: 0 }
		this.requestedZoom = this.zoomCurrent = view.zoom
		this.canvas.viewbox(view.x, view.y, view.width, view.height)
		this.movePaper()
	}

	public fitView() {
		let bbox: SVG.Box = null
		for (const component of MainController.instance.circuitComponents) {
			let compBBox = component.visualization.bbox()
			if (bbox) {
				bbox = bbox.merge(compBBox)
			} else {
				bbox = compBBox
			}
		}

		if (bbox) this.showArea(bbox, 0.98)
		else this.resetView()
	}

	/** Round down when fitting, so the outermost objects stay visible. */
	public showArea(area: SVG.Box, margin = 1) {
		const { width, height } = this.canvas.node.getBoundingClientRect()
		const level = Math.min(width / area.w, height / area.h) * margin
		const zoom = gridZoom(level, this.majorGridSubdivisions, true)
		this.requestedZoom = this.zoomCurrent = zoom
		this.canvas.viewbox(area.cx - width / zoom / 2, area.cy - height / zoom / 2, width / zoom, height / zoom)
		this.movePaper()
	}

	private zoomBy(factor: number, focus: SVG.Point) {
		this.requestedZoom = Math.max(this.zoomMin, Math.min(this.zoomMax, this.requestedZoom * factor))
		this.zoomCurrent = gridZoom(this.requestedZoom, this.majorGridSubdivisions)
		const box = this.canvas.viewbox()
		const { width, height } = this.canvas.node.getBoundingClientRect()
		const ratio = width / box.w / this.zoomCurrent
		this.canvas.viewbox(
			focus.x + (box.x - focus.x) * ratio,
			focus.y + (box.y - focus.y) * ratio,
			width / this.zoomCurrent,
			height / this.zoomCurrent
		)
		this.movePaper()
	}

	public moveComponentsForward(components: CircuitComponent[]) {
		this.reorderComponents(components, oneStepForward)
	}

	public moveComponentsBackward(components: CircuitComponent[]) {
		this.reorderComponents(components, oneStepBackward)
	}

	public componentsToForeground(components: CircuitComponent[]) {
		this.reorderComponents(components, toFront)
	}

	public componentsToBackground(components: CircuitComponent[]) {
		this.reorderComponents(components, toBack)
	}

	/**
	 * Give the component list the order `reorder` returns for `components`, draw the components in that order, and
	 * add an undo step when the order changed. The list is what saves and undo steps keep, so the drawing always
	 * follows it.
	 */
	private reorderComponents(
		components: CircuitComponent[],
		reorder: (items: readonly CircuitComponent[], chosen: ReadonlySet<CircuitComponent>) => CircuitComponent[]
	) {
		const list = MainController.instance.circuitComponents
		const chosen = new Set(components.filter((component) => list.includes(component)))
		if (chosen.size == 0) {
			return
		}
		const next = reorder(list, chosen)
		if (next.every((component, index) => component === list[index])) {
			return
		}
		list.splice(0, list.length, ...next)
		this.drawInListOrder()
		Undo.addState()
	}

	/**
	 * Put the drawings of the components in the canvas in the order of the component list (later ones on top). The
	 * drawings keep the places they hold among the other canvas elements (grid, selection outlines, node handles);
	 * each place gets the drawing that is next in the list, and only drawings that change places move. A drawing
	 * is never placed relative to itself, which took it out of the canvas.
	 */
	private drawInListOrder() {
		const canvasNode = this.canvas.node
		const drawings = MainController.instance.circuitComponents
			.map((component) => component.visualization.node)
			.filter((node) => node.parentNode === canvasNode)
		const drawn = new Set<Node>(drawings)
		const places = Array.from(canvasNode.childNodes).filter((node) => drawn.has(node))
		// a marker before each drawing that changes places, then each marker gets its new drawing
		const markers = places.map((node, index) =>
			node === drawings[index] ? null : canvasNode.insertBefore(document.createComment(""), node)
		)
		markers.forEach((marker, index) => marker?.replaceWith(drawings[index]))
	}

	/**
	 * Pan the view while the left button is held, starting from this press.
	 * Used for Shift + drag or double-click + drag on empty canvas.
	 */
	public startPan(ev: MouseEvent) {
		const matrix = (this.canvas.node as SVGSVGElement).getScreenCTM()
		if (!matrix) {
			return
		}
		const pixelsPerUnit = Math.hypot(matrix.a, matrix.b) || 1
		const startBox = this.canvas.viewbox()
		const startX = ev.clientX
		const startY = ev.clientY
		const canvasNode = this.canvas.node
		const previousCursor = canvasNode.style.cursor
		canvasNode.style.cursor = "grabbing"

		const move = (moveEv: MouseEvent) => {
			const dx = (moveEv.clientX - startX) / pixelsPerUnit
			const dy = (moveEv.clientY - startY) / pixelsPerUnit
			this.canvas.viewbox(startBox.x - dx, startBox.y - dy, startBox.w, startBox.h)
			this.movePaper()
		}
		const end = (upEv: MouseEvent) => {
			if (upEv.button !== 0) {
				return
			}
			window.removeEventListener("mousemove", move)
			window.removeEventListener("mouseup", end)
			canvasNode.style.cursor = previousCursor
		}
		window.addEventListener("mousemove", move)
		window.addEventListener("mouseup", end)
	}

	/** Scroll (including two-finger trackpad gestures) pans; Ctrl/Command + scroll or pinch zooms. */
	private onWheel(event: WheelEvent) {
		event.preventDefault()
		const box = this.canvas.viewbox()
		const bounds = this.canvas.node.getBoundingClientRect()
		const unit =
			event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
			: event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? bounds.height
			: 1
		if (event.ctrlKey || event.metaKey) {
			const focus = CanvasController.eventToPoint(event, false)
			this.zoomBy(Math.exp(-event.deltaY * unit * 0.01), focus)
			return
		} else {
			// Use the screen matrix so panning follows both axes at any canvas zoom.
			const inverse = this.canvas.screenCTM().inverse()
			let dx = event.deltaX * unit
			let dy = event.deltaY * unit
			if (event.shiftKey && dx === 0) [dx, dy] = [dy, 0]
			dx += this.panRemainder.x
			dy += this.panRemainder.y
			this.panRemainder = { x: dx - Math.round(dx), y: dy - Math.round(dy) }
			dx = Math.round(dx)
			dy = Math.round(dy)
			this.canvas.viewbox(
				box.x + inverse.a * dx + inverse.c * dy,
				box.y + inverse.b * dx + inverse.d * dy,
				box.w,
				box.h
			)
		}
		this.movePaper()
	}

	/**
	 * Deactivate the mouse and touch panning feature temporary.
	 *
	 * Removes listeners from the canvas.
	 */
	public deactivatePanning() {
		this.canvas.panZoom({
			panning: false,
			pinchZoom: true,
			wheelZoom: false,
			panButton: 99, // deactivates panning using any mouse button
			oneFingerPan: false,
			zoomFactor: this.zoomFactor,
			zoomMin: this.zoomMin,
			zoomMax: this.zoomMax,
		})
	}

	/**
	 * Activate the mouse and touch panning  feature. The initial state is active. Call this function only, if you
	 * previously called {@link deactivatePanning}.
	 *
	 * Adds listeners to the canvas.
	 */
	public activatePanning() {
		this.canvas.panZoom({
			panning: true,
			pinchZoom: true,
			wheelZoom: false,
			panButton: 2,
			oneFingerPan: false,
			zoomFactor: this.zoomFactor,
			zoomMin: this.zoomMin,
			zoomMax: this.zoomMax,
		})
	}

	/**
	 * Converts a point from an event to the SVG coordinate system.
	 *
	 * @param {PointerEvent|MouseEvent|TouchEvent} event
	 * @param {boolean} snap if the pointer should check if snapping should be done
	 * @returns {SVG.Point}
	 */
	public static eventToPoint(event: PointerEvent | MouseEvent | TouchEvent, snap: boolean = true): SVG.Point {
		//                touchstart/-move             touchend             mouse*
		//               /----------------\    /-----------------------\    /---\
		// clientXY = event.touches?.[0] ?? event.changedTouches?.[0] ?? event;
		let clientXY: SVG.Point
		if (window.TouchEvent && event instanceof TouchEvent) {
			let touch = event.touches.item(0) ?? event.changedTouches.item(0)
			clientXY = new SVG.Point(touch.clientX, touch.clientY)
		} else {
			//@ts-ignore
			clientXY = new SVG.Point(event.clientX, event.clientY)
		}
		const pt = clientXY.transformO(CanvasController.instance.canvas.screenCTM().inverseO())
		return (event instanceof MouseEvent && event.shiftKey) || !snap ?
				pt
			:	SnapController.instance.snapPoint(pt, undefined)
	}

	/** Compute the canvas point under the pointer with the current zoom and pan. */
	public pointerPosition() {
		if (this.lastClientX == null || this.lastClientY == null) return this.lastCanvasPoint
		this.lastCanvasPoint = new SVG.Point(this.lastClientX, this.lastClientY).transformO(
			this.canvas.screenCTM().inverseO()
		)
		return this.lastCanvasPoint
	}

	/** how the grid should be drawn
	 * @param {number} majorSizecm the distance between two major grid lines in cm
	 * @param {int} majorSubdivisions how many minor grid lines are drawn per major grid line (>=1)
	 */
	public changeGrid(majorSizecm: number, majorSubdivisions: number) {
		this.majorGridSubdivisions = majorSubdivisions
		this.majorGridSizecm = majorSizecm
		// Draw both halves at tile boundaries. Nested, translated patterns clipped
		// one half of each grid stroke and left a dark fringe on one side.
		const size = majorSizecm * userUnitsPerCm
		const grid = document.getElementById("gridPattern")
		grid.setAttribute("width", String(size))
		grid.setAttribute("height", String(size))
		const minor = []
		for (let i = 1; i < majorSubdivisions; i++) {
			const offset = (i * size) / majorSubdivisions
			minor.push(`M ${offset} 0 V ${size} M 0 ${offset} H ${size}`)
		}
		grid.children[0].setAttribute("d", minor.join(" "))
		grid.children[1].setAttribute("d", `M 0 0 H ${size} V ${size} H 0 Z`)
		if (gridZoom(this.requestedZoom, majorSubdivisions) !== this.zoomCurrent) {
			this.zoomBy(1, new SVG.Point())
		}
	}

	private onResizeCanvas() {
		const { width, height } = this.canvas.node.getBoundingClientRect()
		if (!width || !height) return
		const { x, y } = this.canvas.viewbox()
		this.canvas.viewbox(x, y, width / this.zoomCurrent, height / this.zoomCurrent)
		this.movePaper()
	}

	private movePaper() {
		const box = this.canvas.viewbox()
		const level = this.zoomCurrent
		// The stroke is inset from the grid. Align the origin as well as the scale
		// so opposite edges have mirrored coverage after a pan or focused zoom.
		box.x = Math.round(box.x * level) / level
		box.y = Math.round(box.y * level) / level
		this.canvas.viewbox(box)
		this.paper.move(box.x, box.y)
		this.xAxis.attr({ x1: box.x, x2: box.x + box.w })
		this.yAxis.attr({ y1: box.y, y2: box.y + box.h })
		applySelectionOutlineZoom(this.canvas.node as SVGSVGElement, level)
		if (this.lastClientX != null) SelectionController.instance.refreshMovePreview()
	}
}
