const assert = require("node:assert/strict")

module.exports = async ({ page, context, errors }) => {
	const rows = (tab) => tab.locator("#tabManagementTableBody tr")
	const list = async (tab) => {
		await tab.click('[data-bs-target="#tabManagementModal"]')
		await rows(tab).first().waitFor()
		return rows(tab).first().getAttribute("data-tab-id")
	}
	const draw = async (tab) => {
		await tab.click("#modeText")
		await tab.mouse.click(260, 300)
		await tab.mouse.click(420, 460)
		await tab.keyboard.press("Escape")
	}
	const ready = async (tab) => {
		await tab.waitForSelector("#canvas")
		await tab.waitForSelector("#loadingSpinner", { state: "hidden" })
	}
	const open = async (button) => {
		const [tab] = await Promise.all([context.waitForEvent("page"), button.click()])
		tab.on("pageerror", (error) => errors.push(error.message))
		await ready(tab)
		return tab
	}
	await draw(page)
	const first = await list(page)
	const second = await open(page.locator("#tabManagementNewTab"))
	await draw(second)
	const zoom = () => second.locator("#canvas").evaluate((svg) => svg.getScreenCTM().a)
	await second.locator("#canvas").dispatchEvent("wheel", { ctrlKey: true, deltaY: -12, clientX: 400, clientY: 400 })
	const before = await zoom()
	assert.ok(before > 2.3)
	const id = await list(second)
	assert.notEqual(id, first)
	await rows(page).nth(1).filter({ hasText: "1 component" }).waitFor()
	for (let i = 0; i < 3; i++) await Promise.all([page.click("#probeRefresh"), second.click("#probeRefresh")])
	for (const tab of [page, second]) {
		assert.equal(await rows(tab).count(), 2)
		assert.deepEqual(await rows(tab).locator("button").allTextContents(), ["Highlight"])
	}
	await page.close()
	await second.click("#probeRefresh")
	await rows(second).nth(1).filter({ hasText: "Closed" }).waitFor()
	// A closed drawing with a smaller ID must not take this page over on reload.
	await second.reload()
	await ready(second)
	assert.ok(Math.abs((await zoom()) - before) < 0.0001, "reload preserves the saved scale")
	assert.equal(await list(second), id)
	assert.match(await rows(second).first().innerText(), /1 component/)
	const fresh = await open(second.locator("#tabManagementNewTab"))
	assert.notEqual(await list(fresh), first)
	assert.match(await rows(fresh).first().innerText(), /0 components/)
	const restored = await open(rows(second).filter({ hasText: "Closed" }).locator("button").first())
	assert.equal(await list(restored), first)
	assert.match(await rows(restored).first().innerText(), /1 component/)
	await fresh.close()
	await second.click("#probeRefresh")
	await second.waitForFunction(() => document.querySelectorAll("#tabManagementTableBody tr").length === 2)
	await second.locator("#tabManagementModal .btn-close").click()
	await second.waitForSelector(".modal-backdrop", { state: "hidden" })
	await second.keyboard.press("Control+a")
	await second.keyboard.press("x")
	await rows(restored).nth(1).filter({ hasText: "0 components" }).waitFor()
	await second.reload()
	await ready(second)
	assert.equal(await second.locator("#canvas g rect[stroke-width]").count(), 0)
	await list(second)
	assert.match(await rows(second).first().innerText(), /0 components/)
	assert.deepEqual(errors, [])
	console.log("PASS: simultaneous tab lists, refresh, reload, new, reopen and empty drawings.")
}
