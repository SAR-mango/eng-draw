import assert from "node:assert/strict"
import { test } from "node:test"
import { drawingFont, drawingFonts } from "../src/scripts/utils/drawingFonts.ts"
import { buildDrawingFile, embedDrawing, ownDrawingText, readDrawingFile } from "../src/scripts/utils/drawingFile.ts"

test("legacy and unknown font selections fall back to Computer Modern", () => {
	assert.equal(drawingFont().key, "computer-modern")
	assert.equal(drawingFont("unknown").key, "computer-modern")
	assert.equal(new Set(drawingFonts.map((font) => font.key)).size, 4)
})

test("each font and fractional point size survives an editable SVG round trip", () => {
	for (const font of drawingFonts) {
		const drawing = {
			version: "0.1",
			tikzSettings: {},
			components: [{ type: "rect", text: { text: "Gain < 10 & current", fontFamily: font.key, fontSize: 13.5 } }],
		}
		const file = buildDrawingFile(drawing, "Font specimen", "light")
		const markup = embedDrawing('<svg xmlns="http://www.w3.org/2000/svg"></svg>', file)
		assert.deepEqual(readDrawingFile(markup, ownDrawingText), { svg: true, file })
		assert.ok(font.tikz.startsWith("\\"))
		assert.ok(!font.tikz.startsWith("\\\\"), "font selection must be a LaTeX command, not a line break")
	}
})
