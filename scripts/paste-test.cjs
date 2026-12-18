const assert = require("node:assert/strict")

// Run with node scripts/browser-test.cjs --paste.
module.exports = async function pasteTest({ page, pick, errors }) {
	const press = (key) => page.keyboard.press(key)
	const drag = async (x, y, x2, y2) => {
		await page.mouse.move(x, y)
		await page.mouse.down()
		await page.mouse.move(x2, y2, { steps: 6 })
		await page.mouse.up()
	}
	const drawing = () =>
		page.evaluate(() =>
			window.mainController.circuitComponents
				.filter((c) => !c.annotationHost)
				.map((c) => JSON.parse(JSON.stringify(c.toJson())))
		)
	const center = async () =>
		page
			.locator('#canvas use[*|href="#path_american-resistor-v2"]')
			.last()
			.evaluate((node) => {
				const rect = node.getBoundingClientRect()
				return [rect.x + rect.width / 2, rect.y + rect.height / 2]
			})
	const near = async (x, y, tolerance = 13) => {
		const [a, b] = await center()
		assert.ok(
			Math.abs(x - a) < tolerance && Math.abs(y - b) < tolerance,
			`Expected resistor near (${x}, ${y}), got (${a}, ${b})`
		)
	}
	await press("w")
	await page.mouse.click(180, 330)
	await page.mouse.click(910, 330)
	await press("Enter")
	await press("Escape")
	const wire = await drawing()
	assert.equal(wire.length, 1)
	await press("Meta+z")
	assert.deepEqual(await drawing(), [], "Undo reaches an empty drawing")
	await press("Meta+Shift+z")
	assert.deepEqual(await drawing(), wire)

	await pick("Resistor")
	await press("r")
	await page.mouse.click(300, 430)
	await press("Escape")
	const original = await drawing()
	await page.mouse.click(...(await center()))
	await press("ArrowDown")
	assert.notDeepEqual(await drawing(), original)
	await press("Control+z")
	assert.deepEqual(await drawing(), original, "Nudge is a separate undo step")
	await press("Control+Shift+z")
	assert.notDeepEqual(await drawing(), original)
	await press("Control+z")

	// Hover one lead rather than the center of a part.
	await press("Escape")
	await page.mouse.move(270, 420)
	await press("c")
	await page.mouse.move(635, 465)
	await near(665, 465)
	await press("Escape")
	assert.deepEqual(await drawing(), original)
	// The long wire runs several hundred pixels beyond the right side of the box.
	// Both shortcuts should put the boxed part of the drawing beside the pointer.
	await drag(155, 240, 400, 490)
	await press("c")
	await page.mouse.move(365, 660)
	await near(378, 706)
	await press("Escape")
	assert.deepEqual(await drawing(), original)
	await press("Meta+c")
	await press("Meta+v")
	await near(378, 706)
	await page.mouse.wheel(300, 120)
	await page.waitForFunction(() => document.querySelector("#canvas").getScreenCTM().e < 0)
	await near(378, 706)
	await page.mouse.down()
	await page.mouse.up()
	await page.mouse.move(495, 420)
	await near(508, 466)
	await page.mouse.click(495, 420)
	await press("Escape")
	const copies = await drawing()
	assert.equal(copies.length, 6, "Two placements of the same two components")
	await press("Meta+z")
	assert.equal((await drawing()).length, 4)
	await press("Meta+z")
	assert.deepEqual(await drawing(), original)
	await press("Meta+Shift+z")
	await press("Meta+Shift+z")
	assert.deepEqual(await drawing(), copies)
	await press("Escape")
	// A zoom or pan during paste must not require a mousemove before clicking.
	await page.mouse.move(410, 240)
	await press("Meta+v")
	await page.locator("#canvas").dispatchEvent("wheel", { clientX: 410, clientY: 240, deltaY: -32, ctrlKey: true })
	await near(428, 303, 20)
	await page.mouse.click(410, 240, { button: "right" })
	assert.deepEqual(await drawing(), copies)
	await press("Control+a")
	await press("m")
	await page.mouse.move(580, 595)
	await press("r")
	await press("Shift+x")
	await press("Escape")
	assert.deepEqual(await drawing(), copies, "Cancel move and transforms")
	await press("Control+z")
	assert.equal((await drawing()).length, 4)
	await press("Control+a")
	await press("Delete")
	await press("Control+Shift+z")
	assert.deepEqual(await drawing(), [], "New edits discard the redo branch")
	// Nested components should retain their attached text across paste, cancel and undo.
	for (const y of [320, 510]) {
		await pick("Resistor")
		await page.mouse.click(405, y)
		await press("Escape")
	}
	await page.mouse.click(100, 800)
	await page.click("#runAnnotation")
	await page.click("#annotationDialog button[value=apply]")
	await press("Control+a")
	await page.getByRole("button", { name: "Group", exact: true }).click()
	const grouped = await drawing()
	assert.equal(grouped.length, 1)
	assert.equal(grouped[0].components.length, 2)
	const labels = page.locator('#canvas [data-annotation="label"]')
	assert.equal(await labels.count(), 2)
	await page.mouse.move(720, 435)
	await press("m")
	await press("r")
	await press("Escape")
	assert.deepEqual(await drawing(), grouped, "Cancel preserves an annotated group")
	await press("Meta+c")
	await press("Meta+v")
	await page.mouse.click(750, 475)
	await press("Escape")
	assert.equal(await labels.count(), 2)
	const pasted = await drawing()
	assert.equal(pasted.length, 2)
	await press("Meta+z")
	assert.deepEqual(await drawing(), grouped)
	assert.equal(await labels.count(), 2)
	await press("Meta+Shift+z")
	assert.deepEqual(await drawing(), pasted)
	assert.equal(await labels.count(), 2)
	// A file can parse correctly and still contain a component this build cannot construct.
	// The valid first group should leave no orphan artwork if the next record fails.
	const loadFile = async (components, designName) => {
		const file = {
			kind: "eng-draw-drawing",
			version: 1,
			theme: "light",
			designName,
			drawing: { version: "0.1", components, tikzSettings: {} },
		}
		const markup =
			'<svg xmlns="http://www.w3.org/2000/svg"><metadata><eng-draw:drawing xmlns:eng-draw="urn:eng-draw:drawing">' +
			JSON.stringify(file) +
			"</eng-draw:drawing></metadata></svg>"
		await page
			.locator("#file-input")
			.setInputFiles({ name: "drawing.svg", mimeType: "image/svg+xml", buffer: Buffer.from(markup) })
		await page.locator("#loadJSONButton").click()
	}
	const originalName = await page.evaluate(() => window.mainController.designName.value)
	await page.locator("#loadButton").click()
	await page.locator("#loadModal").waitFor({ state: "visible" })
	await page.waitForTimeout(350)
	await loadFile([grouped[0], { type: "future-component" }], "Rejected file")
	await page.locator("#load-message").filter({ hasText: "current drawing is unchanged" }).waitFor()
	assert.deepEqual(await drawing(), pasted)
	assert.equal(await labels.count(), 2)
	assert.equal(await page.evaluate(() => window.mainController.designName.value), originalName)
	assert.equal(await page.evaluate(() => window.mainController.annotationMode), "rows")
	await loadFile(wire, "New drawing")
	await page.locator("#loadModal").waitFor({ state: "hidden" })
	assert.deepEqual(await drawing(), wire)
	await press("Meta+z")
	assert.deepEqual(await drawing(), pasted, "Retry load adds one undo step")
	assert.equal(await page.evaluate(() => window.mainController.designName.value), originalName)
	await press("Meta+z")
	assert.deepEqual(await drawing(), grouped, "Failed load leaves history intact")
	await press("Control+a")
	await press("Delete")
	// A box can touch only its closing edge or the last edge of a rotated rectangle.
	await page.locator("#modeEllipse").click()
	await page.mouse.click(600, 280)
	await page.mouse.click(800, 480)
	await press("Escape")
	await drag(885, 190, 755, 550)
	await press("Backspace")
	assert.deepEqual(await drawing(), [], "Marquee touching the right arc of an ellipse")
	await page.locator("#modeText").click()
	await page.mouse.click(235, 275)
	await page.mouse.click(435, 475)
	await press("Escape")
	await press("r")
	await drag(325, 570, 355, 430)
	await press("Backspace")
	assert.deepEqual(await drawing(), [], "Marquee touching the fourth edge of a rotated rectangle")
	assert.deepEqual(errors, [])
	console.log("PASS: Marquee paste, repeated placement, pan and zoom, cancel, nudge and undo history.")
}
