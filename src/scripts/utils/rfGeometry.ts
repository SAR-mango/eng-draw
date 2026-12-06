/** Quarter-centimeter grid step used by rebuilt RF and switch artwork. */
export const gridStep = 96 / 2.54 / 4
export const strokePx = (0.4 * 96) / 72
/** Stub barrel half-height after the CircuiTikZ 0.7209 scale; t-line uses the same width. */
export const tlineHalfHeight = 7.93703 * 0.72092312

export function tlineBodyLength(placementDistance: number, scale = 1): number {
	const distance = placementDistance / (scale || 1)
	const minBody = 4 * tlineHalfHeight
	if (distance <= minBody) return Math.max(distance, minBody)
	return Math.max(minBody, distance - 2 * gridStep)
}

/** Coaxial capsule of length `body` centered on the origin, matching the stub's narrower width. */
export function tlineBarrelPath(body: number, half = tlineHalfHeight): string {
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
		`M${right} ${-half}`,
		`A${rx} ${half} 0 0 0 ${right} ${half}`,
	].join("")
}
