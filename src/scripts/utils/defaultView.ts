/** One centimetre in SVG user units, at 96 CSS pixels per inch. */
export const userUnitsPerCm = 96 / 2.54

/** A bit closer than the old zoom of 2, so a centimetre of grid is easy to see on a 14" MacBook Pro. */
export const defaultZoom = 2.15

const defaultOriginLeftCm = 2
const defaultOriginBottomCm = 2

export type DefaultView = {
	zoom: number
	x: number
	y: number
	width: number
	height: number
}

/**
 * View box for a canvas of `widthPx` by `heightPx`. The origin sits in the lower left, with about
 * two centimetres of grid to its left and below it. On a small canvas those margins shrink so the axes stay on screen.
 */
export function defaultView(widthPx: number, heightPx: number): DefaultView {
	const zoom = defaultZoom
	const width = widthPx / zoom
	const height = heightPx / zoom
	const leftPx = Math.min(defaultOriginLeftCm * userUnitsPerCm * zoom, widthPx * 0.45)
	const bottomPx = Math.min(defaultOriginBottomCm * userUnitsPerCm * zoom, heightPx * 0.45)
	return { zoom, x: -leftPx / zoom, y: bottomPx / zoom - height, width, height }
}
