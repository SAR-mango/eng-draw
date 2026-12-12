export const defaultFontPt = 10

/** Bundled fonts used for drawing text; keys are stable save-file identifiers. */
export const drawingFonts = [
	{ key: "computer-modern", name: "LaTeX (Computer Modern)", family: "Computer Modern Serif" },
	{ key: "times", name: "Times (TeX Gyre Termes)", family: "TeX Gyre Termes" },
	{
		key: "helvetica",
		name: "Helvetica (TeX Gyre Heros)",
		family: "TeX Gyre Heros",
	},
	{
		key: "courier",
		name: "Courier (TeX Gyre Cursor)",
		family: "TeX Gyre Cursor",
	},
]
export type DrawingFont = (typeof drawingFonts)[number]

export function drawingFont(key?: string): DrawingFont {
	return drawingFonts.find((font) => font.key === key) ?? drawingFonts[0]
}
