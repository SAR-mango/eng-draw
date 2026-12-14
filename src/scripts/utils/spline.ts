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

function curveEndpoint(p: Point, step: number): Point {
	return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step }
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const mix = (p: Point, q: Point, t: number) => ({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) })

// Project the bend handle onto the perpendicular bisector. The signed ratio
// survives moving either endpoint, rotation, reflection and SVG round trips.
export function arcBend(start: Point, end: Point, ratio = 0.25): Point {
	return {
		x: (start.x + end.x) / 2 + (end.y - start.y) * ratio,
		y: (start.y + end.y) / 2 - (end.x - start.x) * ratio,
	}
}
export function bendRatio(start: Point, bend: Point, end: Point) {
	const dx = end.x - start.x,
		dy = end.y - start.y
	return ((bend.x - start.x) * dy - (bend.y - start.y) * dx) / (dx * dx + dy * dy || 1)
}

/** Circular sweep through the handle, split at the crown and at most every 45 degrees for SVG. */
export function arcSegments(start: Point, bend: Point, end: Point): Cubic[] {
	const bulge = bendRatio(start, bend, end)
	if (Math.abs(bulge) < 1e-6) return interpolateSpline([start, end])
	const center = arcBend(start, end, bulge / 2 - 1 / (8 * bulge))
	const sweep = 4 * Math.atan(2 * bulge)
	const n = 2 * Math.ceil(Math.abs(sweep) / (Math.PI / 2))
	const factor = (4 / 3) * Math.tan(sweep / n / 4)
	const handle = (p: Point, d: number) => ({ x: p.x - d * (p.y - center.y), y: p.y + d * (p.x - center.x) })
	const segments: Cubic[] = []
	let previous = start
	for (let i = 1; i <= n; i++) {
		const t = (sweep * i) / n
		const dx = start.x - center.x,
			dy = start.y - center.y
		const point =
			i === n ? end : (
				{
					x: center.x + dx * Math.cos(t) - dy * Math.sin(t),
					y: center.y + dx * Math.sin(t) + dy * Math.cos(t),
				}
			)
		segments.push({ start: previous, a: handle(previous, factor), b: handle(point, -factor), end: point })
		previous = point
	}
	return segments
}

// Resample by distance, so changing pointer speed or the active grid cannot change the filter.
// A Hann-windowed sinc low-pass removes jitter before keeping one knot per seven samples.
const sampleSpacing = 96 / 2.54 / 4 / 10
const stride = 7
const radius = 3 * stride
const kernel = Array.from({ length: radius + 1 }, (_, i) => {
	const x = (Math.PI * i) / (stride * 1.5)
	return i ? ((Math.sin(x) / x) * (1 + Math.cos((Math.PI * i) / radius))) / 2 : 1
})
const gain = 2 * kernel.reduce((a, b) => a + b) - 1

/** Odd reflection at open ends keeps the endpoint and the slope of a straight line. */
function sample(points: readonly Point[], i: number): Point {
	const n = points.length - 1
	if (i >= 0 && i <= n) return points[i]
	return i < 0 ? mix(points[Math.min(n, -i)], points[0], 2) : mix(points[Math.max(0, 2 * n - i)], points[n], 2)
}

export function fitFreehand(samples: readonly Point[], snapStep: number, pixel: number): Point[] {
	const lengths = [0]
	for (let i = 1; i < samples.length; i++) lengths.push(lengths[i - 1] + distance(samples[i], samples[i - 1]))
	const length = lengths.at(-1)
	if (length < 3 * pixel) return []
	const first = samples[0],
		last = samples.at(-1)
	const start = snapStep ? curveEndpoint(first, snapStep) : first
	const end = snapStep ? curveEndpoint(last, snapStep) : last
	if (!distance(start, end) && length < snapStep) return []
	if (
		distance(start, end) &&
		samples.every((p, i) => distance(p, mix(first, last, lengths[i] / length)) < 1.25 * pixel)
	)
		return [start, end]

	const count = Math.min(4096, Math.max(3, Math.round(length / (stride * sampleSpacing))))
	const trace: Point[] = [first]
	let next = 1
	for (let i = 1; i < count * stride; i++) {
		const d = (i * length) / (count * stride)
		while (lengths[next] < d) next++
		trace.push(mix(samples[next - 1], samples[next], (d - lengths[next - 1]) / (lengths[next] - lengths[next - 1])))
	}
	trace.push(last)
	const knots = [start]
	// On release, blend endpoint corrections over a short span with zero slope at each end.
	const span = Math.min(length, Math.max(3 * snapStep, 24 * pixel))
	const weight = (d: number) => 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, d / span))
	for (let i = 1; i < count; i++) {
		const d = (length * i) / count
		let x = 0,
			y = 0
		for (let j = -radius; j <= radius; j++) {
			const p = sample(trace, i * stride + j)
			const w = kernel[Math.abs(j)]
			x += p.x * w
			y += p.y * w
		}
		const left = weight(d),
			right = weight(length - d)
		knots.push({
			x: x / gain + left * (start.x - first.x) + right * (end.x - last.x),
			y: y / gain + left * (start.y - first.y) + right * (end.y - last.y),
		})
	}
	knots.push(end)
	if (!snapStep) return knots
	// Thin evenly sampled handles only if the reconstructed stroke remains within a pixel.
	// Keep the full filtered trace for sharp bends where coarse sampling would ring.
	for (const factor of [4, 3, 2]) {
		const spans = Math.ceil(count / factor)
		if (spans < 4) continue
		const coarse = Array.from({ length: spans + 1 }, (_, i) => {
			if (i === spans) return end
			const pos = (i * count) / spans,
				j = Math.floor(pos)
			return mix(knots[j], knots[j + 1], pos - j)
		})
		const segments = freehandSegments(coarse)
		if (
			knots.every((p, i) => {
				if (i === count) return true
				const pos = (i * spans) / count,
					j = Math.floor(pos),
					t = pos - j,
					s = 1 - t
				const { start, a, b, end } = segments[j]
				const at = (axis: "x" | "y") =>
					s ** 3 * start[axis] + 3 * s * s * t * a[axis] + 3 * s * t * t * b[axis] + t ** 3 * end[axis]
				return Math.hypot(at("x") - p.x, at("y") - p.y) <= pixel
			})
		)
			return coarse
	}
	return knots
}

/** Tangents of the windowed sinc reconstruction at integer samples. Encode
 * the position and shared derivative at each knot as editable SVG spans. */
export function freehandSegments(points: readonly Point[]): Cubic[] {
	if (points.length <= 2) return interpolateSpline(points)
	const tangents = points.map((point, i) => {
		let x = 0,
			y = 0
		for (let k = 1; k < 4; k++) {
			const a = sample(points, i - k),
				b = sample(points, i + k)
			const weight = ((-1) ** (k + 1) * (1 + Math.cos((Math.PI * k) / 4))) / (2 * k)
			x += (b.x - a.x) * weight
			y += (b.y - a.y) * weight
		}
		// Limit the influence of handles moved far away from their original neighbors.
		const limit = 1.5 * Math.min(distance(point, sample(points, i - 1)), distance(point, sample(points, i + 1)))
		const scale = Math.min(1, limit / (Math.hypot(x, y) || 1)) / 3
		return { x: x * scale, y: y * scale }
	})
	return points.slice(1).map((end, i) => {
		const start = points[i]
		const a = { x: start.x + tangents[i].x, y: start.y + tangents[i].y }
		const b = { x: end.x - tangents[i + 1].x, y: end.y - tangents[i + 1].y }
		return { start, a, b, end }
	})
}

function bezierPoint(seg: Cubic, t: number): Point {
	const s = 1 - t
	return {
		x: s ** 3 * seg.start.x + 3 * s * s * t * seg.a.x + 3 * s * t * t * seg.b.x + t ** 3 * seg.end.x,
		y: s ** 3 * seg.start.y + 3 * s * s * t * seg.a.y + 3 * s * t * t * seg.b.y + t ** 3 * seg.end.y,
	}
}

function bezierDerivative(seg: Cubic, t: number): Point {
	const s = 1 - t
	return {
		x: 3 * s * s * (seg.a.x - seg.start.x) + 6 * s * t * (seg.b.x - seg.a.x) + 3 * t * t * (seg.end.x - seg.b.x),
		y: 3 * s * s * (seg.a.y - seg.start.y) + 6 * s * t * (seg.b.y - seg.a.y) + 3 * t * t * (seg.end.y - seg.b.y),
	}
}

function unit(v: Point): Point {
	const n = Math.hypot(v.x, v.y) || 1
	return { x: v.x / n, y: v.y / n }
}

function arcLengthOf(seg: Cubic): number {
	let previous = seg.start
	let length = 0
	for (let i = 1; i <= 16; i++) {
		const point = bezierPoint(seg, i / 16)
		length += distance(previous, point)
		previous = point
	}
	return length
}

/**
 * Direction pointing out through the tip. `euclidean` is how far back along the stroke to read it,
 * so a short hook hidden inside the arrowhead does not turn the head.
 */
export function outwardTangent(curve: readonly Cubic[], atStart: boolean, euclidean: number): Point {
	if (!curve.length) return { x: atStart ? -1 : 1, y: 0 }
	const tip = atStart ? curve[0].start : curve[curve.length - 1].end
	const ordered = atStart ? curve : [...curve].reverse()
	for (const seg of ordered) {
		const local = atStart ? seg : { start: seg.end, a: seg.b, b: seg.a, end: seg.start }
		if (distance(local.end, tip) <= euclidean) continue
		let low = 0
		let high = 1
		for (let i = 0; i < 20; i++) {
			const t = (low + high) / 2
			if (distance(bezierPoint(local, t), tip) < euclidean) low = t
			else high = t
		}
		const slope = bezierDerivative(local, high)
		return unit({ x: -slope.x, y: -slope.y })
	}
	const far = atStart ? curve[curve.length - 1] : curve[0]
	const slope = bezierDerivative(far, atStart ? 1 : 0)
	return unit(atStart ? { x: -slope.x, y: -slope.y } : slope)
}

/**
 * Replace the painted tip with a short run whose end points along `dir` (out through the tip).
 * The geometric tip stays put. A curve shorter than `length` is left alone.
 */
export function straightenTip(curve: Cubic[], atStart: boolean, length: number, dir: Point) {
	if (!curve.length || length <= 0) return
	const total = curve.reduce((sum, seg) => sum + arcLengthOf(seg), 0)
	if (total <= length + 1) return
	const backup = curve.map((seg) => ({
		start: { ...seg.start },
		a: { ...seg.a },
		b: { ...seg.b },
		end: { ...seg.end },
	}))
	const tip = atStart ? { ...curve[0].start } : { ...curve[curve.length - 1].end }
	trimTip(curve, length, atStart)
	if (!curve.length) {
		curve.push(...backup)
		return
	}
	const cut = atStart ? { ...curve[0].start } : { ...curve[curve.length - 1].end }
	const span = Math.max(distance(tip, cut), 0.5)
	const handle = span / 3
	if (atStart) {
		curve.unshift({
			start: tip,
			a: { x: tip.x - dir.x * handle, y: tip.y - dir.y * handle },
			b: { x: cut.x + dir.x * handle, y: cut.y + dir.y * handle },
			end: cut,
		})
	} else {
		curve.push({
			start: cut,
			a: { x: cut.x + dir.x * handle, y: cut.y + dir.y * handle },
			b: { x: tip.x - dir.x * handle, y: tip.y - dir.y * handle },
			end: tip,
		})
	}
}

/** Shorten only the painted stroke under an arrow. The path used for dragging and snapping stays intact. */
export function trimTip(curve: Cubic[], length: number, atStart: boolean) {
	if (!curve.length) return
	const tip = atStart ? curve[0].start : curve.at(-1).end
	while (curve.length) {
		const segment = atStart ? curve[0] : curve.at(-1)
		const [p, a, b, q] =
			atStart ?
				[segment.start, segment.a, segment.b, segment.end]
			:	[segment.end, segment.b, segment.a, segment.start]
		if (distance(q, tip) <= length) {
			if (atStart) curve.shift()
			else curve.pop()
			continue
		}
		let low = 0,
			high = 1
		for (let i = 0; i < 18; i++) {
			const t = (low + high) / 2
			const mid = mix(a, b, t)
			const first = mix(mix(p, a, t), mid, t)
			const second = mix(mid, mix(b, q, t), t)
			const cut = mix(first, second, t)
			if (distance(cut, tip) < length) low = t
			else high = t
		}
		const t = high
		const mid = mix(a, b, t),
			far = mix(b, q, t)
		const control = mix(mid, far, t)
		const cut = mix(mix(mix(p, a, t), mid, t), control, t)
		if (atStart) curve[0] = { start: cut, a: control, b: far, end: q }
		else curve[curve.length - 1] = { start: q, a: far, b: control, end: cut }
		break
	}
}
