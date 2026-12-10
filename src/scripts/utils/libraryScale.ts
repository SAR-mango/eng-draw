/**
 * Components chosen from the symbol menu are drawn at twice the authored size so a
 * default 10 pt LaTeX label is in proportion with the body. The connected terminal,
 * the open terminal, and the junction stay at their authored size.
 */
export function librarySymbolScale(tikzName: string): number {
	if (
		tikzName === "circ" ||
		tikzName === "ocirc" ||
		tikzName === "summing junction" ||
		tikzName === "multiplying junction"
	)
		return 1
	return 2
}

/** Authored glyph size, in pt, that becomes 10 pt after `librarySymbolScale` is applied. */
export function libraryGlyphPt(tikzName: string): number {
	return 10 / librarySymbolScale(tikzName)
}
