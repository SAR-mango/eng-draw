const assert = require("node:assert/strict")
const path = require("node:path")

module.exports = async ({ page, pick, save, load, errors, output }) => {
	const press = (key) => page.keyboard.press(key)
	const click = (x, y) => page.mouse.click(x, y)
	const clear = () => click(100, 850)
	const parts = () =>
		page.evaluate(() =>
			window.mainController.circuitComponents.filter((c) => !c.annotationHost).map((c) => c.toJson())
		)
	const refs = async () =>
		(await parts()).filter((c) => c.id === "american resistor").map((c) => c.annotation?.label?.text)
	const continuous = page.locator("#continuousAnnotation")
	const run = page.locator("#runAnnotation")
	const dialog = page.locator("#annotationDialog")
	const apply = dialog.locator("button[value=apply]")

	await pick("Resistor")
	await page.mouse.move(560, 340)
	const preview = () =>
		page.evaluate(() => {
			const part = window.mainController.circuitComponents.find((c) => c.fixedPins && !c.isPlaced)
			const markers = Array.from(document.querySelectorAll("#canvas [data-snap-indicator]"), (node) => {
				const box = node.getBBox()
				return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
			})
			const tips = part.toJson().points
			return {
				vertical: tips[0].x === tips[1].x,
				marked: tips.every((tip) => markers.some((m) => Math.hypot(tip.x - m.x, tip.y - m.y) < 0.001)),
			}
		})
	assert.deepEqual(await preview(), { vertical: true, marked: true })
	await press("r")
	assert.deepEqual(await preview(), { vertical: false, marked: true })
	await click(560, 340)
	await click(780, 340)
	await press("Escape")
	const initial = await parts()
	assert.equal(initial.length, 2)
	for (const part of initial) {
		assert.equal(part.fixedPins, true)
		assert.equal(part.points[0].y, part.points[1].y)
	}
	assert.equal(
		await page.evaluate(() => window.mainController.circuitComponents[1].getAdjustmentHandleElements().length),
		0
	)
	await clear()
	if (!(await page.locator("#properties").isVisible())) await page.locator("#propertyEditorButton").click()
	assert.equal(await continuous.isChecked(), true)
	await page.click("#annotateRows")
	assert.deepEqual(await refs(), ["$R_{1}$", "$R_{2}$"])
	await continuous.uncheck()
	await press("Control+z")
	assert.equal(await continuous.isChecked(), true)
	await press("Control+Shift+z")
	assert.equal(await continuous.isChecked(), false)
	await pick("Resistor")
	await click(320, 340)
	await press("Escape")
	await clear()
	assert.deepEqual(await refs(), ["$R_{1}$", "$R_{2}$", undefined])
	await page.screenshot({ path: path.join(output, "manual.png") })
	const saved = await save()
	assert.equal(saved.data.drawing.continuousAnnotation, false)
	await load(saved.destination)
	await clear()
	assert.equal(await continuous.isChecked(), false)
	assert.deepEqual(await refs(), ["$R_{1}$", "$R_{2}$", undefined])
	await run.click()
	assert.ok(await dialog.locator('[value="keep"]').isChecked())
	await page.click("#annotationCancel")
	assert.deepEqual(await refs(), ["$R_{1}$", "$R_{2}$", undefined])
	await run.click()
	await apply.click()
	assert.deepEqual(await refs(), ["$R_{2}$", "$R_{3}$", "$R_{1}$"])
	await click(320, 340)
	await page.locator('#properties textarea[placeholder="label"]').fill("Custom")
	await clear()
	await run.click()
	await apply.click()
	assert.equal((await refs())[2], "Custom")
	await run.click()
	await dialog.locator('[value="reset"]').check()
	await apply.click()
	assert.deepEqual(await refs(), ["$R_{2}$", "$R_{3}$", "$R_{1}$"])
	await continuous.check()
	await pick("Resistor")
	await click(180, 340)
	await press("Escape")
	assert.deepEqual(await refs(), ["$R_{3}$", "$R_{4}$", "$R_{2}$", "$R_{1}$"])

	// The capacitor plates have a fractional separation. Both tips still land on the grid.
	await pick("Capacitor")
	await press("r")
	await click(560, 650)
	await press("Escape")
	const cap = (await parts()).at(-1)
	const grid = 96 / 2.54 / 4
	assert.ok(Math.abs(cap.points[1].x - cap.points[0].x - 4 * grid) < 0.001)
	const ends = await page.evaluate(
		(points) =>
			points.map(({ x, y }) => {
				const p = new DOMPoint(x, y).matrixTransform(document.querySelector("#canvas").getScreenCTM())
				return [p.x, p.y]
			}),
		cap.points
	)
	for (const [i, [x, y]] of ends.entries()) {
		await press("w")
		await click(x, y)
		await click(i ? 760 : 360, y)
		await press("Enter")
		await press("Escape")
		assert.deepEqual((await parts()).at(-1).points[0], cap.points[i])
	}
	// The first fixed-pin release saved capacitors with a 2.4-step span. Do not disconnect their wires.
	const oldTips = [-1.2, 1.2].map((offset) => ({ x: +(grid * (20 + offset)).toFixed(3), y: -100 }))
	const oldWire = { type: "wire", points: [oldTips[1], { x: 280, y: -100 }], directions: ["--"] }
	await load({
		name: "previous.json",
		mimeType: "application/json",
		buffer: Buffer.from(
			JSON.stringify({
				version: "0.1",
				tikzSettings: {},
				components: [
					{ type: "path", id: "capacitor", symbolVersion: 2, fixedPins: true, points: oldTips },
					oldWire,
				],
			})
		),
	})
	const [previous, wire] = await parts()
	assert.deepEqual(previous.points, oldTips)
	assert.deepEqual(previous.points[1], wire.points[0])
	assert.deepEqual(errors, [])
	console.log(
		"PASS: Rigid placement, repeated rotation, pin snapping, manual numbering, keep/reset, undo and SVG reload."
	)
}
