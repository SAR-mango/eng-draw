import assert from "node:assert/strict"
import { test } from "node:test"
import {
	LoadError,
	buildDrawingFile,
	drawingMetadata,
	embedDrawing,
	escapeXmlText,
	ownDrawingText,
	parseDrawingFile,
	readDrawingFile,
	svgFileText,
	unescapeXmlText,
} from "../src/scripts/utils/drawingFile.ts"

const drawing = {
	annotationMode: "columns" as const,
	version: "0.1",
	tikzSettings: { voltages: "american" },
	components: [
		{ type: "rect", position: { x: 1, y: 2 }, size: { x: 40, y: 20 }, text: { text: "A < B & C > D ]]> \"q\" 'a' – ünïcode\u00a0nbsp" } },
		{ type: "wire", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], segmentLabels: [{ segment: 0, text: "</eng-draw:drawing>" }] },
	],
}
const picture = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text>A &lt; B</text></svg>'

test("manual numbering survives SVG reload and older drawings keep the default", () => {
	const file = buildDrawingFile(drawing, "Circuit", "light")
	assert.equal(parseDrawingFile(file).drawing.continuousAnnotation, undefined)
	file.drawing.continuousAnnotation = false
	const markup = embedDrawing(picture, file)
	assert.deepEqual(readDrawingFile(svgFileText(markup), ownDrawingText), { svg: true, file })
})

test("the drawing goes into the picture's metadata, escaped, and comes back unchanged", () => {
	const file = buildDrawingFile(drawing, "Power path", "dark")
	const markup = embedDrawing(picture, file)
	assert.ok(markup.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text>A &lt; B</text><metadata>'))
	assert.ok(markup.endsWith("</eng-draw:drawing></metadata></svg>"))
	assert.ok(!markup.slice(markup.indexOf("<metadata>")).includes("]]>"), "no raw ]]> after the escape")
	assert.equal(markup.split("</eng-draw:drawing>").length, 2, "the label text cannot close the element")
	const text = ownDrawingText(markup)
	assert.deepEqual(JSON.parse(text), file)
	assert.deepEqual(readDrawingFile(svgFileText(markup), ownDrawingText), { svg: true, file })
})

test("escaping and unescaping", () => {
	assert.equal(escapeXmlText("a<b>&c"), "a&lt;b&gt;&amp;c")
	assert.equal(unescapeXmlText("a&lt;b&gt;&amp;c&quot;&apos;&#160;&#xA0;&nbsp;"), "a<b>&c\"'\u00a0\u00a0&nbsp;")
	assert.equal(unescapeXmlText(escapeXmlText("&amp;lt;")), "&amp;lt;")
	assert.ok(drawingMetadata(buildDrawingFile(drawing, "", "light")).startsWith('<metadata><eng-draw:drawing xmlns:eng-draw="urn:eng-draw:drawing">'))
})

test("an .svg file is written with the XML declaration once", () => {
	assert.equal(svgFileText("<svg/>"), '<?xml version="1.0" encoding="UTF-8"?>\n<svg/>')
	assert.equal(svgFileText('<?xml version="1.0"?><svg/>'), '<?xml version="1.0"?><svg/>')
	assert.throws(() => embedDrawing("<g/>", buildDrawingFile(drawing, "", "dark")), /closing svg tag/)
})

test("older .json save files load as before", () => {
	assert.deepEqual(readDrawingFile(JSON.stringify(drawing, null, 4), ownDrawingText), { svg: false, saveData: drawing })
	assert.deepEqual(readDrawingFile("\uFEFF  " + JSON.stringify([{ type: "rect" }]), ownDrawingText), { svg: false, saveData: [{ type: "rect" }] })
})

test("files that are not drawings are refused with a message", () => {
	const refused = (text: string, pattern: RegExp) => {
		assert.throws(() => readDrawingFile(text, ownDrawingText), (error: Error) => error instanceof LoadError && pattern.test(error.message))
	}
	refused(picture, /This SVG file holds no eng-draw drawing/)
	refused("<svg><metadata><eng-draw:drawing>{not json</eng-draw:drawing></metadata></svg>", /not an eng-draw drawing/)
	refused('<svg><metadata><eng-draw:drawing>{"kind":"other","version":1}</eng-draw:drawing></metadata></svg>', /not an eng-draw drawing/)
	refused("not json at all", /not an eng-draw drawing/)
	refused("", /not an eng-draw drawing/)
})

test("the embedded data is checked; the theme and name have defaults", () => {
	const file = parseDrawingFile({ kind: "eng-draw-drawing", version: 1, drawing: { components: [] } })
	assert.deepEqual(file, { kind: "eng-draw-drawing", version: 1, drawing: { version: "", tikzSettings: {}, components: [] }, designName: "", theme: "dark" })
	assert.equal(parseDrawingFile({ ...file, theme: "light", designName: "X" }).theme, "light")
	assert.throws(() => parseDrawingFile({ ...file, drawing: { components: [1] } }), LoadError)
	assert.throws(() => parseDrawingFile({ ...file, version: 2 }), LoadError)
	// another program may add attributes or spaces; the prefix stays
	assert.equal(ownDrawingText('<eng-draw:drawing xmlns:eng-draw="x" id="d" >{}</eng-draw:drawing >'), "{}")
	assert.equal(ownDrawingText("<eng-draw:drawingx>{}</eng-draw:drawingx>"), null)
})
