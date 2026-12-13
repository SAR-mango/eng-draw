const assert = require("node:assert/strict")
const path = require("node:path")

// Run with node scripts/browser-test.cjs --spline.
module.exports = async function splineTest({ page, save, load, errors, output }) {
	const curve = page.locator("#canvas [data-spline]")
	const handles = page.locator("#canvas .resizeHandle")
	const press = (key) => page.keyboard.press(key)
	const drag = async (x, y, x2, y2) => {
		await page.mouse.move(x, y)
		await page.mouse.down()
		await page.mouse.move(x2, y2, { steps: 10 })
		await page.mouse.up()
	}
	const handle = async (i) => {
		const b = await handles.nth(i).boundingBox()
		return [b.x + b.width / 2, b.y + b.height / 2]
	}
	const close = ([x, y], [a, b], tolerance = 11) => {
		assert.ok(Math.max(Math.abs(x - a), Math.abs(y - b)) < tolerance, `expected (${a},${b}), got (${x},${y})`)
	}
	const tool = page.locator("#modeStraightLine + #modeSpline")
	await tool.click()
	await page.mouse.click(450, 500)
	await press("Escape")
	assert.equal(await curve.count(), 0, "Cancel before second knot")
	const points = [
		[220, 560],
		[380, 270],
		[570, 580],
		[740, 280],
		[880, 420],
	]
	await tool.click()
	for (const [x, y] of points) await page.mouse.click(x, y)
	await press("Enter")
	await press("Escape")
	assert.equal(await curve.count(), 1)
	assert.equal(await handles.count(), points.length)
	for (const [i, p] of points.entries()) close(await handle(i), p)
	assert.equal((await curve.getAttribute("d")).match(/C/g).length, 4)
	const old = await handle(2)
	await drag(...old, 640, 720)
	const moved = await handle(2)
	close(moved, [640, 720])
	await page.screenshot({ path: path.join(output, "handles.png") })
	await press("Control+z")
	assert.equal(await curve.count(), 1, "Undo of a point edit leaves the original curve")
	// An undo can restore the unselected state before Esc.
	if (!(await handles.count())) await page.mouse.click(...old)
	close(await handle(2), old, 0.1)
	await press("Control+Shift+z")
	close(await handle(2), moved, 0.1)
	await page.mouse.click(110, 750)
	const hit = await curve.evaluate((node) => {
		const p = node.getPointAtLength(node.getTotalLength() * 0.1).matrixTransform(node.getScreenCTM())
		return [p.x, p.y]
	})
	await drag(hit[0] - 20, hit[1] - 20, hit[0] + 20, hit[1] + 20)
	assert.equal(await handles.count(), points.length, "Marquee selects between knots")
	await page.mouse.click(110, 750)
	await page.mouse.click(...hit)
	assert.equal(await handles.count(), points.length, "Click selects the curve itself")
	await press("Control+c")
	await page.mouse.move(540, 520)
	await press("Control+v")
	await page.mouse.click(540, 520)
	await press("Escape")
	assert.equal(await curve.count(), 2)
	await press("Control+z")
	assert.equal(await curve.count(), 1)
	if (!(await handles.count())) await page.mouse.click(...hit)
	const width = page.locator('#propertiesEntries input[type=number][max="10"]')
	await width.fill("1.7")
	await width.blur()
	assert.ok(Math.abs(Number(await curve.getAttribute("stroke-width")) - (1.7 * 96) / 72) < 0.001)
	const saved = await save()
	assert.equal(saved.data.drawing.components[0].type, "spline")
	assert.equal(saved.data.drawing.components[0].stroke.width, "1.7pt")
	assert.equal(saved.data.drawing.components[0].points.length, points.length)
	assert.match(saved.markup, /data-spline="true"/)
	assert.doesNotMatch(saved.markup, /NaN|Infinity|resizeHandle|stroke="transparent"/)
	await load(saved.destination)
	assert.deepEqual((await save()).data, saved.data)
	await tool.click()
	await page.mouse.click(220, 780)
	await page.mouse.click(420, 780)
	await page.mouse.click(420, 780)
	await press("Escape")
	assert.equal(await curve.count(), 2)
	assert.equal(await handles.count(), 2)
	await page.mouse.click(110, 750)
	await page.mouse.click(320, 777)
	assert.equal(await handles.count(), 2, "A horizontal spline remains selectable")
	await press("r")
	const [x, y] = await handle(0)
	const [endX, endY] = await handle(1)
	assert.ok(Math.abs(x - endX) < 0.1 && y - endY > 170, "R rotates the line 90 degrees counterclockwise")
	await press("Delete")
	assert.equal(await curve.count(), 1)
	await press("Control+z")
	assert.equal(await curve.count(), 2)
	assert.deepEqual(errors, [])
	console.log("PASS: Spline editing, selection, undo and redo, clipboard, export and editable SVG reload.")
}
