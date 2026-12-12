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
	// Narrow base and gate bars leave room for an arrow on the active branch.
	const base = bipolar ? -0.48 : -0.62
	const channel = -0.32
	const wires = [
		wire([
			[-1, 0],
			[base, 0],
		]),
		wire(
			[
				[base, -1],
				[base, 1],
			],
			bodyStrokePt
		),
	]
	if (!bipolar)
		wires.push(
			wire(
				[
					[channel, -1.05],
					[channel, 1.05],
				],
				bodyStrokePt
			)
		)
	for (const sign of [-1, 1]) {
		const start: Point = bipolar ? [base, sign * 0.28] : [channel, sign * 1.05]
		const bend: Point = [1, sign * (bipolar ? 1.32 : 1.05)]
		const arrow =
			sign === 1 && (name === "npn" || name === "nmos") ? "end"
			: sign === -1 && (name === "pnp" || name === "pmos") ? "start"
			: undefined
		// Keep the filled head away from the elbow and the channel.
		const at = (t: number): Point => [start[0] + t * (bend[0] - start[0]), start[1] + t * (bend[1] - start[1])]
		const head = at(0.8)
		if (arrow === "start") wires.push(wire([at(0.2), head], 0.4, arrow))
		else wires.push(wire([start, head], 0.4, arrow))
		wires.push(wire([head, bend, [1, sign * 2]]))
		if (arrow === "start") wires.push(wire([start, at(0.2)]))
	}
	return { type: "group", components: wires }
}
