import assert from "node:assert/strict"
import { test } from "node:test"
import {
	ShareTabState,
	buildShareDocument,
	chooseShareTab,
	drawingFingerprint,
	drawingOf,
	fingerprint,
	parseShareDocument,
	shareIdFromSearch,
} from "../src/scripts/utils/shareDocument.ts"

const rectangle = { type: "rect", position: { x: 1, y: 2 }, stroke: { color: "#ffffff" } }
const wire = { type: "wire", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }
const drawing = (...components: Record<string, unknown>[]) => ({ version: "0.1", tikzSettings: {}, components })

test("the share id comes from the address, and a malformed one is reported", () => {
	assert.deepEqual(shareIdFromSearch(""), { requested: false, id: null })
	assert.deepEqual(shareIdFromSearch("?tabID=2"), { requested: false, id: null })
	assert.deepEqual(shareIdFromSearch("?share=AbCdEfGhIjKl-_01"), { requested: true, id: "AbCdEfGhIjKl-_01" })
	assert.deepEqual(shareIdFromSearch("?tabID=1&share=AbCdEfGhIjKl-_01"), { requested: true, id: "AbCdEfGhIjKl-_01" })
	assert.deepEqual(shareIdFromSearch("?share=short"), { requested: true, id: null })
	assert.deepEqual(shareIdFromSearch("?share=AbCdEfGhIjKl-_01x"), { requested: true, id: null })
	assert.deepEqual(shareIdFromSearch("?share="), { requested: true, id: null })
})

test("an undo snapshot becomes a save file without its selection marks", () => {
	const snapshot = drawing({ ...rectangle, selected: true }, { ...wire, selected: false })
	assert.deepEqual(drawingOf(snapshot), drawing(rectangle, wire))
	assert.equal(JSON.stringify(drawingOf(snapshot).components[0]), JSON.stringify(rectangle))
	assert.equal(snapshot.components[0].selected, true, "the snapshot was changed")
})

test("fingerprints tell drawings apart and ignore the selection", () => {
	assert.match(fingerprint(""), /^[0-9a-f]{16}$/)
	assert.equal(fingerprint("drawing"), fingerprint("drawing"))
	assert.notEqual(fingerprint("drawing"), fingerprint("drawinh"))
	const plain = drawingFingerprint(drawing(rectangle, wire), "Power")
	assert.equal(drawingFingerprint(drawing({ ...rectangle, selected: true }, wire), "Power"), plain)
	assert.notEqual(drawingFingerprint(drawing(rectangle, wire), "Power 2"), plain)
	assert.notEqual(drawingFingerprint(drawing(wire, rectangle), "Power"), plain, "the drawing order counts")
	assert.notEqual(drawingFingerprint(drawing({ ...rectangle, stroke: { color: "#000000" } }, wire), "Power"), plain)
	assert.equal(drawingFingerprint(drawing(rectangle), undefined), drawingFingerprint(drawing(rectangle), ""))
})

test("a drawing on screen and the same drawing read back from a saved tab have one fingerprint", () => {
	// svg.js values such as SVG.Number write themselves as "0.4pt"; a saved tab keeps only their fields
	class Length {
		constructor(
			public value: number,
			public unit: string
		) {}
		toJSON() {
			return this.value + this.unit
		}
	}
	const onScreen = drawing({ ...wire, stroke: { width: new Length(0.4, "pt") }, selected: true })
	const saved = drawing({ ...wire, stroke: { width: { value: 0.4, unit: "pt" } }, selected: false })
	assert.equal(JSON.stringify(onScreen.components[0].stroke), '{"width":"0.4pt"}')
	assert.equal(drawingFingerprint(onScreen, "A"), drawingFingerprint(saved, "A"))
	assert.notEqual(drawingFingerprint(onScreen, "A"), drawingFingerprint(drawing({ ...wire, stroke: { width: { value: 0.8, unit: "pt" } } }), "A"))
})

test("a share document reads back as it was built", () => {
	const view = { x: -20.12345, y: 3.4567, width: 640.0004, height: 360, gridSubdivisions: 8 }
	const built = buildShareDocument(drawing(rectangle, wire), "Power", "light", view)
	assert.deepEqual(built.view, { x: -20.123, y: 3.457, width: 640, height: 360, gridSubdivisions: 8 })
	assert.deepEqual(parseShareDocument(JSON.parse(JSON.stringify(built))), built)
	assert.equal(buildShareDocument(drawing(rectangle), undefined, "dark", null).designName, "")
})

test("a damaged share document is refused, and missing details get defaults", () => {
	const good = buildShareDocument(drawing(rectangle), "A", "dark", null)
	assert.throws(() => parseShareDocument(null), /not an eng-draw drawing/)
	assert.throws(() => parseShareDocument({ ...good, kind: "schematic-pdf-share" }), /not an eng-draw drawing/)
	assert.throws(() => parseShareDocument({ ...good, version: 2 }), /not an eng-draw drawing/)
	assert.throws(() => parseShareDocument({ ...good, drawing: { components: "x" } }), /has no drawing/)
	assert.throws(() => parseShareDocument({ ...good, drawing: { components: [1] } }), /has no drawing/)
	assert.throws(() => parseShareDocument({ ...good, drawing: { components: [] } }), /drawing is empty/)
	const sparse = parseShareDocument({ kind: "eng-draw-share", version: 1, drawing: { components: [rectangle] } })
	assert.equal(sparse.designName, "")
	assert.equal(sparse.theme, "dark")
	assert.equal(sparse.view, null)
	assert.deepEqual(sparse.drawing, { version: "", tikzSettings: {}, components: [rectangle] })
	for (const view of [{ x: 0, y: 0, width: 0, height: 10 }, { x: "1", y: 0, width: 5, height: 5 }, [1, 2, 3, 4]]) {
		assert.equal(parseShareDocument({ ...good, view }).view, null, JSON.stringify(view))
	}
	assert.equal(parseShareDocument({ ...good, view: { x: 0, y: 0, width: 5, height: 5 } }).view.gridSubdivisions, 0)
})

test("a sharelink opens in its own tab and never replaces another drawing", () => {
	const id = "AbCdEfGhIjKl-_01"
	const shown = drawing(rectangle, wire)
	const share = { id, created: "2026-11-10T01:00:00+00:00", fingerprint: drawingFingerprint(shown, "Power") }
	const tab = (fields: Partial<ShareTabState> & { id: number }): ShareTabState => ({
		open: "false",
		data: drawing(rectangle),
		...fields,
	})
	const own = tab({ id: 0 })
	const edited = tab({ id: 3, share, designName: "Power", data: drawing(rectangle) })
	const unchanged = tab({ id: 4, share, designName: "Power", data: shown })

	// a fresh visit: the drawing of every other tab stays; the new tab takes the first free id
	assert.deepEqual(chooseShareTab([own, tab({ id: 2 })], id, false, true), { tabID: 1, load: true })
	assert.deepEqual(chooseShareTab([], id, false, true), { tabID: 0, load: true })
	// a closed empty tab is used before a new one
	assert.deepEqual(chooseShareTab([own, tab({ id: 1, data: drawing() })], id, false, true), { tabID: 1, load: true })
	// a tab that still shows the unchanged sharelink is reused; an edited copy is kept and not reused
	assert.deepEqual(chooseShareTab([own, edited, unchanged], id, false, true), { tabID: 4, load: false })
	assert.deepEqual(chooseShareTab([own, edited], id, false, true), { tabID: 1, load: true })
	// a reload goes back to the tab with the edits
	assert.deepEqual(chooseShareTab([own, edited], id, true, true), { tabID: 3, load: false })
	assert.deepEqual(chooseShareTab([own, edited], id, true, false), { tabID: 3, load: false })
	// tabs open in another window are never taken
	assert.deepEqual(chooseShareTab([{ ...edited, open: "true" }], id, true, true), { tabID: 0, load: true })
	// except the tab this browser tab showed before its reload, when the save at unload did not mark it closed
	assert.deepEqual(chooseShareTab([own, { ...edited, open: "true" }], id, true, true, 3), { tabID: 3, load: false })
	assert.deepEqual(chooseShareTab([own, { ...edited, open: "true" }], id, false, true, 3), { tabID: 1, load: true })
	assert.deepEqual(chooseShareTab([{ ...own, open: "true" }, edited], id, true, true, 0), { tabID: 3, load: false })
	// the server did not return the sharelink and no tab holds it
	assert.equal(chooseShareTab([own], id, false, false), null)
	assert.equal(chooseShareTab([own, edited], id, false, false), null)
	assert.deepEqual(chooseShareTab([own, unchanged], id, false, false), { tabID: 4, load: false })
})
