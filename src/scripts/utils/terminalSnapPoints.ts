/** Prefer exposed boundary terminals while preserving the full anchor list for connections. */
export function terminalSnapPoints<T extends { x: number; y: number }>(points: T[]): T[] {
	if (!points.length) return points
	const unique = points.filter((p) => points.filter((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.001).length === 1)
	const left = Math.min(...points.map((p) => p.x)),
		right = Math.max(...points.map((p) => p.x))
	const top = Math.min(...points.map((p) => p.y)),
		bottom = Math.max(...points.map((p) => p.y))
	const boundary = unique.filter(
		(p) =>
			Math.min(Math.abs(p.x - left), Math.abs(p.x - right), Math.abs(p.y - top), Math.abs(p.y - bottom)) < 0.001
	)
	return (
		boundary.length ? boundary
		: unique.length ? unique
		: points
	)
}
