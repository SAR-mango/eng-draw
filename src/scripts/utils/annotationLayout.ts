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

/**
 * Where an automatic label and value sit relative to a symbol body.
 * Horizontal parts keep both centered on the body, the label touching the top and the value the bottom.
 * Vertical parts keep them in a column beside the body, sharing the edge nearer the symbol,
 * with the label above the value.
 * `shift` steps the pair further out when the first spot is blocked.
 */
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
	const shift = options.shift ?? 0
	const gap = shift * step
	const between = step
	const result: { label?: AnnotationPoint; value?: AnnotationPoint } = {}

	if (!vertical) {
		// One and a half minor squares above and below the center: the spacing in the reference drawing.
		const rise = step * 3 + shift * step
		const x = body.cx
		if (label) result.label = { x, y: body.cy - rise }
		if (value) result.value = { x, y: body.cy + rise }
		return result
	}

	const edge = side > 0 ? body.x2 + gap : body.x - gap
	const labelH = label?.h ?? 0
	const valueH = value?.h ?? 0
	const stack = labelH + (label && value ? between : 0) + valueH
	const top = body.cy - stack / 2
	if (label) {
		const x = side > 0 ? edge + label.w / 2 : edge - label.w / 2
		result.label = { x, y: top + labelH / 2 }
	}
	if (value) {
		const x = side > 0 ? edge + value.w / 2 : edge - value.w / 2
		const y = label ? top + labelH + between + valueH / 2 : top + valueH / 2
		result.value = { x, y }
	}
	return result
}
