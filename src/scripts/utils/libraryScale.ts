import { defaultFontPt } from "./drawingFonts"
import { strokePx } from "./rfGeometry"

/**
 * Components chosen from the symbol menu are drawn at twice the authored size so a
 * default 10 pt LaTeX label is in proportion with the body. The connected terminal,
 * the open terminal, and the junction stay at their authored size.
 */
export function librarySymbolScale(tikzName: string): number {
	if (
		tikzName === "circ" ||
		tikzName === "ocirc" ||
		tikzName === "current arrow" ||
		tikzName === "jump crossing" ||
		tikzName === "summing junction" ||
		tikzName === "multiplying junction"
	)
		return 1
	return 2
}

/** SVG widths and font sizes are in local coordinates. Sources have a second, nested scale. */
export function libraryStrokePx(scale: number, artworkScale = 1): number {
	return strokePx / (Math.abs(scale) * artworkScale)
}

export function libraryGlyphPt(tikzName: string, artworkScale = 1): number {
	return defaultFontPt / (librarySymbolScale(tikzName) * artworkScale)
}
