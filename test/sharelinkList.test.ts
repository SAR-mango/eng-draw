import assert from "node:assert/strict"
import { test } from "node:test"
import {
	AnySharelink,
	cleanDesignName,
	componentsText,
	countText,
	deleteQuestion,
	drawingName,
	filterSharelinks,
	formatBytes,
	lastSaved,
	savedWhen,
	shareUrl,
	sharelinkTotals,
} from "../src/scripts/utils/sharelinkList.ts"

const share = (id: string, owner: string | null, designName: string, components: number, bytes = 100): AnySharelink => ({
	id,
	created: "2026-11-11T17:20:00+00:00",
	owner,
	summary: { designName, components },
	bytes,
})

test("a drawing is named by its design name, else Untitled drawing", () => {
	assert.equal(drawingName({ designName: "Power path", components: 3 }), "Power path")
	assert.equal(drawingName({ designName: "  ", components: 3 }), "Untitled drawing")
	assert.equal(drawingName(null), "Untitled drawing")
	assert.equal(drawingName({ designName: 7 as unknown as string, components: 1 }), "Untitled drawing")
	assert.equal(componentsText({ designName: "", components: 1 }), "1 component")
	assert.equal(componentsText({ designName: "", components: 6 }), "6 components")
	assert.equal(componentsText(null), "0 components")
	assert.equal(countText(1, "sharelink"), "1 sharelink")
	assert.equal(countText(0, "sharelink"), "0 sharelinks")
})

test("sizes read in bytes, KB, MB, and GB", () => {
	assert.equal(formatBytes(0), "0 B")
	assert.equal(formatBytes(1023), "1023 B")
	assert.equal(formatBytes(1536), "1.5 KB")
	assert.equal(formatBytes(20 * 1024), "20 KB")
	assert.equal(formatBytes(3.25 * 1024 * 1024), "3.3 MB")
	assert.equal(formatBytes(5 * 1024 ** 4), "5120 GB")
})

test("a sharelink address is the page folder with ?share=", () => {
	assert.equal(shareUrl("AbCdEfGhIjKl-_01", { origin: "https://eng-draw.example", pathname: "/" }), "https://eng-draw.example/?share=AbCdEfGhIjKl-_01")
	assert.equal(shareUrl("AbCdEfGhIjKl-_01", { origin: "http://127.0.0.1:8080", pathname: "/sharelinks.html" }), "http://127.0.0.1:8080/?share=AbCdEfGhIjKl-_01")
	assert.equal(shareUrl("AbCdEfGhIjKl-_01", { origin: "http://h", pathname: "/app/index.html" }), "http://h/app/?share=AbCdEfGhIjKl-_01")
})

test("the filter matches the id, the person, and the design name, ignoring case", () => {
	const shares = [share("AAAAAAAAAAAAAAAA", "ann@example.com", "Power path", 3), share("BBBBBBBBBBBBBBBB", null, "", 1)]
	assert.deepEqual(filterSharelinks(shares, "").map((s) => s.id), ["AAAAAAAAAAAAAAAA", "BBBBBBBBBBBBBBBB"])
	assert.deepEqual(filterSharelinks(shares, " POWER ").map((s) => s.id), ["AAAAAAAAAAAAAAAA"])
	assert.deepEqual(filterSharelinks(shares, "ann@").map((s) => s.id), ["AAAAAAAAAAAAAAAA"])
	assert.deepEqual(filterSharelinks(shares, "bbbb").map((s) => s.id), ["BBBBBBBBBBBBBBBB"])
	assert.deepEqual(filterSharelinks(shares, "untitled").map((s) => s.id), ["BBBBBBBBBBBBBBBB"])
	assert.deepEqual(filterSharelinks(shares, "nothing"), [])
})

test("the totals line and the delete question", () => {
	const shares = [share("AAAAAAAAAAAAAAAA", "ann@example.com", "Power path", 3, 2048), share("BBBBBBBBBBBBBBBB", null, "", 1, 512)]
	assert.equal(sharelinkTotals(shares, 2560), "2 sharelinks, 2.5 KB stored; 1 saved without a sign-in.")
	assert.equal(sharelinkTotals([shares[0]], 2048), "1 sharelink, 2.0 KB stored.")
	assert.equal(sharelinkTotals([], 0), "0 sharelinks, 0 B stored.")
	const when = savedWhen(shares[0].created)
	assert.ok(when.includes("2026"), when)
	assert.equal(savedWhen("not a time"), "")
	assert.equal(
		deleteQuestion(shares[0]),
		`Delete the sharelink saved ${when}, saved by ann@example.com?\nPower path (3 components)\n\nIts link stops working. Drawings already open from it stay as they are.`
	)
	assert.equal(
		deleteQuestion({ id: "BBBBBBBBBBBBBBBB", created: shares[1].created, summary: null }),
		`Delete the sharelink saved ${when}?\nUntitled drawing (0 components)\n\nIts link stops working. Drawings already open from it stay as they are.`
	)
})

test("a sharelink saved over shows the time of that save", () => {
	const made = { id: "AAAAAAAAAAAAAAAA", created: "2026-11-11T17:20:00+00:00", summary: null }
	assert.equal(lastSaved(made), made.created)
	assert.equal(lastSaved({ ...made, updated: null }), made.created)
	const savedOver = { ...made, updated: "2026-11-17T09:05:00+00:00" }
	assert.equal(lastSaved(savedOver), savedOver.updated)
	assert.ok(deleteQuestion(savedOver).startsWith("Delete the sharelink saved " + savedWhen(savedOver.updated) + "?"))
})

test("a rename keeps one line without spaces at the ends", () => {
	assert.equal(cleanDesignName("  Power path\n rev B\t– ünïcode  "), "Power path rev B – ünïcode")
	assert.equal(cleanDesignName("   "), "")
	assert.equal(cleanDesignName("Plain"), "Plain")
})
