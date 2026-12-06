import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const files = {
	favicon: fileURLToPath(new URL("../src/icons/favicon.svg", import.meta.url)),
	alternate: fileURLToPath(new URL("../src/icons/favicon_alternate.svg", import.meta.url)),
	page: fileURLToPath(new URL("../src/pages/index.html", import.meta.url)),
}

function brandMarkup(text) {
	const start = text.indexOf('id="brand"')
	assert.ok(start >= 0, "brand mark")
	const svgStart = text.indexOf("<svg", start)
	const svgEnd = text.indexOf("</svg>", svgStart)
	return text.slice(svgStart, svgEnd)
}

for (const [name, path] of Object.entries(files)) {
	test(`${name} pencil has no filled body circle`, () => {
		const text = readFileSync(path, "utf8")
		const markup = name === "page" ? brandMarkup(text) : text
		assert.doesNotMatch(markup, /<circle/i)
		assert.doesNotMatch(markup, /cx=["']17\.5["']/)
		assert.match(markup, /M4 15V4H15/)
		assert.match(markup, /m8 27 3-9L24 5l5 5-13 13Z/)
		assert.match(markup, /m11 18 5 5/)
	})
}

test("tab icon links include the SVG and 32px PNG pencil", () => {
	const text = readFileSync(files.page, "utf8")
	assert.match(text, /rel="icon"[^>]*href="\.\.\/icons\/favicon\.svg"/)
	assert.match(text, /rel="icon"[^>]*href="\.\.\/icons\/favicon-32\.png"/)
	assert.match(text, /rel="icon"[^>]*href="\.\.\/icons\/favicon\.ico"/)
})
