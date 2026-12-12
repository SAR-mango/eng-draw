import * as SVG from "@svgdotjs/svg.js"
import {
	CanvasController,
	CircuitComponent,
	MainController,
	SelectionController,
	SelectionMode,
	SnapController,
	Undo,
} from "../internal"
import { ConnectedNodeDragSession } from "./connectedNodeDrag"
import { hideAnnotationLeader, showAnnotationLeader } from "../components/annotationHooks"

export type DragCallbacks = {
	dragStart?(pos: SVG.Point, ev?: MouseEvent | TouchEvent): void
	dragMove?(pos: SVG.Point, ev?: MouseEvent | TouchEvent): void
	dragEnd?(): boolean //return true if an Undo state can be added
}

type DragHandler = {
	el: SVG.Element
	box: SVG.Box
	lastClick: SVG.Point
	drag(event: Event): void
	startDrag(event: Event): void
	endDrag(event: Event): void
	move(x: number, y: number): SVG.Element
	init(enabled: boolean): void
}

type DragMoveEventDetail = {
	box: SVG.Box
	event: MouseEvent | TouchEvent
	handler: DragHandler
}

type DragEvent = CustomEvent<DragMoveEventDetail>

function getHighestParentGroup(component: CircuitComponent) {
	let parent: CircuitComponent = component
	while (parent.parentGroup) {
		parent = parent.parentGroup
	}
	return parent
}

let currentlyDragging: CircuitComponent = null

function ctrlHeld(ev: MouseEvent | TouchEvent | undefined): boolean {
	if (!ev) {
		return false
	}
	return ev.ctrlKey || (MainController.instance.isMac && ev.metaKey)
}

/**
 * A press on a component that ended without movement. Shift leaves the selection as it is (Shift is for
 * dragging without snapping). Ctrl/⌘ adds the component to the selection or removes it. A plain click selects
 * the component alone, or makes it the align/distribute reference when it is part of a larger selection.
 */
function clickComponent(component: CircuitComponent, ev: MouseEvent | TouchEvent) {
	if (ev.shiftKey) {
		return
	}
	const selection = SelectionController.instance
	if (ctrlHeld(ev)) {
		selection.selectComponents([component], component.isSelected ? SelectionMode.SUB : SelectionMode.ADD)
	} else if (
		selection.currentlySelectedComponents.includes(component) &&
		selection.currentlySelectedComponents.length > 1
	) {
		selection.setReference(component)
	} else {
		selection.selectComponents([component], SelectionMode.RESET)
	}
}

function movingRoots(component: CircuitComponent): CircuitComponent[] {
	const root = getHighestParentGroup(component)
	if (!root.isSelected) {
		return [root]
	}
	const moving: CircuitComponent[] = []
	const seen = new Set<CircuitComponent>()
	for (const selected of SelectionController.instance.currentlySelectedComponents) {
		const parent = getHighestParentGroup(selected)
		if (seen.has(parent)) {
			continue
		}
		seen.add(parent)
		moving.push(parent)
	}
	if (!seen.has(root)) {
		moving.push(root)
	}
	return moving
}

function moveDraggedObject(
	component: CircuitComponent,
	destination: SVG.Point,
	dragConnectedNodes: boolean,
	session: ConnectedNodeDragSession | null
) {
	const delta = destination.sub(component.position)
	const parent = getHighestParentGroup(component)
	if (parent.isSelected) {
		SelectionController.instance.moveSelectionRel(delta)
	} else {
		parent.moveTo(destination.add(parent.position.sub(component.position)))
	}
	if (dragConnectedNodes) {
		session?.move(delta)
	}
	SnapController.instance.recalculateAdditionalSnapPoints()
}

/** svg.draggable ends on any mouseup; ignore non-left so canvas pan can run mid-drag. */
function ignoreNonPrimaryMouseUp(element: SVG.Element) {
	const handler = element.remember("_draggable") as { endDrag: (ev: Event) => void; _primaryMouseUpPatched?: boolean }
	if (!handler || handler._primaryMouseUpPatched) {
		return
	}
	const originalEndDrag = handler.endDrag.bind(handler)
	handler.endDrag = (ev: Event) => {
		if (ev instanceof MouseEvent && ev.button !== 0) {
			return
		}
		originalEndDrag(ev)
	}
	handler._primaryMouseUpPatched = true
}

export class SnapDragHandler {
	private componentReference: CircuitComponent
	private element: SVG.Element

	private startedDragging = false
	private didDrag = false
	private connectedNodeDrag: ConnectedNodeDragSession | null = null

	constructor(componentReference: CircuitComponent, element: SVG.Element) {
		this.componentReference = componentReference
		this.element = element
		this.element.remember("_snapDragHandler", this)
		this.element.draggable(true)
		ignoreNonPrimaryMouseUp(this.element)

		this.element.on("dragstart", this.dragStart, this, { passive: true })
		this.element.on("dragmove.namespace", this.dragMove, this)
		this.element.on("dragend", this.dragEnd, this, { passive: true })
		this.element.on("dblclick", this.onDoubleClick, this)
		this.element.on("mouseenter", (ev) => {
			getHighestParentGroup(this.componentReference).isHovered =
				currentlyDragging ? this.componentReference == currentlyDragging : true
		})
		this.element.on("mouseleave", (ev) => {
			getHighestParentGroup(this.componentReference).isHovered = this.didDrag
		})
	}

	private onDoubleClick(ev: Event) {
		ev.preventDefault()
		ev.stopPropagation()
		this.componentReference.beginTextEdit(ev as MouseEvent)
	}

	static snapDrag(
		componentReference: CircuitComponent,
		enable: boolean,
		element: SVG.Element = componentReference.visualization
	): SnapDragHandler | null {
		let snapDragHandler: SnapDragHandler | null =
			element.remember("_snapDragHandler") ?? (enable ? new SnapDragHandler(componentReference, element) : null)
		if (enable === false && snapDragHandler) {
			// enable === false --> not undefined
			// if the snapDragHandler gets removed while currently moving, this means that the component placement is cancelled, i.e. no state should be added
			if (snapDragHandler.startedDragging) {
				snapDragHandler.dragEnd(null, false)
			}
			snapDragHandler.removeHandler()
			return null
		}
		return snapDragHandler
	}

	removeHandler() {
		this.element.off("dragstart", this.dragStart)
		this.element.off("dragmove.namespace", this.dragMove)
		this.element.off("dragend", this.dragEnd)
		this.element.off("dblclick", this.onDoubleClick)
		this.element.off("mouseenter")
		this.element.off("mouseleave")
		this.element.draggable(false)
		this.element.forget("_snapDragHandler")
		this.element.forget("_draggable")
	}

	private dragOffset: SVG.Point
	private dragStart(ev: DragEvent) {
		this.startedDragging = true
		currentlyDragging = this.componentReference
		this.element.node.classList.add("dragging")
		this.element.parent().node.classList.add("dragging")
		this.dragOffset = this.componentReference.position.sub(CanvasController.eventToPoint(ev.detail.event, false))

		SnapController.instance.updateSnapPoints(getHighestParentGroup(this.componentReference), false)
		this.connectedNodeDrag = ConnectedNodeDragSession.capture(movingRoots(this.componentReference))
	}
	private dragMove(ev: DragEvent) {
		this.didDrag = true
		ev.preventDefault()

		const draggedPoint = CanvasController.eventToPoint(ev.detail.event, false).add(this.dragOffset)

		// calculate where the selection/component should be placed
		let shiftKey = ev.detail.event.shiftKey
		const ctrl = ctrlHeld(ev.detail.event)
		SnapController.instance.excludeFixedSnapComponents(ctrl ? (this.connectedNodeDrag?.followers ?? null) : null)
		let destination =
			shiftKey ? draggedPoint : SnapController.instance.snapPoint(draggedPoint, this.componentReference)

		SnapController.instance.showSnapPoints(!shiftKey)

		moveDraggedObject(this.componentReference, destination, ctrl, this.connectedNodeDrag)
		showAnnotationLeader(this.componentReference)
	}
	private dragEnd(ev: DragEvent, trackState = true) {
		if (!this.startedDragging) {
			return
		}
		currentlyDragging = null
		this.connectedNodeDrag = null
		hideAnnotationLeader(this.componentReference)

		let parent: CircuitComponent = getHighestParentGroup(this.componentReference)

		// didn't move at all -> essentially clicked the component --> change the selection below; no Undo state
		const clicked = !this.didDrag
		if (clicked) {
			trackState = false
		}

		// reset drag states
		this.didDrag = false
		this.startedDragging = false
		this.element.node.classList.remove("dragging")
		this.element.parent()?.node.classList.remove("dragging")
		SnapController.instance.showSnapPoints(false)
		SnapController.instance.excludeFixedSnapComponents(null)

		// no event when the handler is removed during a drag
		const pointerEvent = ev?.detail?.event
		if (window.TouchEvent && pointerEvent instanceof TouchEvent) {
			const clientXY = pointerEvent.touches?.[0] ?? pointerEvent.changedTouches?.[0]
			const contextMenuEvent = new PointerEvent("contextmenu", {
				clientX: clientXY.clientX,
				clientY: clientXY.clientY,
			})
			Promise.resolve().then(() => this.element.node.dispatchEvent(contextMenuEvent))
		}

		// only recalculate snapping points after movement is done! (since they are part of the movement which would lead to eratic behaviour)
		if (parent.isSelected) {
			for (const component of SelectionController.instance.currentlySelectedComponents) {
				component.recalculateSnappingPoints()
			}
		} else {
			parent.recalculateSnappingPoints()
		}

		if (trackState) {
			Undo.addState(true)
		}
		// change the selection last: it can remove the pressed element and this handler with it
		if (clicked && pointerEvent) {
			clickComponent(parent, pointerEvent)
		}
	}
}

export class AdjustDragHandler {
	private dragCallbacks?: DragCallbacks
	private element: SVG.Element
	private componentReference: CircuitComponent

	private startedDragging = false
	private didDrag = false
	private moveWholeComponent = false
	private dragOffset: SVG.Point
	private connectedNodeDrag: ConnectedNodeDragSession | null = null

	constructor(componentReference: CircuitComponent, element: SVG.Element, callbacks: DragCallbacks) {
		this.element = element
		this.componentReference = componentReference
		this.dragCallbacks = callbacks
		this.element.remember("_adjustDragHandler", this)
		this.element.draggable(true)
		ignoreNonPrimaryMouseUp(this.element)

		this.element.on("dragstart", this.dragStart, this, { passive: true })
		this.element.on("dragmove.namespace", this.dragMove, this)
		this.element.on("dragend", this.dragEnd, this, { passive: true })
		this.element.on("dblclick", this.onDoubleClick, this)
		this.element.on("mouseenter", (ev) => {
			this.componentReference.isHovered = currentlyDragging ? this.componentReference == currentlyDragging : true
		})
		this.element.on("mouseleave", (ev) => {
			this.componentReference.isHovered = this.didDrag
		})
	}

	private onDoubleClick(ev: Event) {
		ev.preventDefault()
		ev.stopPropagation()
		this.componentReference.beginTextEdit(ev as MouseEvent)
	}

	static snapDrag(
		componentReference: CircuitComponent,
		element: SVG.Element,
		enable: boolean,
		callbacks: DragCallbacks = {}
	): AdjustDragHandler | null {
		let adjustDragHandler: AdjustDragHandler | null =
			element.remember("_adjustDragHandler") ??
			(enable ? new AdjustDragHandler(componentReference, element, callbacks) : null)
		if (enable === false && adjustDragHandler) {
			// enable === false --> not undefined
			// if the snapDragHandler gets removed while currently moving, this means that the component placement is cancelled, i.e. no state should be added
			if (adjustDragHandler.startedDragging) {
				adjustDragHandler.dragEnd(null, false)
			}
			adjustDragHandler.removeHandler()
			return null
		}
		return adjustDragHandler
	}

	/**
	 * Remove the handler and deactivate `draggable` feature.
	 */
	private removeHandler() {
		this.element.off("dragstart", this.dragStart)
		this.element.off("dragmove.namespace", this.dragMove)
		this.element.off("dragend", this.dragEnd)
		this.element.off("dblclick", this.onDoubleClick)
		this.element.off("mouseenter")
		this.element.off("mouseleave")
		this.element.draggable(false)
		this.element.forget("_adjustDragHandler")
		this.element.forget("_draggable")
	}

	//- listener -------------------------------------------------------------------------------------------------------

	/**
	 * Listener for the "dragstart" event. Changes the cursor symbol using the class "dragging".
	 * @param {DragEvent} event
	 */
	dragStart(event: DragEvent) {
		this.startedDragging = true
		currentlyDragging = this.componentReference
		this.element.node.classList.add("dragging")
		this.element.parent().node.classList.add("dragging")
		const click = CanvasController.eventToPoint(event.detail.event, false)
		this.moveWholeComponent =
			this.componentReference.isSelected && this.componentReference.pointerHitsMultipleAdjustmentHandles(click)
		this.connectedNodeDrag = null
		if (this.moveWholeComponent) {
			this.dragOffset = this.componentReference.position.sub(click)
			SnapController.instance.updateSnapPoints(getHighestParentGroup(this.componentReference), false)
			this.connectedNodeDrag = ConnectedNodeDragSession.capture(movingRoots(this.componentReference))
			return
		}
		SnapController.instance.updateSnapPoints(this.componentReference, true)
		if (this.dragCallbacks && this.dragCallbacks.dragStart) {
			const draggedPoint = new SVG.Point(event.detail.box.cx, event.detail.box.cy)
			let shiftKey = event.detail.event.shiftKey
			let destination =
				shiftKey ? draggedPoint : SnapController.instance.snapPoint(draggedPoint, this.componentReference)
			this.dragCallbacks.dragStart(destination, event.detail.event)
			SnapController.instance.recalculateAdditionalSnapPoints()
		}
	}

	/**
	 * Handler for the dragging event. Alters the default behavior to enable snapping to grid and to other components.
	 *
	 * @private
	 * @param {DragEvent} event - the dragging event.
	 */
	dragMove(event: DragEvent) {
		event.preventDefault()

		if (window.TouchEvent && event.detail.event instanceof TouchEvent && event.detail.event.touches.length > 1) {
			this.didDrag = true
			this.dragEnd(event, true)
			return
		}

		this.didDrag = true

		if (this.moveWholeComponent) {
			const draggedPoint = CanvasController.eventToPoint(event.detail.event, false).add(this.dragOffset)
			let shiftKey = event.detail.event.shiftKey
			const ctrl = ctrlHeld(event.detail.event)
			SnapController.instance.excludeFixedSnapComponents(
				ctrl ? (this.connectedNodeDrag?.followers ?? null) : null
			)
			let destination =
				shiftKey ? draggedPoint : SnapController.instance.snapPoint(draggedPoint, this.componentReference)
			SnapController.instance.showSnapPoints(!shiftKey)
			moveDraggedObject(this.componentReference, destination, ctrl, this.connectedNodeDrag)
			return
		}

		const draggedPoint = new SVG.Point(event.detail.box.cx, event.detail.box.cy)

		let shiftKey = event.detail.event.shiftKey
		let destination =
			shiftKey ? draggedPoint : SnapController.instance.snapPoint(draggedPoint, this.componentReference)

		SnapController.instance.showSnapPoints(!shiftKey)

		if (this.dragCallbacks && this.dragCallbacks.dragMove) {
			this.dragCallbacks.dragMove(destination, event.detail.event)
		}
		showAnnotationLeader(this.componentReference)
		SnapController.instance.recalculateAdditionalSnapPoints()
	}

	/**
	 * Listener for the "dragend" event. Undo the cursor change from {@link "#dragStart"}.
	 * @param {DragEvent} event
	 */
	dragEnd(event: DragEvent, trackState = true) {
		if (!this.startedDragging) {
			return
		}
		currentlyDragging = null
		this.connectedNodeDrag = null
		hideAnnotationLeader(this.componentReference)

		// didn't move at all -> essentially clicked the component --> change the selection below; no Undo state
		const moved = this.didDrag
		if (!moved) {
			trackState = false
		}
		this.didDrag = false
		this.startedDragging = false
		this.element.node.classList.remove("dragging")
		this.element.parent()?.node.classList.remove("dragging")

		SnapController.instance.showSnapPoints(false)
		SnapController.instance.excludeFixedSnapComponents(null)

		if (this.moveWholeComponent) {
			this.moveWholeComponent = false
			let parent: CircuitComponent = getHighestParentGroup(this.componentReference)
			if (parent.isSelected) {
				for (const component of SelectionController.instance.currentlySelectedComponents) {
					component.recalculateSnappingPoints()
				}
			} else {
				parent.recalculateSnappingPoints()
			}
			if (trackState && moved) {
				Undo.addState(true)
			}
		} else {
			let shouldUndo = false
			if (this.dragCallbacks && this.dragCallbacks.dragEnd) {
				shouldUndo = this.dragCallbacks.dragEnd()
			}

			this.componentReference.recalculateSnappingPoints()

			if (trackState && shouldUndo) {
				Undo.addState()
			}
		}

		// Change the selection last. Deselecting removes the handles, and removing a handle while its drag
		// state is still set called dragEnd again without an event.
		const pointerEvent = event?.detail?.event
		if (!moved && pointerEvent) {
			clickComponent(this.componentReference, pointerEvent)
		}
	}
}
