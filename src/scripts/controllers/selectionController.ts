import * as SVG from "@svgdotjs/svg.js"
import { refreshPinCentering } from "../components/pinCentering"
import {
	MainController,
	AnnotationText,
	PropertyController,
	CanvasController,
	CircuitComponent,
	Undo,
	SnapController,
	Modes,
} from "../internal"
import { selectedBoxWidth, selectionColor } from "../utils/selectionHelper"

export enum SelectionMode {
	RESET,
	ADD,
	SUB,
	/** each given component switches between selected and not selected */
	TOGGLE,
}

/** How a move mode ends other than with the click that places the selection. */
export type MoveModeOptions = {
	anchor?: SVG.Point
	/** Esc or a right-click runs this and adds no undo step, instead of placing the selection (a paste removes its objects). */
	cancel?: () => void
	/** After a left click places the selection, start again. A paste uses this to drop another copy. */
	repeat?: () => void
}

export enum AlignmentMode {
	START = -1,
	CENTER = 0,
	END = 1,
}

export enum DistributionMode {
	CENTER, // equal distance between component centers
	SPACE, // equal spacing between components
}

/**
 * Controller holding selection information and handling selecting/deselecting
 * @class
 */
export class SelectionController {
	private static _instance: SelectionController

	private selectionMode: number
	private selectionStartPosition: SVG.Point
	private selectionRectangle: SVG.Rect
	private currentlyDragging: boolean
	public currentlySelectedComponents: CircuitComponent[] = []
	private selectionEnabled: boolean
	public referenceComponent: CircuitComponent
	private inMoveMode = false
	private moveModeOptions: MoveModeOptions = {}
	private undoMoveTransforms: ((component: CircuitComponent) => void)[] = []
	private pointerOffset = new SVG.Point()
	private selectionAnchorOffset?: SVG.Point
	private snapMoving = true
	private readonly blockDrag = (event: MouseEvent) => {
		if (event.button === 0) event.stopImmediatePropagation()
	}
	// the current press on empty canvas pans the view instead of drawing a selection box
	private panPress = false

	public isInMoveMode(): boolean {
		return this.inMoveMode
	}

	private constructor() {
		this.selectionStartPosition = new SVG.Point()
		this.selectionRectangle = CanvasController.instance.canvas.rect(0, 0).move(0, 0)
		this.selectionRectangle
			.stroke({
				width: selectedBoxWidth,
				color: selectionColor,
				dasharray: "2, 1.5",
			})
			.fill("var(--selection-fill)")
			.id("selectionRectangle")
		this.selectionRectangle.addClass("pointerNone")
		const marquee = this.selectionRectangle.node as SVGElement
		marquee.style.strokeWidth = "var(--selection-width, " + selectedBoxWidth + "px)"
		marquee.style.strokeDasharray = "var(--selection-dash, 2px 1.5px)"
		this.selectionEnabled = true
		this.currentlyDragging = false
		this.selectionMode = SelectionMode.RESET

		this.selectionStart = this.selectionStart.bind(this)
		this.selectionMove = this.selectionMove.bind(this)
		this.selectionEnd = this.selectionEnd.bind(this)
		this.moveModeMove = this.moveModeMove.bind(this)
		this.moveModeFinish = this.moveModeFinish.bind(this)

		CanvasController.instance.canvas.on("mousedown", this.selectionStart)
		CanvasController.instance.canvas.on("touchstart", this.selectionStart)

		CanvasController.instance.canvas.on("mousemove", this.selectionMove)
		CanvasController.instance.canvas.on("touchmove", this.selectionMove)

		CanvasController.instance.canvas.on("mouseup", this.selectionEnd)
		CanvasController.instance.canvas.on("touchend", this.selectionEnd)
		// Finish a marquee even if the pointer crosses into the side pane before release.
		window.addEventListener("mouseup", (event) => {
			if (this.currentlyDragging) this.selectionEnd(event)
		})
	}

	private selectionStart(evt: MouseEvent | TouchEvent) {
		if (this.inMoveMode) {
			return
		}
		if (!this.selectionEnabled || this.currentlyDragging) {
			return
		}

		if (evt instanceof MouseEvent && evt.button !== 0) {
			return
		}

		evt.preventDefault()

		let shift = evt.shiftKey //||evt.detail.shiftKey
		const ctrl = evt.ctrlKey || (MainController.instance.isMac && evt.metaKey)

		// Presses on objects never reach this handler. On empty canvas, Shift never changes the selection: with a
		// mouse, Shift + drag pans, also with Ctrl held. Ctrl + drag draws a box that toggles every component it
		// touches (selected ones are removed, the others added), the same box test a plain drag uses to select.
		this.panPress = false
		if (shift || (evt instanceof MouseEvent && evt.detail >= 2)) {
			this.panPress = true
			if (evt instanceof MouseEvent) {
				CanvasController.instance.startPan(evt)
			}
			return
		}

		this.selectionMode = ctrl ? SelectionMode.TOGGLE : SelectionMode.RESET

		this.currentlyDragging = true
		this.selectionStartPosition = CanvasController.eventToPoint(evt, false)

		CanvasController.instance.canvas.put(this.selectionRectangle) // bring to front
		this.selectionRectangle.move(this.selectionStartPosition.x, this.selectionStartPosition.y)
	}

	private selectionMove(evt: MouseEvent | TouchEvent) {
		if (!this.selectionEnabled || !this.currentlyDragging) {
			return
		}

		if (evt instanceof MouseEvent && evt.button !== 0) {
			return
		}

		if (window.TouchEvent && evt instanceof TouchEvent && evt.touches.length > 1) {
			this.currentlyDragging = false
			this.selectionRectangle.size(0, 0).move(0, 0)
			this.viewSelection(true)
			return
		}
		let pt = CanvasController.eventToPoint(evt, false)
		let dx = pt.x - this.selectionStartPosition.x
		let dy = pt.y - this.selectionStartPosition.y
		let moveX = this.selectionStartPosition.x
		let moveY = this.selectionStartPosition.y
		if (dx < 0) {
			moveX += dx
			dx = -dx
		}
		if (dy < 0) {
			moveY += dy
			dy = -dy
		}
		const zoom = Math.abs(CanvasController.instance.canvas.node.getScreenCTM()?.a || 1)
		const hair = 1 / zoom
		this.selectionRectangle.move(moveX, moveY)
		// A perfectly flat drag still has a stroke, so the marquee stays visible.
		this.selectionRectangle.attr("width", dx === 0 ? hair : dx)
		this.selectionRectangle.attr("height", dy === 0 ? hair : dy)

		this.previewSelection()
	}

	private selectionEnd(evt: MouseEvent | TouchEvent) {
		if (this.inMoveMode) {
			this.moveModeFinish(evt)
			return
		}
		if (this.panPress) {
			// a pan, or a Shift click on empty canvas: the selection stays as it is
			this.panPress = false
			return
		}
		if (CanvasController.instance.draggingFromInput) {
			evt.preventDefault()
			CanvasController.instance.draggingFromInput.focus()
			return
		}

		if (!this.selectionEnabled) {
			return
		}

		if (evt instanceof MouseEvent && evt.button !== 0) {
			return
		}

		if (window.TouchEvent && evt instanceof TouchEvent && evt.touches.length > 0) {
			return
		}
		if (!this.currentlyDragging) return
		this.currentlyDragging = false
		const end = CanvasController.eventToPoint(evt, false)
		const start = this.selectionStartPosition
		this.selectionRectangle.size(0, 0)
		const area = new SVG.Box(
			Math.min(start.x, end.x),
			Math.min(start.y, end.y),
			Math.abs(end.x - start.x),
			Math.abs(end.y - start.y)
		)
		this.updateSelectionWithRectangle(area)
	}

	public static get instance(): SelectionController {
		if (!SelectionController._instance) {
			SelectionController._instance = new SelectionController()
		}
		return SelectionController._instance
	}

	private updateSelectionWithRectangle(selectionBox: SVG.Box) {
		let components = MainController.instance.circuitComponents.filter((comp) =>
			comp.isInsideSelectionRectangle(selectionBox)
		)
		this.selectComponents(components, this.selectionMode)
		if (!this.hasSelection() || this.selectionMode !== SelectionMode.RESET || (!selectionBox.w && !selectionBox.h))
			return
		// A short drag can catch one end of a very long wire. Anchor the paste in
		// the area that was actually boxed, not halfway down the distant wire.
		const bounds = this.getOverallBoundingBox()
		const x = (Math.max(bounds.x, selectionBox.x) + Math.min(bounds.x2, selectionBox.x2)) / 2
		const y = (Math.max(bounds.y, selectionBox.y) + Math.min(bounds.y2, selectionBox.y2)) / 2
		this.selectionAnchorOffset = new SVG.Point(x, y).sub(this.currentlySelectedComponents[0].position)
	}

	private previewSelection() {
		let selectionBox = this.selectionRectangle.bbox()
		if (this.selectionMode == SelectionMode.RESET) {
			for (const component of MainController.instance.circuitComponents) {
				component.viewSelected(component.isInsideSelectionRectangle(selectionBox))
			}
		} else if (this.selectionMode == SelectionMode.ADD) {
			for (const component of MainController.instance.circuitComponents) {
				component.viewSelected(component.isSelected || component.isInsideSelectionRectangle(selectionBox))
			}
		} else if (this.selectionMode == SelectionMode.SUB) {
			for (const component of MainController.instance.circuitComponents) {
				component.viewSelected(component.isSelected && !component.isInsideSelectionRectangle(selectionBox))
			}
		} else if (this.selectionMode == SelectionMode.TOGGLE) {
			for (const component of MainController.instance.circuitComponents) {
				component.viewSelected(component.isSelected != component.isInsideSelectionRectangle(selectionBox))
			}
		}
	}

	public activateSelection() {
		this.selectionEnabled = true
		for (const component of MainController.instance.circuitComponents) {
			component.draggable(true)
		}
	}

	public deactivateSelection() {
		this.escapeMoveMode()
		this.currentlySelectedComponents = []
		this.currentlyDragging = false
		this.selectionAnchorOffset = undefined
		this.selectionEnabled = false
		this.selectionRectangle.attr("width", 0)
		this.selectionRectangle.attr("height", 0)
		this.selectionMode = SelectionMode.RESET
		for (const component of MainController.instance.circuitComponents) {
			component.isSelected = false
			component.isHovered = false
			component.viewSelected(false)
			component.draggable(false)
		}
	}

	public viewSelection(show = true) {
		for (const component of MainController.instance.circuitComponents) {
			component.viewSelected(show && component.isSelected)
		}
	}

	public selectComponents(components: CircuitComponent[], mode: SelectionMode, anchor?: SVG.Point) {
		if (mode == SelectionMode.RESET) {
			for (const component of MainController.instance.circuitComponents) {
				component.isSelected = false
			}
			for (const component of components) {
				component.isSelected = true
			}
		} else if (mode == SelectionMode.ADD) {
			for (const component of components) {
				component.isSelected = true
			}
		} else if (mode == SelectionMode.SUB) {
			for (const component of components) {
				component.isSelected = false
			}
		} else if (mode == SelectionMode.TOGGLE) {
			for (const component of components) {
				component.isSelected = !component.isSelected
			}
		}

		// A host already carries its labels, including when selected inside a group.
		for (const component of MainController.instance.circuitComponents) {
			if (component.annotationOwner?.isSelected) component.isSelected = false
		}
		this.currentlySelectedComponents.splice(0)
		this.currentlySelectedComponents.push(
			...MainController.instance.circuitComponents.filter((comp) => comp.isSelected)
		)
		this.selectionAnchorOffset =
			anchor && this.hasSelection() ? anchor.sub(this.currentlySelectedComponents[0].position) : undefined
		this.viewSelection()

		PropertyController.instance.update()
	}

	public selectAll() {
		this.selectComponents(MainController.instance.circuitComponents, SelectionMode.RESET)
	}

	public forget(component: CircuitComponent) {
		if (component === this.referenceComponent) this.referenceComponent = null
		if (component.isSelected) this.selectionAnchorOffset = undefined
		this.currentlySelectedComponents = this.currentlySelectedComponents.filter((item) => item !== component)
	}

	/** The topmost component under the pointer. `:hover` also matches whatever was drawn first. */
	public componentUnderPointer(): CircuitComponent | undefined {
		const { lastClientX, lastClientY } = CanvasController.instance
		if (lastClientX == null || lastClientY == null) return undefined
		const components = MainController.instance.circuitComponents
		for (const node of document.elementsFromPoint(lastClientX, lastClientY)) {
			if (!(node instanceof Element)) continue
			for (let element: Element | null = node; element; element = element.parentElement) {
				const hit = components.find((component) => component.visualization.node === element)
				if (hit) return hit
			}
		}
		return undefined
	}

	public ensureSelection() {
		if (this.hasSelection()) return true
		const hovered = this.componentUnderPointer()
		if (!hovered) return false
		this.selectComponents([hovered], SelectionMode.RESET)
		return true
	}

	public getOverallBoundingBox(): SVG.Box {
		let bbox: SVG.Box = null
		for (const component of this.currentlySelectedComponents) {
			if (component.isSelected) {
				if (bbox == null) {
					bbox = component.bbox
				} else {
					bbox = bbox.merge(component.bbox)
				}
			}
		}
		return bbox
	}

	/** During placement, transform around the point in the selection held by the pointer. */
	private transformCenter() {
		const first = this.currentlySelectedComponents[0]
		if (this.inMoveMode) return first.position.sub(this.pointerOffset)
		if (this.currentlySelectedComponents.length === 1) return first.position.clone()
		const box = this.getOverallBoundingBox()
		return new SVG.Point(box.cx, box.cy)
	}

	private afterTransform(center: SVG.Point) {
		this.selectionAnchorOffset = undefined
		if (this.inMoveMode) {
			const first = this.currentlySelectedComponents[0]
			this.pointerOffset = first.position.sub(center)
			this.selectionAnchorOffset = center.sub(first.position)
			SnapController.instance.updateSnapPoints(first, false)
			this.refreshMovePreview()
		}
		// Left/Lower and Right/Upper wire controls can switch ends.
		if (this.currentlySelectedComponents.length > 1) PropertyController.instance.update()
	}

	public rotateSelection(angleDeg: number) {
		if (!this.hasSelection()) return
		const center = this.transformCenter()
		if (this.inMoveMode) this.undoMoveTransforms.unshift((component) => component.rotate(-angleDeg))
		for (const component of this.currentlySelectedComponents) {
			const move = component.position.rotate(angleDeg, center, false)
			component.rotate(angleDeg)
			component.moveTo(move)
			component.recalculateSnappingPoints()
		}
		this.afterTransform(center)
	}

	public flipSelection(horizontal: boolean) {
		if (!this.hasSelection()) return
		const center = this.transformCenter()
		if (this.inMoveMode) this.undoMoveTransforms.unshift((component) => component.flip(horizontal))
		for (const component of this.currentlySelectedComponents) {
			const delta = component.position.sub(center)
			component.flip(horizontal)
			component.moveRel(new SVG.Point(horizontal ? 0 : -2 * delta.x, horizontal ? -2 * delta.y : 0))
		}
		this.afterTransform(center)
	}

	/**
	 * move the selection by delta
	 * @param {SVG.Point} delta the amount to move the selection by
	 */
	public moveSelectionRel(delta: SVG.Point) {
		for (const element of this.currentlySelectedComponents) {
			element.moveRel(delta)
		}
	}

	/**
	 * move the center of the selection to the new position
	 * @param position the new position
	 */
	public moveSelectionTo(position: SVG.Point) {
		let overallBBox = this.getOverallBoundingBox()
		let overallCenter = new SVG.Point(overallBBox.cx, overallBBox.cy)
		this.moveSelectionRel(position.sub(overallCenter))
	}

	/** Keep a marquee anchor relative to its first member so it translates with the selection. */
	public selectionAnchor() {
		const first = this.currentlySelectedComponents[0]
		return this.selectionAnchorOffset ? first.position.add(this.selectionAnchorOffset) : this.transformCenter()
	}

	/** Hover shortcuts preserve the exact grab point on a single object. */
	public grabPoint() {
		if (
			this.currentlySelectedComponents.length === 1 &&
			this.componentUnderPointer() === this.currentlySelectedComponents[0]
		) {
			return CanvasController.instance.pointerPosition()
		}
	}

	/** Undoing a rotation can lay text out against different neighbors. Restore the original placement exactly. */
	private rememberMove() {
		const anchor = this.selectionAnchorOffset
		const originals = this.currentlySelectedComponents.map((component) => ({
			component,
			position: component.position.clone(),
		}))
		const text = MainController.instance.circuitComponents
			.filter(
				(box): box is AnnotationText =>
					box instanceof AnnotationText && (box.isSelected || box.annotationOwner.isSelected)
			)
			.map((box) => ({
				box,
				position: box.position.clone(),
				automatic: box.automatic,
				chosen: box.alignmentChosen,
				align: box.textPlacement().align,
			}))
		return () => {
			for (const { component, position } of originals) {
				for (const restore of this.undoMoveTransforms) restore(component)
				component.moveTo(position)
				component.recalculateSnappingPoints()
			}
			refreshPinCentering()
			for (const { box, position, automatic, chosen, align } of text) {
				box.followTo(position)
				box.setHorizontalTextAlign(align)
				box.alignmentChosen = chosen
				box.automatic = automatic
				box.update()
			}
			this.selectionAnchorOffset = anchor
			this.viewSelection()
		}
	}

	public startMoveMode(options: MoveModeOptions = {}) {
		if (!this.hasSelection() || this.inMoveMode) {
			return
		}
		if (MainController.instance.mode == Modes.COMPONENT) {
			MainController.instance.switchMode(Modes.DRAG_PAN)
		}
		this.undoMoveTransforms = []
		this.moveModeOptions = { ...options, cancel: options.cancel ?? this.rememberMove() }
		this.currentlyDragging = false
		this.selectionRectangle.size(0, 0)
		for (const component of this.currentlySelectedComponents) {
			;(component as { resizable?: (enable: boolean) => void }).resizable?.(false)
		}
		const canvas = CanvasController.instance.canvas
		canvas.node.addEventListener("mousedown", this.blockDrag, true)
		canvas.on("mousemove", this.moveModeMove)
		canvas.on("touchmove", this.moveModeMove)
		SnapController.instance.updateSnapPoints(this.currentlySelectedComponents[0], false)
		const first = this.currentlySelectedComponents[0]
		const grab = options.anchor ? undefined : this.grabPoint()
		const anchor = options.anchor ?? grab ?? this.selectionAnchor()
		this.pointerOffset = first.position.sub(anchor)
		this.inMoveMode = true
		this.snapMoving = true
		if (options.anchor) this.selectionAnchorOffset = anchor.sub(first.position)
		if (!grab) this.refreshMovePreview()
	}

	public stopMoveMode(trackState = true) {
		if (!this.inMoveMode) {
			return
		}
		this.moveModeOptions = {}
		this.inMoveMode = false
		const canvas = CanvasController.instance.canvas
		canvas.node.removeEventListener("mousedown", this.blockDrag, true)
		canvas.off("mousemove", this.moveModeMove)
		canvas.off("touchmove", this.moveModeMove)
		SnapController.instance.showSnapPoints(false)
		this.viewSelection(true)
		for (const component of this.currentlySelectedComponents) {
			component.recalculateSnappingPoints()
		}
		if (trackState) {
			Undo.addState(true)
		}
	}

	public escapeMoveMode() {
		if (!this.inMoveMode) return
		const cancel = this.moveModeOptions.cancel
		this.stopMoveMode(false)
		cancel?.()
	}

	/** A trackpad can pan the drawing under a stationary pointer. */
	public refreshMovePreview() {
		if (!this.inMoveMode) return
		this.snapAndMoveSelectionTo(CanvasController.instance.pointerPosition(), this.snapMoving)
		SnapController.instance.recalculateAdditionalSnapPoints()
	}

	private moveModeMove(evt: MouseEvent | TouchEvent) {
		if (!this.inMoveMode) {
			return
		}
		this.snapMoving = !evt.shiftKey
		this.snapAndMoveSelectionTo(CanvasController.eventToPoint(evt, false), this.snapMoving)
		SnapController.instance.showSnapPoints(this.snapMoving)
		SnapController.instance.recalculateAdditionalSnapPoints()
	}

	private moveModeFinish(evt: MouseEvent | TouchEvent) {
		if (window.TouchEvent && evt instanceof TouchEvent && evt.touches.length > 0) {
			return
		}
		if (evt instanceof MouseEvent && evt.button === 2) {
			this.escapeMoveMode()
			return
		}
		if (evt instanceof MouseEvent && evt.button !== 0) {
			return
		}
		this.snapAndMoveSelectionTo(CanvasController.eventToPoint(evt, false), !evt.shiftKey)
		const repeat = this.moveModeOptions.repeat
		this.stopMoveMode(true)
		repeat?.()
	}

	private snapAndMoveSelectionTo(pt: SVG.Point, snap: boolean) {
		const component = this.currentlySelectedComponents[0]
		if (!component) return
		let target = pt.add(this.pointerOffset)
		if (snap) {
			target = SnapController.instance.snapPoint(target, component)
		}
		this.moveSelectionRel(target.sub(component.position))
	}

	public removeSelection() {
		if (this.inMoveMode) {
			const pasting = !!this.moveModeOptions.repeat
			this.escapeMoveMode()
			if (pasting) return
		}
		for (const component of this.currentlySelectedComponents) {
			MainController.instance.removeComponent(component)
		}

		this.currentlySelectedComponents = []
		PropertyController.instance.update()
	}

	/**
	 * checks if anything is selected
	 */
	public hasSelection() {
		return this.currentlySelectedComponents.length > 0
	}

	public setReference(component: CircuitComponent) {
		if (component == this.referenceComponent) {
			component.isSelected = false
			component.isSelected = true
			component.viewSelected(true)
		} else {
			component.setAsSelectionReference()
			this.referenceComponent = component
		}
	}

	public alignSelection(mode: AlignmentMode, horizontal: boolean) {
		this.selectionAnchorOffset = undefined
		let selectionBBox = this.getOverallBoundingBox()
		let selectionCenter = new SVG.Point(selectionBBox.cx, selectionBBox.cy)
		let halfSelectionSize = new SVG.Point(selectionBBox.w / 2, selectionBBox.h / 2)
		let direction = horizontal ? new SVG.Point(1, 0) : new SVG.Point(0, 1)
		let referencePosition: SVG.Point
		if (this.referenceComponent) {
			let elementBBox = this.referenceComponent.bbox
			let elementHalfSize = new SVG.Point(elementBBox.w / 2, elementBBox.h / 2)
			referencePosition = new SVG.Point(elementBBox.cx, elementBBox.cy).add(
				elementHalfSize.mul(direction).mul(mode)
			)
		} else {
			referencePosition = selectionCenter.add(halfSelectionSize.mul(direction).mul(mode))
		}
		for (const element of this.currentlySelectedComponents) {
			let elementBBox = element.bbox
			let elementHalfSize = new SVG.Point(elementBBox.w / 2, elementBBox.h / 2)
			let elementReferencePoint = new SVG.Point(elementBBox.cx, elementBBox.cy).add(
				elementHalfSize.mul(direction).mul(mode)
			)
			let delta = referencePosition.sub(elementReferencePoint).mul(direction)
			element.moveRel(delta)
			if (element instanceof AnnotationText) element.alignGlyphsTo(horizontal, mode)
		}
		Undo.addState(true)
	}

	public distributeSelection(mode: DistributionMode, horizontal: boolean) {
		this.selectionAnchorOffset = undefined
		if (this.currentlySelectedComponents.length < 2) {
			return
		}
		let direction = horizontal ? new SVG.Point(1, 0) : new SVG.Point(0, 1)

		let refPos: SVG.Point
		let bboxes = this.currentlySelectedComponents.map((c) => {
			let bbox = c.bbox
			if (c == this.referenceComponent) {
				refPos = c.position
			}
			return { box: bbox, component: c }
		})

		bboxes.sort((a, b) => {
			let diff = new SVG.Point(a.box.cx - b.box.cx, a.box.cy - b.box.cy)
			return horizontal ? diff.x : diff.y
		})

		let shouldUndo = false
		let zeroVector = new SVG.Point()

		if (mode == DistributionMode.CENTER) {
			let totalSpace = new SVG.Point(
				bboxes.at(-1).box.cx - bboxes[0].box.cx,
				bboxes.at(-1).box.cy - bboxes[0].box.cy
			)
			const start = new SVG.Point(bboxes[0].box.cx, bboxes[0].box.cy)
			const increment = totalSpace.div(this.currentlySelectedComponents.length - 1)
			for (let index = 1; index < bboxes.length - 1; index++) {
				const bbox = bboxes[index]
				const newPosDiff = start
					.add(increment.mul(index))
					.sub(new SVG.Point(bbox.box.cx, bbox.box.cy))
					.mul(direction)
				if (!shouldUndo && !newPosDiff.eq(zeroVector)) {
					shouldUndo = true
				}
				bbox.component.moveRel(newPosDiff)
			}
		} else {
			let selectionBBox = this.getOverallBoundingBox()
			let availableSpacing = new SVG.Point(selectionBBox.w, selectionBBox.h)
			bboxes.forEach((value) => {
				availableSpacing.x -= value.box.w
				availableSpacing.y -= value.box.h
			})
			availableSpacing.x = availableSpacing.x < 0 ? 0 : availableSpacing.x
			availableSpacing.y = availableSpacing.y < 0 ? 0 : availableSpacing.y
			availableSpacing = availableSpacing.div(this.currentlySelectedComponents.length - 1)
			let lastPos = new SVG.Point(bboxes[0].box.x2, bboxes[0].box.y2)
			for (let index = 1; index < bboxes.length; index++) {
				const bbox = bboxes[index]
				lastPos = lastPos.add(availableSpacing).add(new SVG.Point(bbox.box.w, bbox.box.h))
				const newPosDiff = lastPos.sub(new SVG.Point(bbox.box.x2, bbox.box.y2)).mul(direction)
				if (!shouldUndo && !newPosDiff.eq(zeroVector)) {
					shouldUndo = true
				}
				bbox.component.moveRel(newPosDiff)
			}
		}
		if (refPos) {
			let refResetDiff = refPos.sub(this.referenceComponent.position)
			for (const element of this.currentlySelectedComponents) {
				element.moveRel(refResetDiff)
			}
			if (!shouldUndo && !refResetDiff.eq(zeroVector)) {
				shouldUndo = true
			}
		}
		if (shouldUndo) {
			Undo.addState(true)
		}
	}
}
