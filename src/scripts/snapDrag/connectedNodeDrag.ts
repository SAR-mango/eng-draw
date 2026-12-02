import { CircuitComponent } from "../components/circuitComponent"
import { MainController } from "../controllers/mainController"
import { ConnectedNodeDrag, ConnectionContacts, emptyContacts, hasContacts, XY } from "./connectedNodeMath"

/**
 * Nodes captured at drag start. Each move while Ctrl is held applies that move's delta
 * to those nodes, so they stay with the object for the part of the drag done with Ctrl held.
 * `followers` are the other objects those nodes belong to. Their nodes are left out of
 * snapping while Ctrl is held so they do not pull the dragged object back onto them.
 */
export class ConnectedNodeDragSession {
	private constructor(
		private readonly moves: ConnectedNodeDrag[],
		readonly followers: readonly CircuitComponent[]
	) {}

	static capture(moving: readonly CircuitComponent[]): ConnectedNodeDragSession {
		const movingSet = new Set<CircuitComponent>(moving)
		const contacts = emptyContacts()
		for (const component of moving) {
			addContacts(contacts, component)
		}
		const planByComponent = new Map<CircuitComponent, ConnectedNodeDrag>()
		if (hasContacts(contacts)) {
			// A rigid follower (a symbol, a shape, a group, or a wire whose every corner moves) takes
			// what touches it along as well. Repeat so wires on those objects are captured too.
			// A later pass replaces a component's plan so each node is moved once.
			const expanded = new Set<CircuitComponent>(moving)
			let grew = true
			while (grew) {
				grew = false
				for (const component of MainController.instance.circuitComponents) {
					if (movingSet.has(component)) {
						continue
					}
					const drag = component.prepareConnectedNodeDrag(contacts)
					if (!drag) {
						continue
					}
					planByComponent.set(component, drag)
					if (drag.rigid && !expanded.has(component)) {
						expanded.add(component)
						addContacts(contacts, component)
						grew = true
					}
				}
			}
		}
		return new ConnectedNodeDragSession([...planByComponent.values()], [...planByComponent.keys()])
	}

	move(delta: XY): void {
		if (delta.x === 0 && delta.y === 0) {
			return
		}
		for (const drag of this.moves) {
			drag.move(delta)
		}
	}
}

function addContacts(contacts: ConnectionContacts, component: CircuitComponent): void {
	for (const point of component.connectedNodeAnchors()) {
		contacts.anchors.push({ x: point.x, y: point.y })
	}
	for (const point of component.connectionTouchPoints()) {
		contacts.touchPoints.push({ x: point.x, y: point.y })
	}
	contacts.outlines.push(...component.connectionOutlines())
}
