import assert from "node:assert/strict"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import TextToSVG from "text-to-svg"

for (const font of ["ComputerModern", "Times", "Helvetica", "Courier"]) {
	test(`${font} loads and exports paths at fractional and scaled point sizes`, () => {
		const converter = TextToSVG.loadSync(fileURLToPath(new URL(`../src/fonts/${font}.otf`, import.meta.url)))
		const small = converter.getMetrics("Drawing AV 123", { fontSize: 13.5 })
		const large = converter.getMetrics("Drawing AV 123", { fontSize: 27 })
		assert.ok(small.width > 0)
		assert.ok(Math.abs(large.width / small.width - 2) < 1e-8)
		for (const fontSize of [4, 13.5, 72]) {
			const path = converter.getD("Drawing < & > 123", { x: 12, y: 24, fontSize, anchor: "center baseline" })
			assert.match(path, /^M/)
			assert.doesNotMatch(path, /NaN|Infinity/)
		}
	})
}
