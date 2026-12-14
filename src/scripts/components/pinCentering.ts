import * as SVG from "@svgdotjs/svg.js"
import {
	CircuitComponent,
	GroupComponent,
	MainController,
	NodeSymbolComponent,
	PathSymbolComponent,
	WireComponent,
} from "../internal"
import { PinLead, PinRuns } from "../utils/pinCentering"
import { samePosition } from "../utils/wireJunctions"

const segments = new WeakMap<SVGPathElement, SVG.Point[][]>()

/** Each marked subpath runs between a terminal and the visible body or bubble rim. */
function straightSegments(path: SVGPathElement) {
	const cached = segments.get(path)
	if (cached) return cached
	const result: SVG.Point[][] = []
	const commands = new SVG.PathArray(path.getAttribute("d"))
	for (let i = 0; i + 1 < commands.length; i += 2) {
		const start = commands[i],
			end = commands[i + 1]
		if (start[0] !== "M") continue
		const point = new SVG.Point(start[1], start[2])
		if (end[0] === "H") result.push([point, new SVG.Point(end[1], point.y)])
		if (end[0] === "V") result.push([point, new SVG.Point(point.x, end[1])])
		if (end[0] === "L") result.push([point, new SVG.Point(end[1], end[2])])
	}
	segments.set(path, result)
	return result
}

/** Match the visible end of each lead to an exposed terminal in drawing coordinates. */
export function symbolLeads(component: CircuitComponent, artwork: SVGElement, pins = component.snappingPoints) {
	const leads: PinLead[] = []
	const matrix = component.getTransformMatrix()
	for (const path of artwork.querySelectorAll<SVGPathElement>("path[data-pin-lead], path[data-power-pins]")) {
		for (const [start, finish] of straightSegments(path)) {
			const a = start.transform(matrix),
				b = finish.transform(matrix)
			if (pins.some((pin) => samePosition(pin, a))) leads.push({ pin: a, end: b })
			else if (pins.some((pin) => samePosition(pin, b))) leads.push({ pin: b, end: a })
		}
	}
	return leads
}

export function drawingPinRuns(): PinRuns {
	const runs: PinRuns = { leads: [], wires: [] }
	for (const item of GroupComponent.leaves(MainController.instance.circuitComponents)) {
		if (!item.isPlaced) continue
		if (item instanceof NodeSymbolComponent || item instanceof PathSymbolComponent) {
			runs.leads.push(...item.pinLeads)
		} else if (item instanceof WireComponent) {
			const group = item.parentGroup
			if (!group?.templateName) {
				if (item.typeName === "Wire") runs.wires.push(item.snappingPoints)
				continue
			}
			if (!group.isPlaced) continue
			// Transistor pins are editable wires. Stop at the first elbow or bar.
			const points = item.snappingPoints
			for (const i of [0, points.length - 1]) {
				if (points.length >= 2 && group.snappingPoints.includes(points[i]))
					runs.leads.push({ pin: points[i], end: points[i === 0 ? 1 : i - 1] })
			}
		}
	}
	return runs
}

/** A pin may be placed, moved or removed after its neighboring path was drawn. */
export function refreshPinCentering() {
	const runs = drawingPinRuns()
	for (const item of GroupComponent.leaves(MainController.instance.circuitComponents)) {
		if (item instanceof PathSymbolComponent && item.isPlaced) item.refreshCenter(runs)
	}
}
