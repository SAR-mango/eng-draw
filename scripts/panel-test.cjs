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
	await page.screenshot({ path: path.join(output, "transistors.png") })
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
