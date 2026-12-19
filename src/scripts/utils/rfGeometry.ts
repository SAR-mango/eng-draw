/** Fixed paper unit for library artwork, independent of the active snap setting. */
export const gridStep = 96 / 2.54 / 4

/** The center and both tips share the standard grid, also after a quarter turn. */
export function fixedPinHalfSpan(bodyRadius: number, shortPins = false) {
	// Ignore rounding noise at grid boundaries when scaling SVG coordinates.
	if (shortPins) return (Math.floor(bodyRadius / gridStep + 1e-9) + 1) * gridStep
	return (Math.ceil(bodyRadius / gridStep - 1e-9) + 1) * gridStep
}

export const bodyStrokePt = 0.72
export const bodyStrokePx = (bodyStrokePt * 96) / 72
export const strokePx = (0.4 * 96) / 72
/** Legacy transmission-line dimensions for unversioned components. */
export const tlineHalfHeight = 0.4 * gridStep
export const tlineDefaultBody = 3 * gridStep

export function tlineBodyLength(placementDistance: number, scale = 1): number {
	const distance = placementDistance / (scale || 1)
	const minBody = 4 * tlineHalfHeight
	if (distance <= minBody) return Math.max(distance, minBody)
	return Math.max(minBody, distance - 2 * gridStep)
}

/** Coaxial capsule of length `body` centered on the origin, matching the stub's narrower width. */
export function tlineBarrelPath(body: number, half = tlineHalfHeight, includeRim = true): string {
	const hx = body / 2
	const rx = half * 0.5
	const left = -hx + rx
	const right = hx - rx
	return [
		`M${left} ${-half}`,
		`H${right}`,
		`A${rx} ${half} 0 0 1 ${right} ${half}`,
		`H${left}`,
		`A${rx} ${half} 0 0 1 ${left} ${-half}`,
		"Z",
		...(includeRim ? [`M${right} ${-half}A${rx} ${half} 0 0 0 ${right} ${half}`] : []),
	].join("")
}

type Point = { x: number; y: number }

/** Find the nearest point on a drawn wire, keeping the direction of the segment. */
export function wireArrowTarget(point: Point, wires: Point[][], radius: number) {
	let closest: (Point & { angle: number }) | undefined
	let distance = radius
	for (const wire of wires) {
		for (let i = 1; i < wire.length; i++) {
			const a = wire[i - 1],
				b = wire[i]
			const dx = b.x - a.x,
				dy = b.y - a.y
			const length2 = dx * dx + dy * dy
			if (!length2) continue
			const t = Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2))
			const x = a.x + t * dx,
				y = a.y + t * dy
			const d = Math.hypot(x - point.x, y - point.y)
			if (d < distance) {
				distance = d
				// Orient along the same axis regardless of which endpoint was drawn first.
				const forward = dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dy > 0) ? -1 : 1
				closest = { x, y, angle: (-Math.atan2(forward * dy, forward * dx) * 180) / Math.PI || 0 }
			}
		}
	}
	return closest
}
