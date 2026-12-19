const assert = require("node:assert/strict")
const path = require("node:path")
module.exports = async ({ page, pick, errors, output }) => {
	const panel = page.locator("#properties")
	const check = async (name) => {
		for (const width of [1440, 768, 375, 1280]) {
			await page.setViewportSize({ width, height: 800 })
			await page.evaluate(
				() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
			)
			const info = await panel.evaluate((p) => {
				const content = p.querySelector("#properties-content")
				const clipped = [...p.querySelectorAll("button, .btn, .input-group-text, .color-line")].filter(
					(e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1
				)
				return {
					overflow: content.scrollWidth - content.clientWidth,
					clipped: clipped.map((e) => e.innerText),
					h: content.scrollHeight,
				}
			})
			assert.ok(info.overflow <= 1 && !info.clipped.length, name + " at " + width + " " + JSON.stringify(info))
			if (width === 1440) {
				console.log(name, info.h)
				await panel.screenshot({ path: path.join(output, name + ".png") })
			}
		}
	}
	await check("general")
	await pick("NPN")
	await page.mouse.click(320, 320)
	await page.keyboard.press("Escape")
	await check("npn")
	await pick("PNP")
	await page.mouse.click(470, 320)
	await page.keyboard.press("Escape")

	await page.mouse.click(100, 100)
	await check("settings")
	for (const width of [1440, 768, 375, 1280]) {
		await page.setViewportSize({ width, height: 800 })
		const sizes = await panel
			.locator(".subdivision-toggle button")
			.evaluateAll((buttons) => buttons.map((b) => [b.offsetWidth, b.offsetHeight]))
		assert.equal(sizes.length, 3)
		assert.ok(await panel.locator("#runAnnotation").isVisible())
		assert.ok(await panel.locator("#clearAnnotations").isHidden())
		for (const [w, h] of sizes) {
			assert.ok(h >= 32 && h === sizes[0][1] && Math.abs(w - sizes[0][0]) <= 1)
		}
	}
	await page.mouse.click(470, 320)
	const order = () => page.evaluate(() => window.mainController.circuitComponents.map((c) => c.templateName))
	assert.deepEqual(await order(), ["npn", "pnp"])
	await panel.getByRole("button", { name: "Send to back" }).click()
	assert.deepEqual(await order(), ["pnp", "npn"])
	await panel.getByRole("button", { name: "Bring to front" }).click()
	assert.deepEqual(await order(), ["npn", "pnp"])
	await panel.getByRole("button", { name: "Rotate 90° clockwise" }).click()
	const pins = await page.evaluate(() =>
		window.mainController.circuitComponents.at(-1).snappingPoints.map((p) => [p.x, p.y])
	)
	assert.equal(pins.length, 3)
	for (const xy of pins)
		for (const n of xy) assert.ok(Math.abs(n / (96 / 2.54 / 4) - Math.round(n / (96 / 2.54 / 4))) < 0.001)
	await panel.getByRole("button", { name: "Rotate 90° counterclockwise" }).click()
	for (const [title, x] of [
		["NMOS", 620],
		["PMOS", 770],
	]) {
		await pick(title)
		await page.mouse.click(x, 320)
		await page.keyboard.press("Escape")
		const geometry = await page.evaluate(() => {
			const part = window.mainController.circuitComponents.at(-1)
			const group = part.toJson()
			const edge = group.components.find((w) => w.startArrow || w.endArrow)
			const tip = edge.startArrow ? edge.points[0] : edge.points.at(-1)
			const triangle = part.visualization.node.querySelector("path[stroke=none]:not([fill=transparent])")
			const matrix = triangle.getCTM()
			const actual = new DOMPoint(1, 0.5)
				.matrixTransform(matrix)
				.matrixTransform(document.querySelector("#canvas").getCTM().inverse())
			const box = triangle.getBoundingClientRect()
			return {
				terminals: part
					.getSnappingInfo()
					.trackedSnappingPoints.map((p) => [
						Math.round((p.x - part.position.x) / (96 / 2.54 / 4)),
						Math.round((p.y - part.position.y) / (96 / 2.54 / 4)),
					]),
				widths: group.components.map((w) => String(w.stroke.width)),
				arrow: edge.startArrow ?? edge.endArrow,
				error: Math.hypot(actual.x - tip.x, actual.y - tip.y),
				ratio: box.width / box.height,
			}
		})
		assert.deepEqual(geometry.terminals, [
			[-1, 0],
			[1, -1],
			[1, 1],
		])
		assert.deepEqual(geometry.widths, ["0.8pt", "0.8pt", "0.4pt", "0.4pt"])
		assert.equal(geometry.arrow, "current")
		assert.ok(geometry.error < 0.002 && Math.abs(geometry.ratio - 1.5) < 0.001, JSON.stringify(geometry))
	}
	await page.mouse.click(120, 120)
	await page.screenshot({
		path: path.join(output, "transistors.png"),
		clip: { x: 260, y: 240, width: 600, height: 160 },
	})
	await page.locator("#modeText").click()
	await page.mouse.click(235, 455)
	await page.mouse.click(605, 580)
	await page.keyboard.press("Escape")
	const text = page.locator('#properties textarea[placeholder="text"]')
	const before = await text.boundingBox()
	await text.fill("First\nSecond\nThird")
	assert.ok((await text.boundingBox()).height > before.height)
	await text.blur()
	await check("rectangle")
	await page.keyboard.press("Control+a")
	await check("selection")
	await page.locator("#propertyEditorButton").click()
	await check("editor")
	assert.deepEqual(errors, [])
	console.log("PASS: Compact panels, text growth and responsive controls.")
}
