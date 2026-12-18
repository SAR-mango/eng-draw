import * as SVG from "@svgdotjs/svg.js"
import {
	CircuitComponent,
	GroupComponent,
	MainController,
	NodeSymbolComponent,
	PathSymbolComponent,
	WireComponent,
} from "../internal"
import { wireArrowTarget } from "../utils/rfGeometry"
import { isJunction, JunctionRun, samePosition, touchesRun } from "../utils/wireJunctions"

function runsOf(component: CircuitComponent): JunctionRun[] {
	if (component instanceof WireComponent)
		return [{ points: component.pointsFromCornerPoints(), clicks: component.junctionClicks() }]
	if (component instanceof PathSymbolComponent)
		return component.junctionLeads().map((points) => ({ points, clicks: [points[0]] }))
	return []
}

export function drawingRuns() {
	return GroupComponent.leaves(MainController.instance.circuitComponents)
		.filter((item) => item.isPlaced && !item.parentGroup?.templateName)
		.flatMap(runsOf)
}

/** If the grid missed a stroke directly under the pointer, put the new endpoint on it.
 * Keep the exact grid point whenever it already lies on the segment.
 */
export function snapBranch(component: CircuitComponent, pointer: SVG.Point, snapped: SVG.Point, radius: number) {
	if (
		component?.isPlaced ||
		!(component instanceof WireComponent || (component instanceof PathSymbolComponent && !component.fixedPins))
	)
		return snapped
	const lines = drawingRuns().map((run) => run.points)
	if (wireArrowTarget(snapped, lines, 0.003)) return snapped
	const nearest = wireArrowTarget(pointer, lines, radius)
	return nearest ? new SVG.Point(nearest.x, nearest.y) : snapped
}

export function junctionDots() {
	return GroupComponent.leaves(MainController.instance.circuitComponents).filter(
		(item): item is NodeSymbolComponent =>
			item instanceof NodeSymbolComponent && item.referenceSymbol.tikzName === "circ"
	)
}

/** Limit placement to the new runs. Enabling the preference scans all explicit vertices once. */
export function addWireJunctions(component?: CircuitComponent) {
	const added = component ? runsOf(component) : undefined
	if (added && !added.length) return
	const runs = drawingRuns()
	const existing = junctionDots()
	const symbol = MainController.instance.drawingSymbol("circ")
	for (const point of runs.flatMap((run) => run.clicks)) {
		if (added && !added.some((run) => run.points.some((b, i) => i && touchesRun(point, run.points[i - 1], b))))
			continue
		if (existing.some((dot) => samePosition(point, dot.position)) || !isJunction(point, runs)) continue
		const dot = new NodeSymbolComponent(symbol)
		dot.autoJunction = true
		dot.moveTo(new SVG.Point(point.x, point.y))
		dot.placeFinish()
		existing.push(dot)
	}
}

/** Delete only generated dots whose branches disappeared, in the same undo step. */
export function pruneWireJunctions() {
	const generated = junctionDots().filter((dot) => dot.autoJunction && !dot.parentGroup)
	if (!generated.length) return
	const runs = drawingRuns()
	for (const dot of generated) {
		if (!isJunction(dot.position, runs)) MainController.instance.removeComponent(dot)
	}
}
