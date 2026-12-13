type Point = { x: number; y: number }
export type Cubic = { start: Point; a: Point; b: Point; end: Point }

/**
 * Natural cubic interpolation of x and y against cumulative chord length.
 * This also accommodates vertical sections and curves that turn back on themselves.
 */
export function interpolateSpline(knots: readonly Point[]): Cubic[] {
	// A handle can land on its neighbor during editing.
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

export function curveEndpoint(p: Point, step: number): Point {
	return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step }
}

/** Fit a freehand trace in screen-space tolerance. Only its endpoints are constrained. */
export function fitFreehand(samples: readonly Point[], step: number, pixel: number): Point[] {
	const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
	const trace: Point[] = []
	const lengths: number[] = []
	let length = 0
	for (const p of samples) {
		const d = trace.length ? distance(trace.at(-1), p) : 0
		if (trace.length && d < pixel && p !== samples.at(-1)) continue
		if (trace.length && !d) continue
		length += d
		trace.push(p)
		lengths.push(length)
	}
	if (length < 3 * pixel) return []
	const first = trace[0],
		last = trace.at(-1)
	const start = curveEndpoint(first, step),
		end = curveEndpoint(last, step)
	const tolerance = 2.5 * pixel
	if (!distance(start, end) && length < step) return []
	// A straight stroke should stay straight when its endpoints shift to different grid lines.
	if (
		distance(start, end) &&
		trace.every((p, i) => {
			const t = lengths[i] / length
			return (
				distance(p, { x: first.x + t * (last.x - first.x), y: first.y + t * (last.y - first.y) }) <= tolerance
			)
		})
	)
		return [start, end]
	// Ease each snap correction into the trace to avoid a hook at the grid point.
	const span = Math.min(length, Math.max(3 * step, 24 * pixel))
	const weight = (d: number) => Math.max(0, 1 - d / span) ** 2
	const points = trace.map((p, i) => {
		if (i === 0) return start
		if (i === trace.length - 1) return end
		const left = weight(lengths[i]),
			right = weight(length - lengths[i])
		const axis = (k: "x" | "y") => p[k] + left * (start[k] - first[k]) + right * (end[k] - last[k])
		return { x: axis("x"), y: axis("y") }
	})
	// Start with a chord, then add the worst missed sample in each interval.
	// Compare against the actual interpolant to catch overshoot near tight turns.
	let indices = [0, points.length - 1]
	if (!distance(start, end)) {
		let farthest = 0
		for (let i = 1; i < points.length; i++)
			if (distance(start, points[i]) > distance(start, points[farthest])) farthest = i
		if (!farthest) return []
		indices.splice(1, 0, farthest)
	}
	for (let pass = 0; pass < 10; pass++) {
		const curve = interpolateSpline(indices.map((i) => points[i]))
		const refined = [0]
		for (const [j, { start, a, b, end }] of curve.entries()) {
			const from = indices[j],
				to = indices[j + 1]
			let worst = tolerance,
				split = 0
			for (let i = from + 1; i < to; i++) {
				const t = (lengths[i] - lengths[from]) / (lengths[to] - lengths[from]),
					s = 1 - t
				const at = (k: "x" | "y") =>
					s ** 3 * start[k] + 3 * s * s * t * a[k] + 3 * s * t * t * b[k] + t ** 3 * end[k]
				const error = distance(points[i], { x: at("x"), y: at("y") })
				if (error > worst && distance(points[i], start) > pixel && distance(points[i], end) > pixel) {
					worst = error
					split = i
				}
			}
			if (split) refined.push(split)
			refined.push(to)
		}
		if (refined.length === indices.length) break
		indices = refined
	}
	return indices.map((i) => points[i])
}
