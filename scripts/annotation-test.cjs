const assert = require("node:assert/strict")
const path = require("node:path")

module.exports = async ({ page, pick, save, load, errors, output, drag }) => {
	const key = (text) => page.keyboard.press(text)
	const clear = () => page.mouse.click(95, 875)
	const drawing = () =>
		page.evaluate(() => ({
			annotationMode: window.mainController.annotationMode,
			components: window.mainController.circuitComponents
				.filter((c) => !c.annotationHost)
				.map((c) => JSON.parse(JSON.stringify(c.toJson()))),
		}))
	const label = page.locator('#canvas [data-annotation="label"]')
	const field = (role) => page.locator('#properties textarea[placeholder="' + role + '"]')
	const auto = page.getByRole("switch", { name: "Auto number" })
	const dialog = page.locator("#annotationDialog")
	const mode = async (id, options = {}) => {
		await clear()
		await page.locator("#annotate" + id).click()
		if (options.override) await dialog.locator("#annotationOverride").check()
		if (options.reset) await dialog.locator('[value="reset"]').check()
		if (options.cancel) await dialog.locator("#annotationCancel").click()
		else if (await dialog.isVisible()) await dialog.locator("button[value=apply]").click()
		await dialog.waitFor({ state: "hidden" })
	}
	const checkGrid = (part) => {
		const unit = 96 / 2.54 / 8
		for (const role of ["label", "value"]) {
			const box = part.annotation[role]
			if (!box) continue
			for (const axis of ["x", "y"]) {
				const center = part.position?.[axis] ?? (part.points[0][axis] + part.points[1][axis]) / 2
				const cell = (center + box["d" + axis]) / unit
				assert.ok(Math.abs(cell - Math.round(cell)) < 0.001, JSON.stringify(part))
			}
		}
	}
	await key("Meta+a")
	await key("Delete")
	await pick("Resistor")
	await page.mouse.click(350, 255)
	await page.mouse.click(350, 435)
	await key("Escape")
	await auto.check()
	assert.equal(await label.count(), 1)
	const single = (await drawing()).components[0]
	assert.equal(single.annotation.label.text, "$R_{1}$")
	assert.ok(Math.abs(single.annotation.label.dy) < 0.01)
	checkGrid(single)
	const box = await label.boundingBox()
	await drag(box.x + box.width / 2, box.y + box.height / 2, 300, box.y + box.height / 2)
	await page.mouse.click(350, 345)
	await field("value").fill("1k")
	await clear()
	const first = (await drawing()).components[0]
	assert.equal(first.annotation.label.align, 2)
	assert.equal(first.annotation.value.align, 2)
	assert.ok(first.annotation.label.dy < 0 && first.annotation.value.dy > 0)
	checkGrid(first)
	await page.mouse.click(350, 345)
	await field("value").fill("")
	await field("value").pressSequentially("123.4k")
	await clear()
	const edited = (await drawing()).components[0]
	assert.equal(edited.annotation.label.dx, edited.annotation.value.dx)
	assert.equal(edited.annotation.label.dy, first.annotation.label.dy)
	checkGrid(edited)
	await key("Meta+z")
	assert.deepEqual((await drawing()).components[0], first)
	await key("Meta+Shift+z")
	assert.deepEqual((await drawing()).components[0], edited)
	await mode("Rows", { cancel: true })
	assert.equal((await drawing()).annotationMode, undefined)
	await mode("Rows")
	assert.deepEqual((await drawing()).components[0], edited)
	await mode("Off")
	assert.equal(await label.count(), 1)
	await mode("Off", { override: true })
	assert.equal(await label.count(), 0)
	const off = await save()
	await load(off.destination)
	assert.equal(await label.count(), 0)
	await mode("Columns")
	const restored = (await drawing()).components[0]
	assert.deepEqual(restored.annotation.label, edited.annotation.label)
	assert.deepEqual(restored.annotation.value, edited.annotation.value)
	await page.mouse.click(350, 345)
	await field("label").fill("Rin")
	await clear()
	const custom = await save()
	await load(custom.destination)
	await mode("Rows")
	assert.equal((await drawing()).components[0].annotation.label.text, "Rin")
	await mode("Rows", { reset: true })
	const reset = (await drawing()).components[0]
	assert.ok(reset.annotation.label.dx > 0)
	assert.equal(reset.annotation.label.text, "$R_{1}$")
	assert.equal(reset.annotation.value.text, edited.annotation.value.text)
	await key("Meta+z")
	assert.equal((await drawing()).components[0].annotation.label.text, "Rin")
	await key("Meta+Shift+z")
	await page.mouse.click(350, 345)
	await auto.uncheck()
	for (const [i, title] of ["Battery", "SPST", "Potentiometer", "Inductor", "Capacitor"].entries()) {
		await pick(title)
		await page.mouse.click(550, 185 + i * 130)
		await page.mouse.click(730, 185 + i * 130)
		await key("Escape")
		await field("value").fill("10k")
		await clear()
	}
	for (const [i, title] of ["NPN", "AND", "Flip-flop"].entries()) {
		await pick(title)
		await page.mouse.click(900, 200 + i * 260)
		await key("Escape")
	}
	await clear()
	const mixed = await save()
	const parts = mixed.data.drawing.components
	assert.equal(parts[0].annotation.enabled, false)
	assert.equal(parts[0].annotation.hidden, true)
	assert.deepEqual(
		parts.slice(1).map((part) => part.annotation?.label?.text),
		["B1", "S1", "$R_{1}$", "$L_{1}$", "$C_{1}$", "Q1", "U1", "U2"]
	)
	for (const part of parts.slice(1)) if (!part.components) checkGrid(part)
	await page.screenshot({ path: path.join(output, "annotations.png") })
	await load(mixed.destination)
	assert.deepEqual((await drawing()).components, mixed.data.drawing.components)
	await page.locator("#propertyEditorButton").click()
	const options = await page
		.locator("#propertyEditorProperty option")
		.evaluateAll((entries) => entries.map((o) => o.value))
	for (const id of [
		"annotation:label",
		"annotation:value",
		"annotation:enabled",
		"options:gate-inputs",
		"family:flipflop-type",
		"family:variable",
	])
		assert.ok(options.includes(id), JSON.stringify(options))
	await page.locator("#propertyEditorProperty").selectOption("annotation:enabled")
	await page.screenshot({ path: path.join(output, "properties.png") })
	await page.locator("#propertyEditorButton").click()
	await mode("Columns", { override: true })
	assert.equal(await label.count(), 9)
	await key("Meta+a")
	await page.screenshot({ path: path.join(output, "selection.png") })
	await clear()
	const ref = label.first()
	const rect = await ref.boundingBox()
	await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
	const fontSize = page
		.locator("#properties .input-group")
		.filter({ hasText: "Font size" })
		.locator("input.form-control")
	await fontSize.fill("13")
	await fontSize.blur()
	await clear()
	const styled = await save()
	assert.ok(styled.data.drawing.components.some((p) => p.annotation?.label?.style?.text.fontSize === 13))
	await key("Meta+z")
	assert.ok(!(await drawing()).components.some((p) => p.annotation?.label?.style?.text.fontSize === 13))
	await key("Meta+Shift+z")
	assert.deepEqual((await drawing()).components, styled.data.drawing.components)
	await load(styled.destination)
	assert.deepEqual((await drawing()).components, styled.data.drawing.components)
	assert.deepEqual(errors, [])
	console.log("PASS: drag selection, override, keep/reset, manual values, left column, grid, undo and mixed SVG.")
}
