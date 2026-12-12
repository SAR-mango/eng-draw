type Point = { x: number; y: number }
export type JunctionRun = { points: Point[]; clicks: Point[] }

// Editable files round positions to 0.001 px. Allow that rounding on diagonal runs.
const tolerance = 0.003
export function samePosition(a: Point, b: Point) {
	return Math.hypot(a.x - b.x, a.y - b.y) < tolerance
}

export function touchesRun(point: Point, a: Point, b: Point) {
	const dx = b.x - a.x,
		dy = b.y - a.y
	const length = Math.hypot(dx, dy)
	if (length < tolerance) return false
	const distance = ((point.x - a.x) * dx + (point.y - a.y) * dy) / length
	return (
		distance >= -tolerance &&
		distance <= length + tolerance &&
		Math.abs((point.x - a.x) * dy - (point.y - a.y) * dx) < tolerance * length
	)
}

/** An explicit vertex and three distinct outgoing directions distinguish a branch from a crossing. */
export function isJunction(point: Point, runs: JunctionRun[]) {
	const directions: Point[] = []
	let explicit = false
	let count = 0
	for (const { points, clicks } of runs) {
		let touches = false
		for (let i = 1; i < points.length; i++) {
			const a = points[i - 1],
				b = points[i]
			if (!touchesRun(point, a, b)) continue
			touches = true
			for (const end of [a, b]) {
				if (samePosition(end, point)) continue
				const dx = end.x - point.x,
					dy = end.y - point.y
				const len = Math.hypot(dx, dy)
				const dir = { x: dx / len, y: dy / len }
				if (!directions.some((other) => samePosition(dir, other))) directions.push(dir)
			}
		}
		if (!touches) continue
		count++
		if (clicks.some((click) => samePosition(click, point))) explicit = true
	}
	return explicit && count >= 2 && directions.length >= 3
}
