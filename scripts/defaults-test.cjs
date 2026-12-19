const assert = require("node:assert/strict")
const path = require("node:path")

module.exports = async ({ page, pick, save, load, errors, output }) => {
	const g = 96 / 2.54 / 4
	const click = (x, y) => page.mouse.click(x, y)
	const clear = () => click(80, 900)
	const field = (name) => page.locator('#properties textarea[placeholder="' + name + '"]')
	const fields = () => page.locator("#properties textarea").evaluateAll((nodes) => nodes.map((n) => n.placeholder))
	const place = async (name, x, y, { group, rotate, end } = {}) => {
		await pick(name, group)
		if (rotate) await page.keyboard.press(rotate)
		await click(x, y)
		if (end) await click(...end)
		await page.keyboard.press("Escape")
	}
	const parts = () =>
		page.evaluate(() =>
			window.mainController.circuitComponents.filter((c) => !c.annotationHost).map((c) => c.toJson())
		)
	const at = (field, x, y) => {
		assert.ok(
			field && Math.abs(field.dx / g - x) < 0.01 && Math.abs(field.dy / g - y) < 0.01,
			JSON.stringify({ field, x, y })
		)
	}
	const symbols = [
		"AND",
		"NOR",
		"XOR",
		"NOT",
		"Flip-flop",
		"Latch",
		"Buffer",
		"Operational amplifier",
		"Antenna",
		"Transmission Line",
		"Stub",
	]
	for (const [i, name] of symbols.entries()) {
		const x = 240 + (i % 4) * 220,
			y = 205 + Math.floor(i / 4) * 250
		if (name === "Transmission Line") await place(name, x - 75, y, { end: [x + 75, y] })
		else await place(name, x, y)
	}
	await clear()
	await page.click("#runAnnotation")
	await page.click("#annotationDialog button[value=apply]")
	const numbered = await parts()
	for (const [i, y] of [-2.5, -2.5, -2.5, -2, -5.5, -5.5, -2.5, -2.5].entries())
		at(numbered[i].annotation.label, 0, y)
	assert.deepEqual(
		numbered.slice(8).map((c) => c.annotation.label.text),
		["A1", "TL1", "ST1"]
	)
	await click(240, 205)
	const count = page.locator("#properties select").filter({ has: page.locator('option[value="8"]') })
	await count.selectOption("5")
	at((await parts())[0].annotation.label, 0, -3.5)
	await count.selectOption("2")
	at((await parts())[0].annotation.label, 0, -2.5)
	await clear()
	for (const [index, x, y] of [
		[0, 240, 205],
		[6, 680, 455],
		[7, 900, 455],
	]) {
		await click(x, y)
		await field("value").fill("LM741")
		await clear()
		const { label, value } = (await parts())[index].annotation
		assert.equal(label.align, 0)
		assert.equal(value.align, 0)
		assert.equal(label.dx, value.dx)
		if (index === 6) {
			at(label, 0.5, -3)
			at(value, 0.5, 3)
		}
		await click(x, y)
		await field("value").fill("")
		await clear()
		at((await parts())[index].annotation.label, 0, -2.5)
	}
	await page.screenshot({ path: path.join(output, "defaults.png") })
	await place("NPN", 925, 725)
	await place("NMOS", 925, 865)
	await clear()
	for (const name of ["npn", "nmos"]) {
		const point = await page.evaluate((name) => {
			const c = window.mainController.circuitComponents.find((c) => c.templateName === name)
			const rect = c.visualization.node.querySelector(":scope > rect.clickBackground")
			const r = rect.getBoundingClientRect()
			for (let y = r.y + 2; y < r.bottom; y += 3)
				for (let x = r.x + 2; x < r.right; x += 3) if (document.elementFromPoint(x, y) === rect) return [x, y]
		}, name)
		assert.ok(point, name)
		await page.mouse.move(...point)
		assert.ok(
			await page.evaluate((name) => {
				const c = window.mainController.circuitComponents.find((c) => c.templateName === name)
				return c.isHovered && c.selectionElement.visible()
			}, name),
			name + " whitespace hover"
		)
		await click(...point)
		assert.ok(await field("label").isVisible())
		await clear()
	}
	await page.keyboard.press("Meta+a")
	await page.keyboard.press("Backspace")
	assert.equal((await parts()).length, 0)
	for (const [i, name] of ["Signal ground", "Earth ground", "VCC/VDD", "Supply (bar)"].entries()) {
		await place(name, 220 + 200 * i, 200)
		assert.deepEqual(await fields(), ["label"])
		await field("label").fill(i < 2 ? "GND" : "VDD")
		await clear()
		at((await parts())[i].annotation.label, 0, [2, 2, -2, -1.5][i])
	}
	for (const [i, name] of ["Unconnected terminal", "Jump-over junction", "Inversion bubble"].entries()) {
		await place(name, 220 + 200 * i, 335, { group: i === 2 ? "Digital" : undefined })
		assert.deepEqual(await fields(), [])
	}
	await place("Ammeter", 250, 525, { rotate: "Shift+r" })
	assert.deepEqual(await fields(), ["label 1", "label 2"])
	await field("label 1").fill("$I_n$")
	await clear()
	at((await parts()).at(-1).annotation.label, 2.5, 0)
	await place("Voltmeter", 480, 510)
	assert.deepEqual(await fields(), ["label 1", "label 2"])
	await place("Current arrow", 750, 510)
	assert.deepEqual(await fields(), ["label 1", "label 2"])
	await field("label 1").fill("$I_1$")
	await field("label 2").fill("$1\\mathrm{A}$")
	await clear()
	const arrow = (await parts()).at(-1)
	at(arrow.annotation.label, 0, -1)
	at(arrow.annotation.value, 0, 1)
	await click(750, 510)
	await page.keyboard.press("r")
	await clear()
	const rotated = (await parts()).at(-1)
	at(rotated.annotation.label, 2, -0.5)
	at(rotated.annotation.value, 2, 1)
	await click(750, 510)
	await field("label 1").fill("")
	await clear()
	at((await parts()).at(-1).annotation.value, 2, 0)
	await page.keyboard.press("Meta+z")
	assert.deepEqual((await parts()).at(-1), rotated)
	await place("Potentiometer", 300, 770)
	await place("Potentiometer", 540, 770)
	await place("Potentiometer", 790, 770, { rotate: "Shift+r" })
	await place("Potentiometer", 960, 770, { rotate: "r" })
	await clear()
	const sides = await page.evaluate(() =>
		window.mainController.circuitComponents
			.filter((c) => c.referenceSymbol?.tikzName === "american potentiometer")
			.map((c) => {
				const p = c.snappingPoints.find((p) => p.anchorName === "wiper").relToComponentAnchor()
				return [Math.round(p.x), Math.round(p.y)]
			})
	)
	assert.deepEqual(sides, [
		[-9, 0],
		[-9, 0],
		[0, -9],
		[0, 9],
	])
	await page.screenshot({ path: path.join(output, "fields.png") })
	await click(300, 770)
	await field("value").fill("4.7k")
	await click(540, 770)
	await click(300, 770)
	assert.equal(await field("value").inputValue(), "4.7k")
	const box = page.locator('#canvas [data-annotation="value"]').last()
	await box.dblclick()
	await field("text").fill("Rtest")
	await click(540, 770)
	await click(300, 770)
	assert.equal(await field("value").inputValue(), "Rtest")
	await clear()
	// Toggle Variable after both fields exist, with the arches facing each direction.
	for (let i = 0; i < 4; i++) {
		const x = 220 + i * 220
		await place("Inductor", x, 900)
		for (let turn = 0; turn < i; turn++) await page.keyboard.press("r")
		await clear()
		await page.click("#runAnnotation")
		await page.click("#annotationDialog button[value=apply]")
		const coil = await page.locator('#canvas use[*|href="#path_american-inductor-v2"]').last().boundingBox()
		await click(coil.x + coil.width / 2, coil.y + coil.height / 2)
		await field("value").fill("10mH")
		await page.getByRole("switch", { name: "Variable", exact: true }).check()
		await clear()
	}
	await page.screenshot({
		path: path.join(output, "inductors.png"),
		clip: { x: 160, y: 825, width: 920, height: 165 },
	})
	const checkInductors = async () => {
		const gaps = await page.evaluate(() =>
			window.mainController.circuitComponents
				.filter((c) => c.referenceSymbol?.tikzName === "variable american inductor")
				.map((c) => {
					const arrow = c.visualization.node.querySelector("[data-variable-arrow]").getBoundingClientRect()
					const label = c.annotations.boxes.label.textSVG.node.getBoundingClientRect()
					const value = c.annotations.boxes.value.textSVG.node.getBoundingClientRect()
					const [a, b] = c.toJson().points
					return a.x === b.x ?
							[arrow.height - arrow.width, label.left - arrow.right, value.left - arrow.right]
						:	[arrow.width - arrow.height, arrow.top - label.bottom, value.top - arrow.bottom]
				})
		)
		assert.equal(gaps.length, 4)
		for (const distances of gaps)
			assert.ok(
				distances.every((distance) => distance > 1),
				JSON.stringify(distances)
			)
	}
	await checkInductors()
	const drawing = await save()
	await load(drawing.destination)
	await checkInductors()
	assert.deepEqual((await save()).data, drawing.data)
	assert.deepEqual(errors, [])
	console.log("PASS: symbol-specific fields, automatic layouts, group hover, wiper orientation and SVG reload.")
}
