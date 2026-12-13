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
import { defaultView, defaultZoom } from "../utils/defaultView"
import { applySelectionOutlineZoom } from "../utils/selectionHelper"
import { oneStepBackward, oneStepForward, toBack, toFront } from "../utils/drawOrder"

type PanningEventDetail = {
	box: SVG.Box
	event: MouseEvent
}

type WheelZoomEventDetail = {
	level: number
	focus: SVG.Point
}

type PinchZoomEventDetail = {
	box: SVG.Box
	focus: SVG.Point
}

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

	/**
	 * Needed for window size changes to reconstruct the old zoom level.
	 */
	private canvasBounds: DOMRect | null = null

	private invScreenCTM: SVG.Matrix | null = null

	/** zoom parameters; small zoomFactor for more granular control
	 */
	private zoomFactor = 0.1
	private zoomMin = 0.25
	private zoomMax = 10
	private zoomCurrent = defaultZoom
	public get currentZoom() {
		return this.zoomCurrent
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
				} else {
					//move canvas
					let currentViewBox = this.canvas.viewbox()
					let newPos = new SVG.Point(currentViewBox.x, currentViewBox.y).add(
						direction.mul(panFactor / this.zoomCurrent)
					)
					// this.canvas.zoom(this.zoomCurrent,newPos)
					this.canvas.viewbox(newPos.x, newPos.y, currentViewBox.w, currentViewBox.h)
					this.movePaper({ detail: {} } as CustomEvent)
				}
			}
		})

		this.onResizeCanvas()
		this.resetView()

		// observe page size change
		new ResizeObserver(this.onResizeCanvas.bind(this)).observe(this.canvas.node)

		// init pan & zoom
		this.activatePanning()
		this.canvas.node.addEventListener("wheel", (event) => this.onWheel(event), { passive: false })

		// Drag picture with mouse
		canvas.on("panning", this.movePaper, this, { passive: false })

		// Touchscreen pinch zoom updates the grid separately from trackpad wheel events.
		canvas.on("zoom", this.movePaper, this, { passive: true })

		this.canvas.node.addEventListener(
			"pointermove",
			(evt: PointerEvent) => {
				this.lastClientX = evt.clientX
				this.lastClientY = evt.clientY
				this.lastCanvasPoint = CanvasController.eventToPoint(evt, false)
			},
			true
		)
		canvas.on("mousemove", (evt: MouseEvent) => {
			this.lastClientX = evt.clientX
			this.lastClientY = evt.clientY
			this.lastCanvasPoint = CanvasController.eventToPoint(evt, false)
		})
		canvas.on("touchmove", (evt: TouchEvent) => {
			this.lastCanvasPoint = CanvasController.eventToPoint(evt, false)
		})

		const oldViewBoxFunction = this.canvas.viewbox
		this.canvas.viewbox = (...args) => {
			if (arguments.length > 0) this.invScreenCTM = null
			return oldViewBoxFunction.apply(this.canvas, args)
		}

		const oldZoomFunction = this.canvas.zoom
		this.canvas.zoom = (...args) => {
			if (arguments.length > 0) this.invScreenCTM = null
			return oldZoomFunction.apply(this.canvas, args)
		}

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
			this.canvas.zoom(settings.viewZoom, new SVG.Point())
			this.zoomCurrent = settings.viewZoom
			this.onResizeCanvas()
		}
	}

	public resetView() {
		const bounds = this.canvas.node.getBoundingClientRect()
		if (bounds.width < 1 || bounds.height < 1) return
		const view = defaultView(bounds.width, bounds.height)
		this.zoomCurrent = view.zoom
		this.canvas.viewbox(view.x, view.y, view.width, view.height)
		// onResizeCanvas derives zoom from the previous bounds, so record the size this view was built for.
		this.canvasBounds = bounds
		this.onResizeCanvas()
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

		if (bbox) {
			let canvasBox = this.canvas.viewbox()
			let zoomFactor = Math.min(canvasBox.w / bbox.w, canvasBox.h / bbox.h) * 0.98 // sligtly more zoomed out
			if (zoomFactor * this.zoomCurrent > this.zoomMax) {
				zoomFactor = this.zoomMax / this.zoomCurrent
			} else if (zoomFactor * this.zoomCurrent < this.zoomMin) {
				zoomFactor = this.zoomMin / this.zoomCurrent
			}
			let newSize = new SVG.Point(canvasBox.w, canvasBox.h).mul(zoomFactor)
			canvasBox = new SVG.Box(bbox.cx - newSize.x / 2, bbox.cy - newSize.y / 2, newSize.x, newSize.y)
			this.canvas.viewbox(canvasBox)
			this.zoomCurrent *= zoomFactor
			this.canvas.zoom(this.zoomCurrent, new SVG.Point(bbox.cx, bbox.cy))
			this.onResizeCanvas()
		} else {
			this.resetView()
		}
	}

	/**
	 * Center `area` (canvas units) and zoom so it just fits the canvas, within the zoom limits. Use it to
	 * show the part of the drawing the sender had on screen, on a canvas of any size.
	 */
	public showArea(area: SVG.Box) {
		const canvasBox = this.canvas.viewbox()
		let zoomFactor = Math.min(canvasBox.w / area.w, canvasBox.h / area.h)
		if (zoomFactor * this.zoomCurrent > this.zoomMax) {
			zoomFactor = this.zoomMax / this.zoomCurrent
		} else if (zoomFactor * this.zoomCurrent < this.zoomMin) {
			zoomFactor = this.zoomMin / this.zoomCurrent
		}
		const center = new SVG.Point(area.cx, area.cy)
		this.canvas.viewbox(
			new SVG.Box(center.x - canvasBox.w / 2, center.y - canvasBox.h / 2, canvasBox.w, canvasBox.h)
		)
		this.zoomCurrent *= zoomFactor
		this.canvas.zoom(this.zoomCurrent, center)
		this.onResizeCanvas()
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
			this.movePaper({ detail: {} } as CustomEvent)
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
			const level = Math.max(
				this.zoomMin,
				Math.min(this.zoomMax, this.canvas.zoom() * Math.exp(-event.deltaY * unit * 0.01))
			)
			this.canvas.zoom(level, focus)
			this.zoomCurrent = level
		} else {
			// Use the screen matrix so panning follows both axes at any canvas zoom.
			const inverse = this.canvas.screenCTM().inverse()
			let dx = event.deltaX * unit
			let dy = event.deltaY * unit
			if (event.shiftKey && dx === 0) [dx, dy] = [dy, 0]
			this.canvas.viewbox(
				box.x + inverse.a * dx + inverse.c * dy,
				box.y + inverse.b * dx + inverse.d * dy,
				box.w,
				box.h
			)
		}
		this.movePaper({ detail: {} } as CustomEvent)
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
		if (!CanvasController.instance.invScreenCTM) {
			CanvasController.instance.invScreenCTM = CanvasController.instance.canvas.screenCTM().inverseO()
		}
		let pt = new SVG.Point(clientXY.x, clientXY.y).transformO(CanvasController.instance.invScreenCTM)
		return (event instanceof MouseEvent && event.shiftKey) || !snap ?
				pt
			:	SnapController.instance.snapPoint(pt, undefined)
	}

	/** how the grid should be drawn
	 * @param {number} majorSizecm the distance between two major grid lines in cm
	 * @param {int} majorSubdivisions how many minor grid lines are drawn per major grid line (>=1)
	 */
	public changeGrid(majorSizecm: number, majorSubdivisions: number) {
		this.majorGridSubdivisions = majorSubdivisions
		this.majorGridSizecm = majorSizecm
		let minorGridDistance = majorSizecm / majorSubdivisions
		const snapDistanceNum = new SVG.Number(minorGridDistance, "cm").toString()
		const snapDistancePx = new SVG.Number(minorGridDistance, "cm").convertToUnit("px").value
		const majorDistanceNum = new SVG.Number(majorSizecm, "cm").toString()
		const majorDistancePx = new SVG.Number(majorSizecm, "cm").convertToUnit("px").value

		// change small grid
		const minorGrid = document.getElementById("smallGridPattern")
		minorGrid.setAttribute("width", snapDistanceNum)
		minorGrid.setAttribute("height", snapDistanceNum)
		minorGrid.children[0]?.setAttribute("d", `M ${snapDistancePx} 0 L 0 0 0 ${snapDistancePx}`)

		// change large grid
		const majorGrid = document.getElementById("gridPattern")
		majorGrid.setAttribute("width", majorDistanceNum)
		majorGrid.setAttribute("height", majorDistanceNum)
		majorGrid.children[0]?.setAttribute("width", majorDistanceNum)
		majorGrid.children[0]?.setAttribute("height", majorDistanceNum)
		majorGrid.children[1]?.setAttribute("d", `M ${majorDistancePx} 0 L 0 0 0 ${majorDistancePx}`)
	}

	/**
	 * Called if the window/page is resized.
	 *
	 * Corrects the canvas viewBox. Also calls `#movePaper` to fix the axis.
	 */
	private onResizeCanvas() {
		const newCanvasBounds = this.canvas.node.getBoundingClientRect()
		/** @type {SVG.Box} */
		const oldViewbox: SVG.Box = this.canvas.viewbox() || new SVG.Box()
		const zoom =
			!this.canvasBounds ? 1 : (
				Math.max(
					0.25,
					Math.min(
						10,
						this.canvasBounds.width / oldViewbox.width,
						this.canvasBounds.height / oldViewbox.height
					)
				)
			)

		const newViewbox = new SVG.Box(
			oldViewbox.x,
			oldViewbox.y,
			newCanvasBounds.width / zoom,
			newCanvasBounds.height / zoom
		)
		this.canvas.viewbox(newViewbox)

		let customEvent = new CustomEvent<PanningEventDetail>("", {
			detail: {
				box: newViewbox,
				event: null,
			},
		})
		this.movePaper(customEvent) // fixes axis

		this.canvasBounds = newCanvasBounds
	}

	/**
	 * Move paper/grid and axis on zoom/pan.
	 */
	private movePaper(
		evt: CustomEvent<PanningEventDetail> | CustomEvent<WheelZoomEventDetail> | CustomEvent<PinchZoomEventDetail>
	) {
		let level: number | null = null
		if (evt.detail instanceof Object && "level" in evt.detail) {
			this.zoomCurrent = evt.detail.level
			// the wheel zoom event comes before the view box changes, so the level is the only current value
			level = evt.detail.level
		}
		let box: SVG.Box = this.canvas.viewbox()
		this.paper.move(box.x, box.y)
		this.xAxis.attr({ x1: box.x, x2: box.x2 })
		this.yAxis.attr({ y1: box.y, y2: box.y2 })

		if (level === null) {
			const bounds = this.canvas.node.getBoundingClientRect()
			level = Math.min(bounds.width / box.width, bounds.height / box.height)
		}
		applySelectionOutlineZoom(this.canvas.node as SVGSVGElement, level)
	}
}
