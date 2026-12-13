type Point = { x: number; y: number }
export type Cubic = { start: Point; a: Point; b: Point; end: Point }

/**
 * Natural cubic interpolation of x and y against cumulative chord length.
 * This also accommodates vertical sections and curves that turn back on themselves.
 */
export function interpolateSpline(knots: readonly Point[]): Cubic[] {
	// During placement the pointer initially coincides with the most recent click.
	const points = knots.filter((p, i) => !i || p.x !== knots[i - 1].x || p.y !== knots[i - 1].y)
	const n = points.length
	if (n < 2) return []
	const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y))

	// Solve the tridiagonal system for second derivatives, zero at either end.
	function curvature(axis: "x" | "y") {
		const second = new Array<number>(n).fill(0)
		const upper = new Array<number>(n).fill(0)
		const slope = (i: number) => (points[i + 1][axis] - points[i][axis]) / lengths[i]
		for (let i = 1; i < n - 1; i++) {
			const left = lengths[i - 1]
			const right = lengths[i]
			const pivot = 2 * (left + right) - left * upper[i - 1]
			upper[i] = right / pivot
			second[i] = (6 * (slope(i) - slope(i - 1)) - left * second[i - 1]) / pivot
		}
		for (let i = n - 2; i > 0; i--) second[i] -= upper[i] * second[i + 1]
		return second
	}
	const x = curvature("x")
	const y = curvature("y")
	return lengths.map((length, i) => {
		const start = points[i]
		const end = points[i + 1]
		// Convert each interval to a cubic Bézier by matching the two endpoint derivatives.
		const control = (j: number, k: number) => ({
			x: (2 * points[j].x + points[k].x) / 3 - (length ** 2 * (2 * x[j] + x[k])) / 18,
			y: (2 * points[j].y + points[k].y) / 3 - (length ** 2 * (2 * y[j] + y[k])) / 18,
		})
		return { start, a: control(i, i + 1), b: control(i + 1, i), end }
	})
}

/** Approximate the curve only for rectangle selection and connected-node dragging. */
export function splineOutline(curve: readonly Cubic[]): Point[] {
	if (!curve.length) return []
	const points = [curve[0].start]
	const bend = (p: Point, q: Point, r: Point) => Math.hypot(p.x - 2 * q.x + r.x, p.y - 2 * q.y + r.y)
	for (const { start, a, b, end } of curve) {
		// Linear interpolation error is at most max |f''| / (8 * steps²). Aim for 0.1 canvas px.
		const bound = 6 * Math.max(bend(start, a, b), bend(a, b, end))
		const steps = Math.min(512, Math.max(1, Math.ceil(Math.sqrt(bound / 0.8))))
		for (let i = 1; i < steps; i++) {
			const t = i / steps
			const s = 1 - t
			const at = (k: "x" | "y") =>
				s ** 3 * start[k] + 3 * s * s * t * a[k] + 3 * s * t * t * b[k] + t ** 3 * end[k]
			points.push({ x: at("x"), y: at("y") })
		}
		points.push(end)
	}
	return points
}
