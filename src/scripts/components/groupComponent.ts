import { installAnnotations, stripAnnotations, writeAnnotations } from "./annotationHooks"
import * as SVG from "@svgdotjs/svg.js"
import { terminalSnapPoints } from "../utils/terminalSnapPoints"
import {
	ButtonGridProperty,
	CircuitComponent,
	ComponentSaveObject,
	MainController,
	PropertyCategories,
	SelectionController,
	SelectionMode,
	SnappingInfo,
	Undo,
} from "../internal"
import { ConnectedNodeDrag, ConnectionContacts, ContactOutline, hasContacts, XY } from "../snapDrag/connectedNodeMath"
import { rectRectIntersection } from "../utils/selectionHelper"

export type GroupSaveObject = ComponentSaveObject & {
	components: ComponentSaveObject[]
	templateName?: string
	symbolVersion?: number
}

export class GroupComponent extends CircuitComponent {
	private static jsonID = "group"
	static {
		CircuitComponent.jsonSaveMap.set(GroupComponent.jsonID, GroupComponent)
	}

	public groupedComponents: CircuitComponent[] = []

	constructor(
		components: CircuitComponent[],
		selectAfterCreate = true,
		templateName?: string,
		private readonly symbolVersion?: number
	) {
		super()
		MainController.instance.circuitComponents.pop() // add later at specific index instead
		this.templateName = templateName
		this.displayName = templateName?.toUpperCase() ?? "Group"
		this.snappingPoints = []
		// A point click already selects the entire bounding box. Give its interior
		// the same hover and drag target, behind the individually editable children.
		this.dragElement = (this.visualization as SVG.G)
			.rect()
			.fill("transparent")
			.stroke("none")
			.addClass("clickBackground")
		this.groupedComponents.push(...components)
		const idx = this.visualization.parent().index(components[0].visualization)
		this.visualization.parent().add(this.visualization, idx)
		let firstIndex = -1
		for (const component of components) {
			const idx = MainController.instance.circuitComponents.indexOf(component)
			firstIndex = firstIndex < 0 ? idx : firstIndex
			MainController.instance.circuitComponents.splice(idx, 1)
			component.parentGroup = this
			component.viewSelected(false)
			this.visualization.add(component.visualization)
		}

		MainController.instance.circuitComponents.splice(firstIndex, 0, this) // added here

		// No id, so the multiple-selection form does not copy this button: a copy would ungroup only the
		// first group. That form has its own Ungroup button for every selected group.
		let grouping = new ButtonGridProperty(1, [["Ungroup", ""]], [(ev) => this.ungroup()])
		this.properties.add(PropertyCategories.ordering, grouping)

		this.update()
		if (templateName) installAnnotations(this)
		if (selectAfterCreate) {
			this.draggable(true)
			SelectionController.instance.selectComponents([this], SelectionMode.RESET)
		}
		this.refreshGroupSnapPoints()
	}

	private refreshGroupSnapPoints() {
		if (this.symbolVersion === 7 && (this.templateName === "nmos" || this.templateName === "pmos")) {
			const [gate, , top, bottom] = this.groupedComponents
			if (gate?.snappingPoints.length === 3 && top && bottom) {
				this.snappingPoints = [gate.snappingPoints[1], top.snappingPoints.at(-1), bottom.snappingPoints.at(-1)]
				return
			}
		}
		// Only exposed wire ends are terminals. The bends behind transistor arrows can lie
		// on the outer edge while being off the terminal grid.
		this.snappingPoints = this.groupedComponents.flatMap(({ snappingPoints: points }) =>
			this.symbolVersion >= 2 && points.length > 2 ? [points[0], points.at(-1)] : points
		)
		if (this.symbolVersion >= 2) this.snappingPoints = terminalSnapPoints(this.snappingPoints)
	}

	/** Remove a child without ungrouping the remaining drawing or recording a separate undo step. */
	public removeMember(member: CircuitComponent) {
		const index = this.groupedComponents.indexOf(member)
		if (index < 0) return
		this.groupedComponents.splice(index, 1)
		member.parentGroup = null
		stripAnnotations(member)
		member.remove()
		if (!this.groupedComponents.length) {
			if (this.parentGroup) this.parentGroup.removeMember(this)
			else MainController.instance.removeComponent(this)
			return
		}
		for (let group: GroupComponent = this; group; group = group.parentGroup) {
			group.refreshGroupSnapPoints()
			group.update()
		}
	}

	public static leaves(components: CircuitComponent[]): CircuitComponent[] {
		return components.flatMap((component) =>
			component instanceof GroupComponent ? GroupComponent.leaves(component.groupedComponents) : [component]
		)
	}

	public static group(circuitComponents: CircuitComponent[]) {
		const members = circuitComponents.filter((component) => !component.annotationHost)
		if (members.length < 2) return
		new GroupComponent(members)
		Undo.addState()
	}

	public ungroup() {
		const released = this.release()
		SelectionController.instance.selectComponents(released, SelectionMode.RESET)
		Undo.addState()
	}

	/**
	 * Ungroup every group in `groups` as one undo step. The released components and the other selected
	 * components are selected afterwards.
	 */
	public static ungroupAll(groups: GroupComponent[]) {
		const others = SelectionController.instance.currentlySelectedComponents.filter(
			(component) => !(component instanceof GroupComponent && groups.includes(component))
		)
		const released = groups.flatMap((group) => group.release())
		SelectionController.instance.selectComponents([...released, ...others], SelectionMode.RESET)
		Undo.addState()
	}

	/** Put the grouped components back in the drawing in place of this group, and remove the group. */
	private release(): CircuitComponent[] {
		const released = this.groupedComponents
		const idx = MainController.instance.circuitComponents.indexOf(this)
		MainController.instance.circuitComponents.splice(idx, 1, ...released)
		const parent = this.visualization.parent()
		const currentIdx = parent.index(this.visualization)
		for (let index = 0; index < released.length; index++) {
			const component = released[index]
			component.parentGroup = null
			parent.add(component.visualization, currentIdx + index)
		}
		stripAnnotations(this)
		this.groupedComponents = []
		this.remove()
		return released
	}

	public isInsideSelectionRectangle(selectionRectangle: SVG.Box): boolean {
		return rectRectIntersection(this._bbox, selectionRectangle)
	}

	public getSnappingInfo(): SnappingInfo {
		// Exposed wire ends are the connection terminals; shared corners and internal
		// branch junctions must not pull a grouped symbol between different grid alignments.
		return { additionalSnappingPoints: [], trackedSnappingPoints: terminalSnapPoints(this.snappingPoints) }
	}
	public draggable(drag: boolean): void {
		super.draggable(drag)
		for (const element of this.groupedComponents) {
			element.draggable(drag)
		}
	}
	public resizable(resize: boolean): void {
		// Not all components are resizable, so this is not implemented here
	}
	protected recalculateResizePoints(): void {
		//No resizing for now
	}
	public moveTo(position: SVG.Point): void {
		const rel = position.sub(this.position)
		for (const component of this.groupedComponents) {
			component.moveRel(rel)
		}
		this.update()
	}
	public rotate(angleDeg: number): void {
		for (const element of this.groupedComponents) {
			element.moveTo(element.position.rotate(angleDeg, this.position))
			element.rotate(angleDeg)
		}
		this.update()
	}
	public flip(horizontal: boolean): void {
		for (const element of this.groupedComponents) {
			const moveRel = element.position
				.sub(this.position)
				.mul(new SVG.Point(horizontal ? 0 : -2, horizontal ? -2 : 0))
			element.moveRel(moveRel)
			element.flip(horizontal)
		}
		this.update()
	}
	public update(): void {
		this._bbox = undefined
		for (const component of this.groupedComponents) {
			if (this._bbox) {
				this._bbox = this._bbox.merge(component.bbox)
			} else {
				this._bbox = component.bbox
			}
		}
		this.dragElement.size(this._bbox.w, this._bbox.h).move(this._bbox.x, this._bbox.y)
		this.position = new SVG.Point(this._bbox.cx, this._bbox.cy)
		// The 3 × 4 envelope puts the box center half a grid step off the pin lattice.
		// Rotate about the original channel axis, one step in from the gate terminal.
		if (
			this.symbolVersion === 2 ||
			this.symbolVersion === 4 ||
			this.symbolVersion === 6 ||
			(!this.symbolVersion && (this.templateName === "nmos" || this.templateName === "pmos"))
		) {
			const gate = this.groupedComponents[0].snappingPoints[0]
			if (gate) this.position = this.position.add(new SVG.Point(gate.x, gate.y).sub(this.position).div(3))
		}

		this.referencePosition = this.position.sub(new SVG.Point(this._bbox.x, this._bbox.y))
		this.recalculateSelectionVisuals()
		this.annotations?.follow()
	}
	protected recalculateSelectionVisuals(): void {
		if (this.selectionElement) {
			let box = this.bbox

			this.selectionElement.size(box.w, box.h)
			this.selectionElement.center(box.cx, box.cy)
		}
	}
	public toJson(): GroupSaveObject {
		let componentSaveObjects: ComponentSaveObject[] = []
		for (const component of this.groupedComponents) {
			componentSaveObjects.push(component.toJson())
		}
		let saveObject: GroupSaveObject = {
			type: GroupComponent.jsonID,
			components: componentSaveObjects,
			templateName: this.templateName,
			symbolVersion: this.symbolVersion,
		}

		writeAnnotations(this, saveObject)
		return saveObject
	}
	public static fromJson(saveObject: GroupSaveObject): GroupComponent {
		let components: CircuitComponent[] = []
		for (const saveObj of saveObject.components) {
			components.push(CircuitComponent.fromJson(saveObj))
		}
		return new GroupComponent(components, false, saveObject.templateName, saveObject.symbolVersion)
	}
	/** Build an unselected group for the component placer, without changing normal group loading. */
	public static fromJsonForPlacement(saveObject: GroupSaveObject): GroupComponent {
		const components = saveObject.components.map((component) => CircuitComponent.fromJson(component))
		const group = new GroupComponent(components, false, saveObject.templateName, saveObject.symbolVersion)
		group.finishedPlacing = false
		group.draggable(false)
		return group
	}
	public toSVG(defs: Map<string, SVG.Element>): SVG.Element {
		let group = new SVG.G()
		for (const element of this.groupedComponents) {
			group.add(element.toSVG(defs))
		}
		return group
	}
	public copyForPlacement(): CircuitComponent {
		return GroupComponent.fromJsonForPlacement(this.toJson())
	}
	public remove(): void {
		this.viewSelected(false)
		this.selectionElement?.remove()
		for (const component of this.groupedComponents) {
			stripAnnotations(component)
			component.remove()
		}
		this.visualization.remove()
	}
	public placeMove(pos: SVG.Point, ev?: Event): void {
		this.moveTo(pos)
	}
	public placeStep(pos: SVG.Point, ev?: Event): boolean {
		this.moveTo(pos)
		return true
	}
	public placeFinish(): void {
		this.finishedPlacing = true
		this.update()
	}

	public placeRotate(angleDeg: number): void {
		this.rotate(angleDeg)
	}
	public placeFlip(horizontal: boolean): void {
		this.flip(horizontal)
	}

	public moveRel(delta: SVG.Point): void {
		for (const component of this.groupedComponents) {
			component.moveRel(delta)
		}
		this.update()
	}

	public connectedNodeAnchors(): XY[] {
		const anchors: XY[] = []
		for (const component of this.groupedComponents) {
			anchors.push(...component.connectedNodeAnchors())
		}
		return anchors
	}

	public connectionOutlines(): ContactOutline[] {
		return this.groupedComponents.flatMap((component) => component.connectionOutlines())
	}

	public connectionTouchPoints(): XY[] {
		return this.groupedComponents.flatMap((component) => component.connectionTouchPoints())
	}

	public prepareConnectedNodeDrag(contacts: ConnectionContacts): ConnectedNodeDrag | null {
		if (!hasContacts(contacts) || !this.touchesContacts(contacts)) {
			return null
		}
		return {
			rigid: true,
			move: (delta) => this.moveRel(new SVG.Point(delta.x, delta.y)),
		}
	}

	public updateTheme() {
		// not needed
	}
}
