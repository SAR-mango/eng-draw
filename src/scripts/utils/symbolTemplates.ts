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
	// A three-step span puts the base or gate one grid step from its terminal.
	// Bipolar legs leave the inside of the base bar, with a vertical lead at each end.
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
	]
	if (!bipolar)
		wires.push(
			wire(
				[
					[0.35, -1],
					[0.35, 1],
				],
				bodyStrokePt
			)
		)

	for (const sign of [-1, 1]) {
		const start: Point = bipolar ? [0, sign * 0.32] : [0.35, sign]
		const bend: Point = [2, sign * (bipolar ? 1.45 : 1)]
		const outward = sign === 1 && (name === "npn" || name === "nmos")
		const inward = sign === -1 && (name === "pnp" || name === "pmos")
		// The tip sits just past the midpoint so the arrow fits between bar and elbow.
		const fraction = inward ? 0.35 : 0.65
		const middle: Point = [start[0] + fraction * (bend[0] - start[0]), start[1] + fraction * (bend[1] - start[1])]
		wires.push(wire([start, middle], 0.4, outward ? "end" : undefined))
		wires.push(wire([middle, bend, [2, sign * 2]], 0.4, inward ? "start" : undefined))
	}
	return { type: "group", components: wires }
}
