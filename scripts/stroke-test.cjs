const assert = require("node:assert/strict")
const path = require("node:path")

// Compare the rasterized sides, including the grid under the stroke. A DOM measurement
// alone cannot catch the difference between one black pixel and two gray ones.
async function profiles(page, file) {
	const png = await page.screenshot({ path: file })
	return page.evaluate(async (data) => {
		const img = new Image()
		img.src = "data:image/png;base64," + data
		await img.decode()
		const canvas = document.createElement("canvas")
		canvas.width = img.width
		canvas.height = img.height
		const ctx = canvas.getContext("2d")
		ctx.drawImage(img, 0, 0)
		const m = document.querySelector("#canvas").getScreenCTM()
		const step = (m.a * 96) / 2.54 / 4
		const d = window.devicePixelRatio
		return [4, 5, 8, 8].map((steps, index) => {
			const x = (m.e + (4 + index * 10) * step) * d
			const y = (m.f - 28 * step) * d
			const size = steps * step * d
			// Avoid grid crossings on the squares. Sample only the extreme on the ellipse.
			const mid = size / 2 + (index === 3 ? 0 : step * d * 0.38)
			return [
				[x, y + mid],
				[x + size, y + mid],
				[x + mid, y],
				[x + mid, y + size],
			].map(([cx, cy], side) => {
				const ink = []
				for (let offset = -5; offset <= 5; offset++) {
					let total = 0
					for (let along = -2; along < 2; along++) {
						const px = Math.round(cx) + (side < 2 ? offset : along)
						const py = Math.round(cy) + (side < 2 ? along : offset)
						total += 255 - ctx.getImageData(px, py, 1, 1).data[0]
					}
					ink.push(total / 4)
				}
				// The ellipse extremes lie on perpendicular grid lines. Subtract
				// their constant background across the whole sample window.
				const background = Math.min(...ink)
				const contrast = ink.map((value) => value - background)
				const peak = Math.max(...contrast)
				return {
					peak,
					width: contrast.reduce((a, b) => a + b, 0) / peak,
					half: contrast.filter((pixel) => pixel >= peak / 2).length,
				}
			})
		})
	}, png.toString("base64"))
}

module.exports = async ({ browser, testUrl, output }) => {
	for (const density of [1, 2]) {
		const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: density })
		await page.goto(testUrl)
		await page.waitForSelector("#loadingSpinner", { state: "hidden" })
		const origin = await page.locator("#canvas").evaluate((svg) => {
			const m = svg.getScreenCTM()
			return { x: m.e, y: m.f, step: (m.a * 96) / 2.54 / 4 }
		})
		assert.ok(Math.abs(origin.step - 20) < 0.001)
		for (const [index, n] of [4, 5, 8, 8].entries()) {
			await page.click(index === 3 ? "#modeEllipse" : "#modeText")
			const x = origin.x + (4 + index * 10) * 20,
				y = origin.y - 28 * 20
			await page.mouse.click(x, y)
			await page.mouse.click(x + n * 20, y + n * 20)
			await page.keyboard.press("Escape")
		}
		await page.mouse.click(80, 95)
		const drawing = () => page.evaluate(() => window.mainController.circuitComponents.map((item) => item.toJson()))
		const original = await drawing()
		assert.equal(original.length, 4)
		for (const view of ["start", "pan", "zoom", "reset"]) {
			const svg = page.locator("#canvas")
			if (view === "pan") await svg.dispatchEvent("wheel", { deltaX: 12.6, deltaY: 21.25 })
			if (view === "zoom")
				await svg.dispatchEvent("wheel", { ctrlKey: true, deltaY: -12, clientX: 600, clientY: 400 })
			if (view === "reset") await page.click("#resetViewButton")
			const step = await svg.evaluate((svg) => (svg.getScreenCTM().a * 96) / 2.54 / 4)
			assert.ok(Math.abs(step - (view === "zoom" ? 23 : 20)) < 0.001)
			for (const grid of [false, true]) {
				await page.locator("#grid").evaluate((paper, on) => (paper.style.display = on ? "" : "none"), grid)
				const file = path.join(output, `${density}x-${view}-${grid}.png`)
				const shapes = await profiles(page, file)
				for (const [index, sides] of shapes.entries()) {
					const diagnostic = file + " shape " + index + " " + JSON.stringify(sides)
					assert.ok(
						sides.every((s) => s.peak > 205),
						diagnostic
					)
					assert.equal(new Set(sides.map((s) => s.half)).size, 1, diagnostic)
					const widths = sides.map((s) => s.width)
					// Major and minor grid lines contribute different gray shoulders.
					const tolerance =
						index === 3 ? 0.32
						: grid ? 0.22
						: 0.025
					assert.ok(Math.max(...widths) - Math.min(...widths) < tolerance, diagnostic)
				}
			}
			assert.deepEqual(await drawing(), original)
		}
		await page.close()
	}
	console.log("PASS: 1x and 2x square sides and ellipse extremes with and without grid, pan, zoom and reset.")
}
