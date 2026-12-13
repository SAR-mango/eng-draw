import { bodyStrokePt, gridStep } from "./rfGeometry"

/** Transistors are editable groups. Each segment keeps its width when saved or ungrouped. */
export type TemplateWire = {
	type: string
	points: { x: number; y: number }[]
	directions: string[]
	startArrow?: string
	endArrow?: string
	stroke: { width: { value: number; unit: string } }
	arrowControls: boolean
}
type Point = [x: number, y: number]

export function symbolTemplate(name: string): { type: string; components: TemplateWire[] } | null {
	const bipolar = name === "npn" || name === "pnp"
	if (!bipolar && name !== "nmos" && name !== "pmos") return null

	const wire = (points: Point[], width = 0.4, arrow?: "start" | "end"): TemplateWire => ({
		type: "wire",
		points: points.map(([x, y]) => ({ x: x * gridStep, y: y * gridStep })),
		directions: points.slice(1).map(() => "--"),
		stroke: { width: { value: width, unit: "pt" } },
		arrowControls: false,
		...(arrow === "start" ? { startArrow: "stealth" }
		: arrow === "end" ? { endArrow: "stealth" }
		: {}),
	})
	if (bipolar) {
		// Both elbows are level with the ends of the bar. Only the emitter carries an arrow.
		const barEnd = 1.25
		const components = [
			wire([
				[-1, 0],
				[-0.5, 0],
			]),
			wire(
				[
					[-0.5, -barEnd],
					[-0.5, barEnd],
				],
				0.8
			),
		]
		for (const sign of [-1, 1]) {
			const elbow: Point = [1, sign * barEnd]
			const arrow =
				sign === 1 && name === "npn" ? "end"
				: sign === -1 && name === "pnp" ? "start"
				: undefined
			components.push(wire([[-0.5, sign * 0.5], elbow], 0.4, arrow), wire([elbow, [1, sign * 2]]))
		}
		return { type: "group", components }
	}
	// A three-step span puts the gate one grid step from its terminal.
	const wires = [
		wire([
			[-1, 0],
			[0, 0],
		]),
		wire(
			[
				[0, -1],
				[0, 1],
			],
			bodyStrokePt
		),
		wire(
			[
				[0.35, -1],
				[0.35, 1],
			],
			bodyStrokePt
		),
	]

	for (const sign of [-1, 1]) {
		const start: Point = [0.35, sign]
		const bend: Point = [2, sign]
		const outward = sign === 1 && name === "nmos"
		const inward = sign === -1 && name === "pmos"
		// The tip sits just past the midpoint so the arrow fits between bar and elbow.
		const fraction = inward ? 0.35 : 0.65
		const middle: Point = [start[0] + fraction * (bend[0] - start[0]), start[1] + fraction * (bend[1] - start[1])]
		wires.push(wire([start, middle], 0.4, outward ? "end" : undefined))
		wires.push(wire([middle, bend, [2, sign * 2]], 0.4, inward ? "start" : undefined))
	}
	return { type: "group", components: wires }
}
