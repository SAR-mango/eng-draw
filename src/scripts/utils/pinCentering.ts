import { samePosition, touchesRun } from "./wireJunctions"

type Point = { x: number; y: number }
export type PinLead = { pin: Point; end: Point }
export type PinRuns = { leads: PinLead[]; wires: Point[][] }

/** Follow only uninterrupted wire segments that lead to an actual pin. */
function extension(from: Point, at: Point, { leads, wires }: PinRuns) {
	const dx = at.x - from.x
	const dy = at.y - from.y
	const span = Math.hypot(dx, dy)
	const distance = (p: Point) => ((p.x - at.x) * dx + (p.y - at.y) * dy) / span
	const straight = (p: Point) => Math.abs((p.x - at.x) * dy - (p.y - at.y) * dx) < 0.003 * span
	let point = at
	while (true) {
		const lead = leads.find(
			({ pin, end }) => samePosition(point, pin) && straight(end) && distance(end) > distance(point)
		)
		if (lead) return distance(lead.end)
		let next: Point | undefined
		for (const wire of wires) {
			for (let i = 1; i < wire.length; i++) {
				const a = wire[i - 1],
					b = wire[i]
				if (!touchesRun(point, a, b)) continue
				for (const other of [a, b]) {
					if (samePosition(point, other)) continue
					if (!straight(other)) return 0
					if (distance(other) > distance(point)) next = other
				}
			}
		}
		if (!next) return 0
		point = next
	}
}

/** Half the difference in lead lengths, limited to the room beside the body. */
export function pinCenterOffset(a: Point, b: Point, bodyLength: number, runs: PinRuns) {
	const span = Math.hypot(b.x - a.x, b.y - a.y)
	const room = (span - bodyLength) / 2
	if (room <= 0 || !runs.leads.length) return { x: 0, y: 0 }
	const offset = (extension(a, b, runs) - extension(b, a, runs)) / 2
	const fraction = Math.max(-room, Math.min(room, offset)) / span
	return { x: (b.x - a.x) * fraction, y: (b.y - a.y) * fraction }
}
