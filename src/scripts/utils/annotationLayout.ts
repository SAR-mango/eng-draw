export type AnnotationSize = { w: number; h: number }
export type AnnotationPoint = { x: number; y: number }
export type AnnotationBody = { x: number; y: number; x2: number; y2: number; cx: number; cy: number }

/**
 * Width of a label or value box. The label and the value of one part share this width, taken from
 * the wider string. It is a multiple of two snap steps, so the center and both edges sit on the
 * same grid and the two boxes can be lined up exactly.
 */
export function annotationFrameWidth(inkWidth: number, step: number): number {
	const raw = Math.max(14, inkWidth + 6)
	const quantum = step * 2
	if (!(quantum > 0)) return raw
	return Math.ceil((raw - 1e-6) / quantum) * quantum
}

export type AnnotationInkBox = { x: number; y: number; x2: number; y2: number; cx: number; cy: number }

/** Shift already-drawn glyphs so they sit on the alignment the user chose. */
export function annotationInkShift(
	align: "left" | "center" | "right",
	justify: "top" | "center" | "bottom",
	box: AnnotationInkBox,
	ink: AnnotationInkBox,
	pad = 3
): { dx: number; dy: number } {
	const dx =
		align === "left" ? box.x + pad - ink.x
		: align === "right" ? box.x2 - pad - ink.x2
		: box.cx - ink.cx
	const dy =
		justify === "top" ? box.y + pad - ink.y
		: justify === "bottom" ? box.y2 - pad - ink.y2
		: box.cy - ink.cy
	return { dx, dy }
}

/** Return the column a dragged field belongs to. Keep a central band above and below a horizontal body. */
export function annotationSide(dx: number, halfWidth: number, horizontal: boolean, step: number): -1 | 0 | 1 {
	const deadBand = horizontal ? Math.max(step, halfWidth * 0.7) : step / 2
	return (
		Math.abs(dx) <= deadBand ? 0
		: dx < 0 ? -1
		: 1
	)
}

/** Layout in world coordinates. The physical clearance stays the same at finer grid subdivisions. */
export function annotationLayout(options: {
	body: AnnotationBody
	vertical: boolean
	side?: 1 | -1
	label?: AnnotationSize
	value?: AnnotationSize
	step: number
	shift?: number
}): { label?: AnnotationPoint; value?: AnnotationPoint } {
	const { body, vertical, label, value, step } = options
	const side = options.side ?? 1
	const gap = (options.shift ?? 0) * step
	const snap = (n: number) => Math.round(n / step) * step
	const result: { label?: AnnotationPoint; value?: AnnotationPoint } = {}
	if (!vertical) {
		const x = snap(body.cx)
		if (label) result.label = { x, y: snap(body.y - label.h / 2 - gap) }
		if (value) result.value = { x, y: snap(body.y2 + value.h / 2 + gap) }
	} else {
		const edge = side > 0 ? body.x2 + gap : body.x - gap
		const halfPitch = label && value ? Math.max(96 / 2.54 / 4, (label.h + value.h) / 4) : 0
		if (label) result.label = { x: snap(edge + (side * label.w) / 2), y: snap(body.cy - halfPitch) }
		if (value) result.value = { x: snap(edge + (side * value.w) / 2), y: snap(body.cy + halfPitch) }
	}
	return result
}
