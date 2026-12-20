// Reuse an installed Playwright runtime (including Codex's cached runtime) and Chromium.
const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const path = require("node:path")
const os = require("node:os")

function playwright() {
	for (const module of [
		process.env.PLAYWRIGHT_MODULE,
		"playwright-core",
		"playwright",
		path.join(
			os.homedir(),
			".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core"
		),
	].filter(Boolean)) {
		try {
			return require(module)
		} catch (error) {
			if (error.code !== "MODULE_NOT_FOUND") throw error
		}
	}
	throw new Error(
		"Set PLAYWRIGHT_MODULE to an installed playwright-core or playwright module, with Chromium installed."
	)
}

async function main() {
	const symbolReview = process.argv.includes("--symbols") || process.argv.includes("--symbols-before")
	const pickerReview = process.argv.includes("--picker")
	const isBaseline = process.argv.includes("--symbols-before")
	const output = path.resolve(
		symbolReview ? `.cache/symbol-review/${isBaseline ? "before" : "after"}`
		: process.argv.includes("--pins") ? ".cache/pin-review"
		: process.argv.includes("--tabs") ? ".cache/tab-review"
		: process.argv.includes("--strokes") ? ".cache/stroke-review"
		: process.argv.includes("--paste") ? ".cache/paste-review"
		: process.argv.includes("--spline") ? ".cache/spline-review"
		: process.argv.includes("--panels") ? ".cache/panel-review"
		: process.argv.includes("--defaults") ? ".cache/defaults-review"
		: process.argv.includes("--release") ? ".cache/release-review"
		: pickerReview ? ".cache/picker-review"
		: process.argv.includes("--design") ? ".cache/design-review"
		: process.argv.includes("--branches") ? ".cache/branch-review"
		: process.argv.includes("--labels") ? ".cache/label-review"
		: process.argv.includes("--editing") ? ".cache/editing-review"
		: process.argv.includes("--gates") ? ".cache/gate-review"
		: ".cache/browser-tests"
	)
	await fs.mkdir(output, { recursive: true })
	const browser = await playwright().chromium.launch({ headless: true })
	const testUrl = process.env.TEST_URL || "http://127.0.0.1:8081/"
	const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
	await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(testUrl).origin })
	await context.tracing.start({ screenshots: true, snapshots: true, sources: true })
	const page = await context.newPage()
	const errors = []
	const settled = () => page.waitForFunction(() => !document.querySelector(".modal-backdrop, .offcanvas-backdrop"))
	page.on("pageerror", (error) => errors.push(error.message))
	page.on("console", (message) => {
		if (message.type() === "error" && /attribute d:|Error: <(?:path|svg|circle|g)/.test(message.text()))
			errors.push(message.text())
	})
	page.on("response", (response) => {
		if (response.url().startsWith("http://127.0.0.1:") && response.status() >= 400)
			errors.push(`${response.status()} ${response.url()}`)
	})
	const box = () =>
		page.locator("#canvas").evaluate((svg) => {
			const { x, y, width, height } = svg.viewBox.baseVal
			return { x, y, width, height }
		})
	async function exportDialogReady() {
		await page.locator("#exportModal").waitFor({ state: "visible" })
		// Bootstrap ignores hide() during its 300 ms opening transition.
		await page.waitForTimeout(350)
	}
	async function waitCopied() {
		await page
			.locator("#exportModalCopy .export-copy-label")
			.filter({ hasText: "Copied" })
			.waitFor({ timeout: 30000 })
	}
	async function clipboardContents() {
		return page.evaluate(async () => {
			const result = { types: [], text: "", png: null, error: "" }
			try {
				result.text = await navigator.clipboard.readText()
			} catch (error) {
				result.error = String(error)
			}
			try {
				const items = await navigator.clipboard.read()
				const item = items[0]
				if (!item) return result
				result.types = [...item.types]
				if (item.types.includes("image/png")) {
					const buf = new Uint8Array(await (await item.getType("image/png")).arrayBuffer())
					result.png = { size: buf.length, magic: Array.from(buf.slice(0, 8)) }
				}
				if (!result.text && item.types.includes("text/plain")) {
					result.text = await (await item.getType("text/plain")).text()
				}
				if (!result.text.includes("<svg") && item.types.includes("image/svg+xml")) {
					result.text = await (await item.getType("image/svg+xml")).text()
				}
			} catch (error) {
				result.error = result.error || String(error)
			}
			return result
		})
	}
	async function save(name = "Drawing.svg") {
		await page.locator("#saveButton").click()
		await exportDialogReady()
		const downloading = page.waitForEvent("download")
		await page.locator("#exportModalSave").click()
		const download = await downloading
		assert.equal(download.suggestedFilename(), name)
		const destination = path.join(output, name)
		await download.saveAs(destination)
		await page.locator("#exportModal").waitFor({ state: "hidden" })
		await settled()
		const markup = await fs.readFile(destination, "utf8")
		const data = await page.evaluate((markup) => {
			const xml = new DOMParser().parseFromString(markup, "image/svg+xml")
			return JSON.parse(xml.getElementsByTagNameNS("urn:eng-draw:drawing", "drawing")[0].textContent)
		}, markup)
		return { data, markup, destination }
	}
	async function load(file) {
		await page.locator("#loadButton").click()
		await page.locator("#loadModal").waitFor({ state: "visible" })
		await page.waitForTimeout(350)
		await page.locator("#file-input").setInputFiles(file)
		await page.locator("#loadJSONButton").click()
		await page.locator("#loadModal").waitFor({ state: "hidden" })
		await settled()
	}
	const componentGroups = {
		"Resistor": "Passive",
		"Potentiometer": "Passive",
		"Inductor": "Passive",
		"Capacitor": "Passive",
		"NPN": "Active",
		"PNP": "Active",
		"NMOS": "Active",
		"PMOS": "Active",
		"Diode": "Active",
		"Buffer": "Active",
		"Operational amplifier": "Active",
		"AND": "Digital",
		"OR": "Digital",
		"NAND": "Digital",
		"NOR": "Digital",
		"XOR": "Digital",
		"XNOR": "Digital",
		"NOT": "Digital",
		"Flip-flop": "Digital",
		"Latch": "Digital",
		"Voltage source": "Sources, wiring, and switches",
		"Current source": "Sources, wiring, and switches",
		"Controlled voltage source": "Sources, wiring, and switches",
		"Controlled current source": "Sources, wiring, and switches",
		"Sinusoidal voltage source": "Sources, wiring, and switches",
		"Battery": "Sources, wiring, and switches",
		"Signal ground": "Sources, wiring, and switches",
		"Earth ground": "Sources, wiring, and switches",
		"VCC/VDD": "Sources, wiring, and switches",
		"Supply (bar)": "Sources, wiring, and switches",
		"Ammeter": "Sources, wiring, and switches",
		"Voltmeter": "Sources, wiring, and switches",
		"Unconnected terminal": "Sources, wiring, and switches",
		"Current arrow": "Sources, wiring, and switches",
		"Jump-over junction": "Sources, wiring, and switches",
		"Antenna": "RF",
		"Impedance": "RF",
		"Transmission Line": "RF",
		"Stub": "RF",
		"SPST": "Sources, wiring, and switches",
		"SPDT": "Sources, wiring, and switches",
	}
	async function openComponentMenu() {
		const menu = page.locator("#componentMenuList")
		if (!(await menu.evaluate((el) => el.classList.contains("show")))) {
			await page.locator("#addComponentButton").click()
		}
		await menu.waitFor({ state: "visible" })
	}
	async function closeComponentMenu() {
		const menu = page.locator("#componentMenuList")
		if (await menu.evaluate((el) => el.classList.contains("show"))) {
			await page.keyboard.press("Escape")
		}
		await menu.waitFor({ state: "hidden" })
	}
	async function pick(title, group) {
		const groupName = group || componentGroups[title]
		assert.ok(groupName, "no toolbar group for " + title)
		await openComponentMenu()
		const item = page.locator(`.component-menu-item[data-component-group="${groupName}"]`)
		await item.hover()
		await item.locator(`.libComponent[title="${title}"]`).click()
		await page.locator("#componentMenuList").waitFor({ state: "hidden" })
	}
	try {
		if (process.argv.includes("--strokes")) return await require("./stroke-test.cjs")({ browser, testUrl, output })
		const response = await page.goto(testUrl)
		assert.equal(response.status(), 200, "The built editor is available")
		await page.locator("#canvas").waitFor({ state: "visible" })
		await page.locator("#loadingSpinner").waitFor({ state: "hidden" })
		if (process.argv.includes("--about")) {
			const brand = page.locator("#brand")
			const card = page.locator("#about-card")
			await brand.hover()
			await card.waitFor({ state: "visible" })
			const b = await brand.boundingBox()
			const c = await card.boundingBox()
			await page.mouse.move(c.x + 20, b.y + b.height + 3)
			await page.waitForTimeout(600)
			assert.equal(await card.isVisible(), true, "card stays open while crossing the gap")
			for (const link of await card.locator("a").all()) {
				await link.focus()
				const href = await link.getAttribute("href")
				const popup = page.waitForEvent("popup")
				await page.keyboard.press("Enter")
				const opened = await popup
				await opened.waitForLoadState("domcontentloaded").catch(() => {})
				assert.ok(opened.url().startsWith(href), opened.url())
				await opened.close()
			}
			await page.keyboard.press("Escape")
			assert.equal(await card.isHidden(), true)
			const touch = await browser.newContext({
				viewport: { width: 390, height: 844 },
				hasTouch: true,
				isMobile: true,
			})
			const touchPage = await touch.newPage()
			await touchPage.goto(testUrl)
			await touchPage.locator("#loadingSpinner").waitFor({ state: "hidden" })
			await touchPage.locator("#brand").tap()
			await touchPage.waitForTimeout(1000)
			assert.equal(
				await touchPage.locator("#about-card").isVisible(),
				true,
				"card stays open after lifting a finger"
			)
			const popup = touchPage.waitForEvent("popup")
			await touchPage.locator("#about-card a").first().tap()
			const opened = await popup
			await opened.waitForLoadState("domcontentloaded").catch(() => {})
			assert.ok(opened.url().startsWith("https://github.com/SAR-mango/eng-draw"))
			await touch.close()
			console.log("PASS: About links support slow pointer movement, keyboard and touch.")
			return
		}
		if (process.argv.includes("--pins"))
			return await require("./pins-test.cjs")({ page, pick, save, load, errors, output })
		if (process.argv.includes("--tabs")) return await require("./tabs-test.cjs")({ page, context, errors })
		if (process.argv.includes("--paste"))
			return await require("./paste-test.cjs")({ page, save, load, errors, output, pick })
		if (process.argv.includes("--spline"))
			return await require("./spline-test.cjs")({ page, save, load, errors, output })
		if (process.argv.includes("--panels")) return await require("./panel-test.cjs")({ page, pick, errors, output })
		if (process.argv.includes("--defaults"))
			return await require("./defaults-test.cjs")({ page, pick, save, load, errors, output })
		if (process.argv.includes("--release")) {
			const press = (key) => page.keyboard.press(key)
			const drag = async (x, y, x2, y2) => {
				await page.mouse.move(x, y)
				await page.mouse.down()
				await page.mouse.move(x2, y2, { steps: 6 })
				await page.mouse.up()
			}
			for (const y of [330, 450]) {
				await pick("Resistor")
				await page.mouse.click(380, y)
				await press("Escape")
			}
			await drag(220, 260, 520, 530)
			const parts = page.locator('#canvas use[*|href="#path_american-resistor-v2"]')
			const checkPaste = async (x, y) => {
				await page.mouse.move(x, y, { steps: 3 })
				await page.mouse.click(x, y)
				await press("Escape")
				const bounds = await parts.evaluateAll((nodes) =>
					nodes.slice(-2).map((n) => {
						const b = n.getBoundingClientRect()
						return [b.x + b.width / 2, b.y + b.height / 2]
					})
				)
				assert.equal(bounds.length, 2)
				for (const [axis, expected] of [x, y].entries())
					assert.ok(Math.abs((bounds[0][axis] + bounds[1][axis]) / 2 - expected) < 14)
			}
			await press("Meta+c")
			await page.mouse.move(800, 600)
			await press("Meta+v")
			await checkPaste(800, 600)
			await drag(220, 260, 520, 530)
			await press("c")
			await checkPaste(650, 230)
			assert.equal(await parts.count(), 6)
			await press("Meta+z")
			assert.equal(await parts.count(), 4)
			await press("Meta+Shift+z")
			assert.equal(await parts.count(), 6)
			await require("./annotation-test.cjs")({ page, pick, save, load, errors, output, drag })
			return
		}

		if (process.argv.includes("--design")) {
			const step = 96 / 2.54 / 4
			const pt = (x, y) => ({ x: x * step, y: y * step })
			const node = (id, x, y, extras = {}) => ({
				type: "node",
				id,
				symbolVersion: 2,
				position: pt(x, y),
				...extras,
			})
			const part = (id, x, y, endX, endY) => ({
				type: "path",
				id,
				symbolVersion: 2,
				points: [pt(x, y), pt(endX, endY)],
			})
			const wire = (...pairs) => ({
				type: "wire",
				points: pairs.map((pair) => pt(...pair)),
				directions: pairs.slice(1).map(() => "--"),
				stroke: { width: "0.4pt" },
			})
			const fixture = (components) =>
				load({
					name: "review.json",
					mimeType: "application/json",
					buffer: Buffer.from(JSON.stringify({ version: "0.1", tikzSettings: {}, components })),
				})
			// A pre-redesign battery, resistor, op amp and gate must retain their original geometry
			// even in the same editable SVG as their new counterparts.
			const old = [
				part("battery", 2, 0, 2, 6),
				part("american resistor", 5, 4, 11, 4),
				node("op amp", 18, 4),
				node("ieeestd nand port", 31, 4),
			].map(({ symbolVersion, ...item }) => ({ ...item, scale: { x: 2, y: 2 } }))
			await fixture([
				...old,
				wire([24, 4], [27, 4]),
				part("battery", 2, 10, 2, 16),
				part("american resistor", 5, 14, 11, 14),
				node("op amp", 18, 14),
				node("ieeestd nand port", 31, 14),
				node("latch SR", 42, 4, { pre: true, rst: true }),
				node("latch SR", 42, 14, { symbolVersion: 3, pre: true, rst: true }),
				part("american potentiometer", 50, 4, 56, 4),
				{ ...part("american potentiometer", 50, 14, 56, 14), symbolVersion: 3 },
				{ ...part("american potentiometer", 50, 24, 56, 24), symbolVersion: 4 },
				{ ...part("american potentiometer", 51, 30, 55, 30), symbolVersion: 5, fixedPins: true },
				node("tlinestub", 40, 24, { symbolVersion: 4 }),
				node("tlinestub", 40, 30, { symbolVersion: 5 }),
				{ ...part("generic", 27, 24, 31, 24), fixedPins: true },
				{ ...part("generic", 28, 30, 30, 30), fixedPins: true },
			])
			const mixed = await save()
			assert.equal(mixed.data.drawing.components[0].symbolVersion, undefined)
			assert.equal(mixed.data.drawing.components[5].symbolVersion, 2)
			assert.ok(
				mixed.markup.includes('id="path_american-resistor-v2"') &&
					mixed.markup.includes('id="path_american-resistor"')
			)
			for (const name of ["node_latch-SR", "path_american-potentiometer"]) {
				for (const version of [2, 3]) assert.ok(mixed.markup.includes(`id="${name}-v${version}"`), name)
			}
			for (const name of ["node_tlinestub", "path_american-potentiometer"]) {
				for (const version of [4, 5]) assert.ok(mixed.markup.includes(`id="${name}-v${version}"`), name)
			}
			const gateWidths = () =>
				page
					.locator("#canvas [data-gate-inputs] .clickBackground")
					.evaluateAll((nodes) =>
						nodes.map(
							(node) =>
								node.getBoundingClientRect().width / document.querySelector("#canvas").getScreenCTM().a
						)
					)
			const widths = await gateWidths()
			assert.ok(Math.abs(widths[0] - 8 * step) < 2 && Math.abs(widths[1] - 6 * step) < 2)
			await load(mixed.destination)
			const impedanceLeads = await page.evaluate(() =>
				window.mainController.circuitComponents
					.filter((c) => c.referenceSymbol?.tikzName === "generic")
					.map((c) => c.junctionLeads().length)
			)
			assert.deepEqual(impedanceLeads, [2, 0])
			assert.deepEqual(await gateWidths(), widths)
			assert.deepEqual((await save()).data, mixed.data)

			// Switching to a variable part must keep both old wired spans and new body terminals.
			await fixture(
				["american resistor", "american inductor"].flatMap((id, i) =>
					[2, 1].map((half) => ({
						...part(id, 8 - half, i * 10 + half * 3, 8 + half, i * 10 + half * 3),
						fixedPins: true,
					}))
				)
			)
			const spans = await page.evaluate(() =>
				window.mainController.circuitComponents.map((c) => {
					const before = c.toJson().points
					c.applyFamilySymbol("variable " + c.referenceSymbol.tikzName)
					return { before, after: c.toJson().points, leads: c.junctionLeads().length }
				})
			)
			for (const { before, after } of spans) assert.deepEqual(after, before)
			assert.deepEqual(spans.map((s) => s.leads), [2, 0, 2, 0])

			// Use the real grouped transistor, including its saved widths and arrowhead.
			await pick("NMOS")
			await page.mouse.click(320, 350)
			await page.keyboard.press("Escape")
			const transistor = (await save()).data.drawing.components.at(-1)
			const gate = { ...transistor.components[0].points[1] }
			for (const branch of transistor.components)
				for (const point of branch.points) {
					point.x += 6 * step - gate.x
					point.y += 6 * step - gate.y
				}
			await fixture([
				part("battery", 1, 0, 1, 8),
				node("tlground", 1, 8),
				wire([1, 0], [8, 0]),
				part("american resistor", 8, 0, 8, 5),
				transistor,
				wire([4, 6], [6, 6]),
				node("ocirc", 4, 6),
				node("sground", 8, 7),
				node("op amp", 22, 5, { symbolVersion: 3, powerPins: true }),
				wire([15, 4], [20, 4]),
				node("ocirc", 15, 4),
				wire([20, 6], [17, 6], [17, 10]),
				part("american resistor", 17, 10, 27, 10),
				wire([27, 10], [27, 5], [25, 5]),
				node("circ", 27, 5),
				node("vcc", 22, 3),
				node("tlground", 22, 7),
				wire([27, 5], [29, 5], [29, 4], [32, 4]),
				node("ieeestd nand port", 34, 5, { symbolVersion: 3 }),
				wire([29, 6], [32, 6]),
				node("ocirc", 29, 6),
				wire([37, 5], [39, 5]),
				node("latch JK", 43, 7, { pre: true, rst: true }),
				wire([47, 5], [49, 5]),
				node("ocirc", 49, 5),
				...[
					"variable american resistor",
					"american inductor",
					"variable capacitor",
					"empty diode",
					"empty Schottky diode",
					"empty Zener diode",
					"american controlled voltage source",
					"normal open switch",
					"tline",
					"voltmeter",
				].map((id, i) => part(id, 5 * i, 15, 5 * i + 4, 15)),
				node("ieeestd xnor port", 4, 21),
				node("ieeestd not port", 12, 21),
				node("spdt", 19, 21, { symbolVersion: 3 }),
				node("bareTXantenna", 25, 22),
				node("bareRXantenna", 32, 22),
				node("tlinestub", 35, 21, { symbolVersion: 3 }),
				node("summing junction", 43, 21),
				node("multiplying junction", 48, 21),
			])
			const sheet = await save()
			assert.ok(
				await page.evaluate((markup) => {
					const svg = new DOMParser().parseFromString(markup, "image/svg+xml")
					return !!svg.querySelector("#node_circ circle") && !svg.querySelector("parsererror")
				}, sheet.markup),
				"the exported feedback connection keeps its dot"
			)
			await load(sheet.destination)
			assert.deepEqual((await save()).data, sheet.data)
			const print = await context.newPage()
			const panels = [0.4, 0.6, 0.72].map((weight) => {
				const svg = sheet.markup.replace(
					/stroke-width="0\.96\d*"/g,
					'stroke-width="' + (weight * 96) / 72 + '"'
				)
				return (
					"<section><h2>" +
					weight +
					' pt bodies</h2><img src="data:image/svg+xml;base64,' +
					Buffer.from(svg).toString("base64") +
					'"></section>'
				)
			})
			await print.setContent(
				"<style>@page{size:A4;margin:15mm}body{font:12px system-ui;margin:0;color:#111}h1{font-size:20px;margin:0}h2{font-size:13px;margin:9px 0}section{border-top:1px solid #ccc;margin:14px 0}img{display:block;margin:auto}</style><h1>eng-draw  /  Symbol weights</h1><p>0.4 pt leads and wires · 10 pt LaTeX · 2.5 mm grid step · Print at 100%</p>" +
					panels.join("")
			)
			await print.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
			await print.pdf({ path: path.join(output, "symbol-weights.pdf"), preferCSSPageSize: true })
			await print.setViewportSize({ width: 1540, height: 800 })
			await print.setContent("<style>body{margin:16px}svg{width:1480px;height:auto}</style>" + sheet.markup)
			await print.screenshot({ path: path.join(output, "symbols.png") })
			await print.close()
			assert.deepEqual(errors, [])
			console.log(
				"PASS: Mixed library versions, alternate symbols, editable SVG reload and print-size line-weight comparison."
			)
			return
		}
		if (process.argv.includes("--branches")) {
			const press = (key) => page.keyboard.press(key)
			const clear = () => page.mouse.click(100, 880)
			const line = async (tool, ...points) => {
				await page.locator("#" + tool).click()
				for (const point of points) await page.mouse.click(...point)
				await press("Enter")
				await press("Escape")
				await clear()
			}
			const dots = page.locator('#canvas use[*|href="#node_circ"]')
			const auto = page.locator("#autoJunctions")
			const dialog = page.locator("#junctionDialog")
			assert.equal(await auto.isChecked(), false)
			await page.evaluate(() => localStorage.setItem("eng-draw-auto-junctions", "on"))
			await page.reload()
			await page.locator("#loadingSpinner").waitFor({ state: "hidden" })
			assert.equal(await auto.isChecked(), false, "a previous on preference does not enable dots on startup")
			await auto.check()
			await auto.uncheck()
			assert.equal(await dialog.isVisible(), false, "nothing to erase")
			await line("modeDrawLine", [180, 250], [620, 250])
			await line("modeStraightLine", [360, 145], [360, 380])
			assert.equal(await dots.count(), 0, "no dot at a simple crossing")
			await line("modeStraightArrow", [480, 250], [480, 380])
			assert.equal(await dots.count(), 0)
			await auto.check()
			assert.equal(await dots.count(), 1, "enabling adds one existing branch, skipping the crossing")
			await press("Control+z")
			assert.equal(await dots.count(), 0)
			await press("Control+Shift+z")
			assert.equal(await dots.count(), 1)
			await clear()
			await line("modeStraightLine", [620, 250], [780, 250])
			await line("modeDrawLine", [620, 250], [620, 385])
			assert.equal(await dots.count(), 2, "three wire ends")
			await auto.uncheck()
			assert.equal(await dialog.isVisible(), true)
			await dialog.getByRole("button", { name: "Keep dots" }).click()
			assert.equal(await auto.isChecked(), false)
			await line("modeStraightLine", [720, 250], [720, 370])
			assert.equal(await dots.count(), 2, "disabled preference leaves prior dots")
			await auto.check()
			assert.equal(await dots.count(), 3)
			await clear()
			const branch = await dots.last().boundingBox()
			await page.mouse.move(branch.x + branch.width / 2, 330)
			await press("Backspace")
			assert.equal(await dots.count(), 3)
			await press("x")
			assert.equal(await dots.count(), 2, "hover X removes the wire and its redundant dot")
			await press("Control+z")
			assert.equal(await dots.count(), 3)
			for (const [i, title] of ["Operational amplifier", "Buffer"].entries()) {
				await pick(title, "Active")
				await page.mouse.click(260 + 280 * i, 500)
				await press("Escape")
				const power = page.getByRole("switch", { name: "Power pins" })
				assert.equal(await power.isChecked(), false)
				await power.check()
				assert.equal(await page.locator("#canvas [data-power-pins]").count(), i + 1)
			}
			await page.locator("#modeText").click()
			await page.mouse.click(195, 675)
			await page.mouse.click(335, 800)
			await press("Escape")
			assert.equal(
				await page
					.locator("#properties")
					.getByText(/Placeholder|Hyphenation/)
					.count(),
				0
			)
			assert.equal(
				await page
					.locator('#canvas rect[stroke="#000000"]')
					.first()
					.evaluate((el) => getComputedStyle(el).strokeDasharray),
				"none"
			)
			await clear()
			await pick("Capacitor")
			await page.mouse.click(800, 565)
			await press("Escape")
			const field = (role) => page.locator('#properties textarea[placeholder="' + role + '"]')
			const center = async (role) => {
				const b = await page.locator('#canvas [data-annotation="' + role + '"]').boundingBox()
				return [b.x + b.width / 2, b.y + b.height / 2]
			}
			await field("label").fill("C1")
			await field("label").blur()
			const single = await center("label")
			assert.ok(
				Math.abs(single[1] - 565) < 12 && Math.abs(single[0] - 800) < 60,
				"centered next to vertical capacitor " + single
			)
			await field("value").fill("1")
			// Width grows outwards. The text edge nearest the capacitor and each baseline must stay put.
			const edge = async (role) =>
				page.locator('#canvas [data-annotation="' + role + '"]').evaluate((node) => {
					const rects = [...node.querySelectorAll("path,use,tspan")].map((g) => g.getBoundingClientRect())
					return [
						Math.min(...rects.map((r) => r.left)),
						node.getBoundingClientRect().y + node.getBoundingClientRect().height / 2,
					]
				})
			const initial = await edge("value")
			const labelEdge = await edge("label")
			for (const value of ["10", "100", "100n", "100nF"]) {
				await field("value").fill(value)
				const next = await edge("value")
				const labelNow = await edge("label")
				assert.ok(
					Math.hypot(labelNow[0] - labelEdge[0], labelNow[1] - labelEdge[1]) < 1,
					"stable reference ink " + labelEdge + " vs " + labelNow
				)
				assert.ok(
					Math.hypot(next[0] - initial[0], next[1] - initial[1]) < 1,
					"stable value " + next + " vs " + initial
				)
			}
			await clear()
			assert.ok((await center("label"))[1] < single[1])
			await page.screenshot({ path: path.join(output, "branches.png") })
			const first = await save()
			assert.equal(first.data.drawing.components.filter((item) => item.autoJunction).length, 3)
			assert.equal(first.data.drawing.components.filter((item) => item.powerPins).length, 2)
			await load(first.destination)
			assert.equal(await dots.count(), 3)
			assert.equal(await page.locator("#canvas [data-power-pins]").count(), 2)
			assert.deepEqual((await save()).data, first.data)
			assert.deepEqual(errors, [])
			await press("Control+a")
			await press("x")
			assert.equal(await dots.count(), 0)
			await line("modeStraightLine", [715, 420], [200, 420])
			await pick("Current arrow")
			const halfGridPoint = async (i) =>
				page.evaluate((i) => {
					const matrix = document.querySelector("#canvas").getScreenCTM()
					return new DOMPoint((i * 96) / 2.54 / 8, 0).matrixTransform(matrix).x
				}, i)
			await page.mouse.click(await halfGridPoint(39), 420)
			await press("Escape")
			const marker = page.locator('#canvas use[*|href="#node_current-arrow-v2"]')
			const m = await marker.boundingBox({ timeout: 2000 })
			await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2)
			await page.mouse.down()
			await page.mouse.move(await halfGridPoint(51), 420, { steps: 5 })
			await page.mouse.up()
			const moved = (await save()).data.drawing.components.at(-1)
			assert.equal(moved.id, "current arrow")
			assert.equal(moved.rotation ?? 0, 0)
			assert.ok(Math.abs(moved.position.x - (51 * 96) / 2.54 / 8) < 0.01, JSON.stringify(moved))
			await line("modeStraightLine", [200, 540], [680, 700])
			const midpoint = await page.evaluate(() => {
				const path = [...document.querySelectorAll('#canvas path[stroke="#000000"]')].at(-1)
				const point = path.getPointAtLength(path.getTotalLength() * 0.43).matrixTransform(path.getScreenCTM())
				return [point.x, point.y]
			})
			await line("modeDrawLine", midpoint, [midpoint[0], 815])
			assert.equal(await dots.count(), 1, "branching on a sloped segment between grid points")
			const placeDot = async (x) => {
				await page.click("#modeConnectedTerminal")
				await page.mouse.click(x, 260)
				await press("Escape")
				await clear()
			}
			await placeDot(300)
			await press("Control+a")
			await page.getByRole("button", { name: "Group", exact: true }).click()
			await placeDot(700)
			const before = (await save()).data.drawing.components
			assert.equal(await dots.count(), 3)
			await auto.uncheck()
			assert.match(await dialog.innerText(), /3 junction dots.*placed by hand/)
			await page.screenshot({ path: path.join(output, "erase-dots.png") })
			await dialog.getByRole("button", { name: "Erase all" }).click()
			await page.waitForFunction(() => !document.querySelector('#canvas use[*|href="#node_circ"]'))
			assert.equal(await auto.isChecked(), false)
			const erased = await save()
			assert.deepEqual(erased.data.drawing.components, [
				{ ...before[0], components: before[0].components.filter((c) => c.id !== "circ") },
			])
			await press("Control+z")
			assert.deepEqual((await save()).data.drawing.components, before, "one undo restores every dot")
			assert.equal(await auto.isChecked(), false)
			await press("Control+Shift+z")
			assert.equal(await dots.count(), 0)
			await load({ name: "erased.svg", mimeType: "image/svg+xml", buffer: Buffer.from(erased.markup) })
			assert.deepEqual((await save()).data, erased.data)
			await clear()
			await auto.check()
			assert.equal(await dots.count(), 1, "only the explicit branch is regenerated")
			await auto.uncheck()
			await press("Escape")
			await dialog.waitFor({ state: "hidden" })
			assert.equal(await dots.count(), 1, "Escape keeps dots even after a previous erase")
			assert.equal(await auto.isChecked(), false)
			assert.deepEqual(errors, [])
			console.log("PASS: Explicit branches, Auto junction dots, X, power pins, solid rectangles and stable text.")
			return
		}
		if (process.argv.includes("--labels")) {
			const press = (key) => page.keyboard.press(key)
			const editor = page.locator(".line-label-editor")
			const segmentField = page.locator('#properties textarea[placeholder="segment label"]')
			const edit = async (x, y, expected = "") => {
				await page.mouse.dblclick(x, y)
				await editor.waitFor({ state: "visible", timeout: 2500 })
				assert.equal(await editor.inputValue(), expected)
				assert.ok(await editor.evaluate((input) => input === document.activeElement))
			}
			await press("w")
			await page.mouse.click(220, 300)
			await page.mouse.click(580, 300)
			await page.mouse.click(580, 600)
			await press("Enter")
			await press("Escape")
			await edit(385, 300)
			await page.keyboard.type("Bus")
			await press("Shift+Enter")
			await page.keyboard.type("A")
			await press("Enter")
			assert.equal(await segmentField.inputValue(), "Bus\nA")
			await edit(580, 425)
			await editor.fill("CLK")
			await press("Enter")
			assert.equal(await segmentField.inputValue(), "CLK")
			await page.locator('#properties label[for="wire:vertical_label-inline"]').click()
			await edit(400, 300, "Bus\nA")
			await editor.fill("Discard")
			await press("Escape")
			assert.equal(await segmentField.inputValue(), "Bus\nA")
			await segmentField.fill("Data")
			await segmentField.blur()
			await press("Control+z")
			await edit(385, 300, "Bus\nA")
			await press("Escape")
			await press("Control+Shift+z")
			await edit(385, 300, "Data")
			const formula = "Data $V_{in}$\n$\\frac{1}{2}$"
			await editor.fill(formula)
			const math = page.locator("#canvas g.segment-label")
			assert.ok((await math.locator("use").count()) >= 4, "live math before Enter")
			assert.ok(await editor.evaluate((input) => input === document.activeElement))
			await press("Enter")
			assert.ok((await math.locator("use").count()) >= 4)
			await edit(385, 300, formula)
			await editor.fill("discard")
			await press("Escape")
			await edit(580, 425, "CLK")
			await press("Enter")
			await segmentField.fill("\\(I_1\\)")
			await segmentField.blur()
			assert.equal(await math.count(), 2)
			assert.match(await math.last().getAttribute("transform"), /rotate\(-90\)/)
			await page.screenshot({ path: path.join(output, "formulas.png") })
			const nodes = page.locator("#canvas g.node-label")
			await page.mouse.click(100, 850)
			await edit(220, 300)
			await page.keyboard.type("$x(t)$")
			assert.equal(await nodes.locator("use").count(), 4)
			assert.equal(await nodes.locator("text").getAttribute("font-size"), "10pt")
			await press("Enter")
			await edit(580, 300)
			await editor.fill("Bend")
			await press("Enter")
			await edit(580, 600)
			await editor.fill("$y(t)$")
			await press("Enter")
			await press("Control+z")
			assert.equal(await nodes.count(), 2)
			await press("Control+Shift+z")
			assert.equal(await nodes.count(), 3)
			await edit(580, 600, "$y(t)$")
			await editor.fill("Discard")
			await press("Escape")
			assert.equal(await segmentField.inputValue(), "$y(t)$")
			const focusField = async (x, y, placeholder) => {
				await page.mouse.dblclick(x, y)
				const field = page.locator('#properties textarea[placeholder="' + placeholder + '"]:focus')
				await field.waitFor({ state: "visible", timeout: 2500 })
				return field
			}
			await pick("Resistor")
			await page.mouse.click(350, 510)
			await press("Escape")
			const resistorLabel = await focusField(350, 510, "label")
			await resistorLabel.fill("$R_{in}$")
			assert.ok((await page.locator('#canvas [data-annotation="label"] use').count()) >= 3)
			await resistorLabel.fill("Rin")
			await pick("Signal ground")
			await page.mouse.click(740, 350)
			await press("Escape")
			const ground = await page.locator('#canvas use[*|href="#node_sground-v2"]').boundingBox()
			await (await focusField(ground.x + ground.width / 2, ground.y + ground.height / 2, "label")).fill("GND")
			await page.locator("#modeText").click()
			await page.mouse.click(220, 680)
			await page.mouse.click(480, 775)
			await press("Escape")
			await (await focusField(350, 730, "text")).fill("Notes")
			await page.locator("#modeEllipse").click()
			await page.mouse.click(690, 680)
			await page.mouse.click(900, 775)
			await press("Escape")
			await (await focusField(790, 730, "text")).fill("Start")
			await pick("NPN")
			await page.mouse.click(800, 510)
			await press("Escape")
			await (await focusField(800, 510, "label")).fill("Qin")
			assert.equal(await segmentField.count(), 0, "the transistor label belongs to the entire symbol")
			await page.mouse.click(120, 850)
			const saved = await save()
			const [wire, resistor, groundPart, rect, ellipse, transistor] = saved.data.drawing.components
			assert.deepEqual(
				wire.segmentLabels.map((entry) => entry.text),
				[formula, "\\(I_1\\)"]
			)
			assert.deepEqual(wire.nodeLabels, [
				{ point: 0, text: "$x(t)$" },
				{ point: 1, text: "Bend" },
				{ point: 2, text: "$y(t)$" },
			])
			assert.equal(wire.verticalLabelOrientation, "inline")
			assert.equal(resistor.annotation.label.text, "Rin")
			assert.equal(groundPart.annotation.label.text, "GND")
			assert.equal(rect.text.text, "Notes")
			assert.equal(ellipse.text.text, "Start")
			assert.equal(transistor.annotation.label.text, "Qin")
			assert.ok(!/<text[\s>]/.test(saved.markup))
			await load(saved.destination)
			assert.deepEqual((await save()).data, saved.data)
			assert.equal(await math.count(), 2)
			assert.equal(await nodes.count(), 3)
			assert.match(saved.markup, /MJX-/)
			assert.ok((await math.locator("use").count()) >= 6)
			// Match the reference layout at both arrow tips, including a dot over a handle.
			await press("Control+a")
			await press("x")
			const pointLabel = async (x, y, dx, dy, text) => {
				await edit(x, y)
				await editor.fill(text)
				const label = nodes.last()
				assert.ok(await label.locator("use").count())
				const b = await label.boundingBox()
				const gap = ((2 * 96) / 72) * (await page.locator("#canvas").evaluate((svg) => svg.getScreenCTM().a))
				const offset = (lo, size, dir) => lo + ((1 - dir) * size) / 2 - dir * gap
				assert.ok(
					Math.abs(offset(b.x, b.width, dx) - x) < 0.5,
					"horizontal label gap at " + x + ": " + JSON.stringify(b)
				)
				assert.ok(
					Math.abs(offset(b.y, b.height, dy) - y) < 0.5,
					"vertical label gap at " + y + ": " + JSON.stringify(b)
				)
				await press("Enter")
			}
			const line = async (tool, a, b) => {
				await page.click("#" + tool)
				await page.mouse.click(...a)
				await page.mouse.click(...b)
				await press("Enter")
				await press("Escape")
				await page.mouse.click(100, 850)
			}
			await line("modeStraightArrow", [300, 300], [540, 300])
			await page.click("#modeConnectedTerminal")
			await page.mouse.click(300, 300)
			await press("Escape")
			await page.mouse.click(100, 850)
			await pointLabel(300, 300, -1, 0, "$x(t)$")
			await pointLabel(540, 300, 1, 0, "$y(t)$")
			await line("modeStraightArrow", [800, 300], [800, 500])
			await pointLabel(800, 300, 0, -1, "$x(t)$")
			await pointLabel(800, 500, 0, 1, "$y(t)$")
			await line("modeStraightLine", [540, 500], [340, 700])
			await pointLabel(340, 700, -1, 1, "$x(t)$")
			await page.mouse.click(100, 850)
			await page.screenshot({ path: path.join(output, "points.png") })
			const points = await save("Drawing.svg")
			await load(points.destination)
			assert.equal(await nodes.count(), 5)
			assert.deepEqual((await save()).data, points.data)
			assert.deepEqual(errors, [])
			console.log(
				"PASS: Wire segment editing, multiline input, cancel, undo, redo, component and shape focus, and editable SVG."
			)
			return
		}
		if (process.argv.includes("--editing")) {
			const press = (key) => page.keyboard.press(key)
			const drawing = async () => (await save()).data.drawing
			const boxes = page.locator("#canvas [data-annotation]")
			const label = page.locator('#canvas [data-annotation="label"]')
			const field = (role) => page.locator('#properties textarea[placeholder="' + role + '"]')
			const clear = () => page.mouse.click(100, 850)
			const hover = async (x, y, key) => {
				await clear()
				await page.mouse.move(x, y)
				await press(key)
			}
			const sources = () =>
				page.evaluate(() =>
					window.mainController.circuitComponents
						.filter((c) => !c.annotationHost)
						.map((c) => JSON.parse(JSON.stringify(c.toJson())))
				)
			await pick("Voltage source")
			await page.mouse.click(420, 380)
			await press("Escape")
			const placed = await sources()
			await field("label").pressSequentially("$V_{in}$")
			const labeled = await sources()
			await page.mouse.move(420, 380)
			await page.mouse.down()
			await page.mouse.move(660, 460, { steps: 6 })
			await page.mouse.up()
			const movedSource = await sources()
			assert.notDeepEqual(movedSource[0].points, placed[0].points)
			assert.equal(movedSource[0].annotation.label.text, "$V_{in}$")
			await press("Meta+z")
			assert.deepEqual(await sources(), labeled, "undo move keeps the source and its custom label")
			await page.click("#undoButton")
			assert.deepEqual(await sources(), placed, "undo label keeps the source")
			await page.click("#redoButton")
			assert.deepEqual(await sources(), labeled)
			await press("Meta+Shift+z")
			assert.deepEqual(await sources(), movedSource)
			await page.click("#undoButton")
			assert.deepEqual(await sources(), labeled, "toolbar undo also keeps the custom label")
			await hover(420, 380, "c")
			await page.mouse.click(690, 420)
			await press("Escape")
			assert.deepEqual((await sources())[1].annotation, labeled[0].annotation, "copy keeps custom text")
			await press("Control+a")
			await press("Delete")
			await pick("Resistor")
			await press("r")
			await page.mouse.click(415, 380)
			await press("Escape")
			if (!(await page.locator("#properties").isVisible())) await page.locator("#propertyEditorButton").click()
			await page.mouse.click(415, 380)
			await field("value").pressSequentially("4.7uF")
			await clear()
			await page.click("#runAnnotation")
			await page.click("#annotationDialog button[value=apply]")
			const initial = await drawing()
			assert.equal(initial.components[0].annotation.value.text, "$4.7\\mathrm{\\mu{}F}$")
			assert.equal(await boxes.count(), 2)
			await hover(415, 380, "m")
			await page.mouse.move(650, 610)
			await press("r")
			await press("Escape")
			assert.deepEqual(await drawing(), initial, "Esc restores A and its text")
			await hover(415, 380, "c")
			await page.mouse.move(700, 250)
			await page.mouse.click(700, 250)
			await press("Escape")
			const copy = await drawing()
			assert.equal(copy.components.length, 2)
			assert.equal(await boxes.count(), 3)
			assert.equal(copy.components[1].annotation.hidden, true)
			await clear()
			await page.click("#runAnnotation")
			await page.click("#annotationDialog button[value=apply]")
			assert.equal(await boxes.count(), 4)
			await hover(700, 250, "m")
			await page.mouse.move(700, 630)
			await page.mouse.click(700, 630)
			const moved = await drawing()
			assert.deepEqual(
				moved.components.map((c) => c.annotation.label.text),
				["$R_{1}$", "$R_{2}$"]
			)
			await hover(700, 630, "r")
			const rotated = (await drawing()).components[1].points
			assert.ok(rotated[0].y > rotated[1].y && rotated[0].x === rotated[1].x, "R rotates CCW")
			await press("Delete")
			assert.equal(await boxes.count(), 2)
			await press("Control+z")
			assert.equal(await boxes.count(), 4)
			await press("Control+Shift+z")
			assert.equal(await boxes.count(), 2)
			const rect = await label.boundingBox()
			await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
			await page.mouse.down()
			await page.mouse.move(463, 290, { steps: 6 })
			await page.mouse.up()
			const manual = (await drawing()).components[0]
			assert.equal(manual.annotation.label.auto, undefined)
			for (const axis of ["x", "y"]) {
				const center = (manual.points[0][axis] + manual.points[1][axis]) / 2
				const cell = (center + manual.annotation.label["d" + axis]) / (96 / 2.54 / 8)
				assert.ok(Math.abs(cell - Math.round(cell)) < 0.001)
			}
			await press("Control+a")
			await press("c")
			await page.mouse.click(670, 480)
			await press("Escape")
			await clear()
			await page.click("#runAnnotation")
			await page.click("#annotationDialog button[value=apply]")
			const pasted = await drawing()
			assert.equal(pasted.components.length, 2)
			assert.deepEqual(pasted.components[1].annotation.label, { ...manual.annotation.label, text: "$R_{2}$" })
			await press("Control+a")
			await press("Delete")
			assert.equal(await boxes.count(), 0)
			await press("w")
			await page.mouse.click(400, 280)
			await page.mouse.click(400, 650)
			await press("Enter")
			await press("Escape")
			await pick("Current arrow")
			await page.mouse.move(403, 460)
			await page.mouse.click(403, 460)
			await press("Escape")
			await field("label 1").fill("$I_L$")
			await field("label 2").fill("20mA")
			await clear()
			const arrow = await save()
			const [wire, mark] = arrow.data.drawing.components
			assert.equal(mark.id, "current arrow")
			assert.equal(mark.rotation, 90)
			assert.equal(mark.position.x, wire.points[0].x)
			assert.equal(mark.annotation.label.text, "$I_L$")
			assert.equal(mark.annotation.value.text, "20mA")
			await load(arrow.destination)
			assert.deepEqual(await drawing(), arrow.data.drawing)
			await pick("NMOS")
			await page.mouse.click(775, 310)
			await press("Escape")
			await field("value").fill("MOS")
			await field("value").blur()
			await press("r")
			await press("c")
			await page.mouse.click(720, 540)
			await page.mouse.click(720, 715)
			await press("Escape")
			await clear()
			assert.equal(await boxes.count(), 5, "new transistors have values only until annotation runs")
			await page.click("#runAnnotation")
			await page.click("#annotationDialog button[value=apply]")
			const transistors = await save()
			const groups = transistors.data.drawing.components.slice(2)
			assert.deepEqual(
				groups.map((g) => g.annotation.label.text),
				["Q1", "Q2", "Q3"]
			)
			assert.equal(await boxes.count(), 8)
			for (const group of groups) {
				assert.equal(group.annotation.value.text, "MOS")
				for (const pin of [
					group.components[0].points[1],
					group.components[2].points.at(-1),
					group.components[3].points.at(-1),
				]) {
					for (const coordinate of [pin.x, pin.y]) {
						const cell = coordinate / (96 / 2.54 / 4)
						assert.ok(Math.abs(cell - Math.round(cell)) < 0.001, "MOS pin on grid " + coordinate)
					}
				}
			}
			await load(transistors.destination)
			assert.deepEqual(await drawing(), transistors.data.drawing)
			await press("Control+a")
			await press("Delete")
			assert.equal(await boxes.count(), 0)
			await press("Control+z")
			assert.equal(await boxes.count(), 8)
			assert.deepEqual(errors, [])
			console.log(
				"PASS: Hover shortcuts, move rollback, numbering, fine grid, copy, delete, undo, redo and wire current arrow."
			)
			return
		}
		if (process.argv.includes("--gates")) {
			await pick("NAND")
			await page.mouse.click(450, 380)
			await page.keyboard.press("Escape")
			if (!(await page.locator("#properties").isVisible())) await page.locator("#propertyEditorButton").click()
			await page.mouse.click(450, 380)
			const count = page.locator("#properties select").filter({ has: page.locator('option[value="8"]') })
			const gate = page.locator('#canvas [data-symbol-id="ieeestd nand port"]')
			for (let n = 2; n <= 8; n++) {
				await count.selectOption(String(n))
				const body = await gate.locator("path.fillable").getAttribute("d")
				assert.match(body, /^M[^AHVL]+H[^AHVL]+A[^AHVL]+H[^AHVL]+Z$/)
				assert.equal(await gate.getAttribute("data-gate-inputs"), String(n))
			}
			await page.keyboard.press("Escape")
			const pins = await gate.evaluate((group) => {
				const leads = [...group.querySelectorAll("path:not(.fillable)")]
					.map((path) => path.getAttribute("d") || "")
					.map((d) => d.match(/M(-?[\d.]+) (-?[\d.]+)H(-?[\d.]+)/))
					.filter(Boolean)
					.map((match) => {
						const x1 = Number(match[1])
						const y = Number(match[2])
						const x2 = Number(match[3])
						const pinX = Math.abs(x1) > Math.abs(x2) ? x1 : x2
						return { x: pinX, y }
					})
				const input = leads.filter((pin) => pin.x < 0).sort((a, b) => a.y - b.y)[0]
				const output = leads.find((pin) => pin.x > 0 && Math.abs(pin.y) < 1e-6)
				return [input, output].map((pin) => {
					const p = new DOMPoint(pin.x, pin.y).matrixTransform(group.getScreenCTM())
					return [p.x, p.y]
				})
			})
			for (const point of pins) {
				await pick("Inversion bubble", "Digital")
				await page.mouse.click(...point)
				await page.keyboard.press("Escape")
			}
			assert.equal(await gate.locator("circle").count(), 2)
			const drawing = await save()
			assert.equal(drawing.data.drawing.components.length, 1)
			assert.deepEqual(drawing.data.drawing.components[0].toggledPins, ["in 1"])
			await load(drawing.destination)
			assert.deepEqual((await save()).data, drawing.data)
			await page.screenshot({ path: path.join(output, "gate-bubbles.png") })
			await pick("Flip-flop")
			await page.keyboard.press("r")
			await page.mouse.click(750, 350)
			await page.keyboard.press("Escape")
			const placedFlipFlop = page
				.locator('#canvas use[href="#node_flipflop-SR-v3"], #canvas use[*|href="#node_flipflop-SR-v3"]')
				.last()
			assert.equal(await placedFlipFlop.count(), 1)
			for (const y of [580, 685]) {
				await pick("Resistor")
				await page.mouse.click(415, y)
				await page.keyboard.press("Escape")
			}
			const labels = await save()
			const saved = labels.data.drawing.components
			assert.equal(saved[1].annotation, undefined)
			assert.ok(saved[1].rotation)
			await page.mouse.click(80, 900)
			await page.click("#runAnnotation")
			await page.click("#annotationDialog button[value=apply]")
			const numbered = await save()
			const references = numbered.data.drawing.components
				.filter((component) => component.id === "american resistor")
				.map((component) => component.annotation?.label?.text)
			assert.deepEqual(references, ["$R_{1}$", "$R_{2}$"])
			await load(numbered.destination)
			assert.deepEqual((await save()).data, numbered.data)
			const sizes = await page.evaluate(() => {
				const scale = (node) => {
					const { a, b } = node.getScreenCTM()
					return Math.hypot(a, b)
				}
				const gate = document.querySelector("#canvas [data-gate-inputs]")
				const reference = [...document.querySelectorAll("#canvas use")].find((use) =>
					use.href.baseVal.endsWith("-1D445")
				)
				const ff = [...document.querySelectorAll("#canvas use")].find(
					(use) => use.href.baseVal === "#node_flipflop-SR-v3"
				)
				const reset = document.querySelector("#node_flipflop-SR-v3 [data-ff-label='R'] path")
				return {
					gateStroke:
						(parseFloat(getComputedStyle(gate.querySelector("path")).strokeWidth) * scale(gate)) /
						scale(document.querySelector("#canvas")),
					letterRatio:
						(scale(ff) * reset.closest("[transform^='matrix']").transform.baseVal.getItem(0).matrix.a) /
						scale(reference),
				}
			})
			assert.ok(Math.abs(sizes.gateStroke - (0.72 * 96) / 72) < 1e-5)
			assert.ok(Math.abs(sizes.letterRatio - 1) < 0.001, "Flip-flop R matches the annotated resistor R")
			assert.deepEqual(errors, [])
			await pick("AND")
			await page.mouse.click(900, 180)
			await page.keyboard.press("Escape")
			const andGate = page.locator('#canvas [data-symbol-id="ieeestd and port"]')
			const input = await andGate.evaluate((group) => {
				const lead = [...group.querySelectorAll("path:not(.fillable)")]
					.map((path) => path.getAttribute("d") || "")
					.map((d) => d.match(/M(-?[\d.]+) (-?[\d.]+)H(-?[\d.]+)/))
					.filter(Boolean)
					.map((match) => ({ x: Number(match[1]), y: Number(match[2]) }))
					.filter((pin) => pin.x < 0)
					.sort((a, b) => a.y - b.y)[0]
				const p = new DOMPoint(lead.x, lead.y).matrixTransform(group.getScreenCTM())
				return [p.x, p.y]
			})
			await pick("Inversion bubble", "Digital")
			await page.mouse.move(...input)
			const preview = await page.locator('#canvas use[*|href*="inversion-bubble"]').last().boundingBox()
			await page.mouse.click(input[0], input[1])
			await page.keyboard.press("Escape")
			const bubble = andGate.locator('[data-user-bubble="in 1"]')
			assert.equal(await bubble.count(), 1)
			const center = await bubble.evaluate((el) => {
				const circle = el.querySelector("circle")
				const p = new DOMPoint(
					Number(circle.getAttribute("cx")),
					Number(circle.getAttribute("cy"))
				).matrixTransform(el.getScreenCTM())
				return [p.x, p.y]
			})
			assert.ok(Math.abs(preview.x + preview.width / 2 - center[0]) < 0.1)
			assert.ok(Math.abs(preview.y + preview.height / 2 - center[1]) < 0.1)
			await page.mouse.move(center[0], center[1])
			assert.equal(
				await bubble.locator(".bubble-delete").evaluate((el) => getComputedStyle(el).visibility),
				"visible"
			)
			await page.screenshot({ path: path.join(output, "bubble-delete-hover.png") })
			await page.mouse.click(center[0], center[1])
			assert.equal(await andGate.locator("[data-user-bubble]").count(), 0)
			assert.equal(await andGate.locator("circle").count(), 0)
			await pick("Latch")
			await page.mouse.click(810, 675)
			await page.keyboard.press("Escape")
			for (const name of ["PRE", "RST"]) await page.getByRole("switch", { name, exact: true }).check()
			for (const [value, id] of [
				["sr", "latch SR"],
				["jk", "latch JK"],
				["d", "latch"],
			]) {
				await page.locator("#properties select").first().selectOption(value)
				const edges = await page.evaluate((id) => {
					const latch = window.mainController.circuitComponents.find(
						(c) => c.referenceSymbol?.tikzName === id
					)
					return latch.snappingPoints
						.filter((p) => ["PRE", "RST"].includes(p.anchorName))
						.map((p) => p.relToComponentAnchor().y / (96 / 2.54 / 4))
				}, id)
				assert.equal(edges.length, 2)
				assert.ok(Math.abs(edges[0] + 4.5) < 1e-4 && Math.abs(edges[1] - 4.5) < 1e-4, id + " edges " + edges)
			}
			const withLatch = await save()
			const latch = withLatch.data.drawing.components.find((c) => c.id === "latch")
			assert.equal(latch.symbolVersion, 3)
			assert.ok(latch.pre && latch.rst)
			await load(withLatch.destination)
			assert.deepEqual((await save()).data, withLatch.data)
			await page.screenshot({ path: path.join(output, "latch.png") })
			assert.deepEqual(errors, [])
			console.log(
				"PASS: 2–8 input gate curves, input bubbles on NAND, no flip-flop bubble, latch edge pins, numbered labels, and editable SVG round trips."
			)
			return
		}
		if (pickerReview) {
			await openComponentMenu()
			const items = page.locator("#componentMenuList > .component-menu-item")
			let previews = 0
			for (let i = 0; i < (await items.count()); i++) {
				const item = items.nth(i)
				const title = (await item.getAttribute("data-component-group")).trim()
				await item.hover()
				await item.locator(".component-submenu").waitFor({ state: "visible" })
				await page.waitForTimeout(250)
				const layout = await item.evaluate((el) => {
					const menu = el.closest("#componentMenuList").getBoundingClientRect()
					const sub = el.querySelector(".component-submenu").getBoundingClientRect()
					const icons = [...el.querySelectorAll(".libComponent")].map((icon) => icon.getBoundingClientRect())
					const rowTop = Math.min(...icons.map((icon) => icon.top))
					const firstRow = icons.filter((icon) => Math.abs(icon.top - rowTop) < 4)
					const rowRight = Math.max(...firstRow.map((icon) => icon.right))
					const rows = new Map()
					for (const icon of icons) {
						const key = Math.round(icon.top)
						const row = rows.get(key) ?? []
						row.push(icon.left)
						rows.set(key, row)
					}
					let overlap = false
					for (const lefts of rows.values()) {
						lefts.sort((a, b) => a - b)
						for (let n = 1; n < lefts.length; n++) if (lefts[n] < lefts[n - 1] + 8) overlap = true
					}
					return {
						menuW: menu.width,
						subW: sub.width,
						rowCount: firstRow.length,
						iconCount: icons.length,
						overlap,
					}
				})
				// Doubled icons keep their own size, so a short row can be narrower than the widest row.
				assert.ok(layout.subW > 40 && layout.subW < 700, `${title}: flyout size ${JSON.stringify(layout)}`)
				assert.equal(layout.overlap, false, `${title}: icons overlap ${JSON.stringify(layout)}`)
				const rows = await item
					.locator(".component-menu-row")
					.evaluateAll((rows) => rows.map((row) => [...row.children].map((c) => c.title)))
				if (title === "Active") assert.deepEqual(rows[1], ["Buffer", "Operational amplifier"])
				if (title === "RF") {
					const impedance = item.locator('[title="Impedance"]')
					assert.equal(await impedance.locator("[data-preview-lead]").count(), 2)
					assert.equal(await item.locator('[title="Stub"] [data-preview-lead]').count(), 1)
					assert.ok(await impedance.locator("use").evaluate((use) => Math.abs(use.getScreenCTM().b) > 0))
				}
				if (title === "Sources, wiring, and switches") {
					assert.deepEqual(
						rows.map((row) => row.length),
						[6, 4, 5, 2]
					)
					assert.deepEqual(rows[2], [
						"Ammeter",
						"Voltmeter",
						"Unconnected terminal",
						"Current arrow",
						"Jump-over junction",
					])
				}
				if (title === "Passive") {
					assert.equal(rows[0].at(-1), "Potentiometer")
					assert.equal(await item.locator('[title="Potentiometer"] [data-preview-lead]').count(), 3)
					const heights = await item.evaluate((menu) =>
						["Resistor", "Inductor", "Capacitor"].map((name) => {
							const leads = menu.querySelectorAll(`[title="${name}"] [data-preview-lead]`)
							const bounds = [...leads].map((lead) => lead.getBoundingClientRect())
							return Math.max(...bounds.map((b) => b.bottom)) - Math.min(...bounds.map((b) => b.top))
						})
					)
					// Allow one Chromium layout unit for the different SVG viewport widths.
					assert.ok(heights[0] > 0 && Math.max(...heights) - Math.min(...heights) <= 1 / 64, heights.join(", "))
					console.log("Passive icon heights in CSS pixels (R, L, C)", heights)
					const axis = await item.locator('[title="Potentiometer"] use').evaluate((use) => {
						const m = use.getScreenCTM()
						return [m.b, m.c]
					})
					assert.ok(axis[0] < 0 && axis[1] > 0, "Vertical track with the wiper on the left")
				}
				if (title === "Digital") {
					const flip = await item.locator('[title="Flip-flop"]').boundingBox()
					const latch = await item.locator('[title="Latch"]').boundingBox()
					assert.equal(latch.y, flip.y)
					assert.equal(latch.height, flip.height)
					assert.ok(latch.x >= flip.x + flip.width)
				}
				// Expand <use> in a temporary copy so Chromium can measure inherited strokes inside symbols.
				const artwork = await item.locator(".libComponent > svg").evaluateAll((svgs) =>
					svgs.map((svg) => {
						const copy = svg.cloneNode(true)
						copy.style.position = "absolute"
						svg.after(copy)
						for (const use of copy.querySelectorAll("use")) {
							const group = document.createElementNS(svg.namespaceURI, "g")
							group.innerHTML = document.querySelector(use.href.baseVal).innerHTML
							use.replaceWith(group)
						}
						const widths = []
						for (const shape of copy.querySelectorAll(
							"path, line, circle, polyline, rect, ellipse, polygon"
						)) {
							const style = getComputedStyle(shape)
							if (style.stroke === "none" || !parseFloat(style.strokeWidth)) continue
							const { a, b } = shape.getCTM()
							widths.push(parseFloat(style.strokeWidth) * Math.hypot(a, b))
						}
						const glyphs = [
							...copy.querySelectorAll("[data-ff-label], [data-upright-mark], [data-polarity]"),
						].map((mark) => {
							const { a, b } = mark.querySelector("path").getScreenCTM()
							return Math.hypot(a, b)
						})
						copy.remove()
						return {
							name: svg.parentElement.title,
							widths,
							glyphs,
							previewScale: 0.9,
						}
					})
				)
				for (const { name, widths, glyphs, previewScale } of artwork) {
					assert.ok(widths.length || name === "Current arrow", name)
					const body = ["NPN", "PNP", "NMOS", "PMOS"].includes(name) ? 0.8 : 0.72
					// Menu icons are displayed at 90% UI scale.
					if (
						!["Unconnected terminal", "Jump-over junction", "Current arrow", "Inversion bubble"].includes(
							name
						)
					) {
						assert.ok(
							widths.some((width) => Math.abs(width - ((body * 96) / 72) * previewScale) < 0.002),
							name + " has a body stroke"
						)
					}
					for (const width of widths)
						assert.ok(
							[0.4, body].some((pt) => Math.abs(width - ((pt * 96) / 72) * previewScale) < 0.002),
							`${name}: ${width}px`
						)
					// MathJax glyphs have 1000 units per em. Allow for its ex-to-em correction.
					for (const scale of glyphs)
						assert.ok(
							Math.abs((((scale * 1000) / 0.9) * 72) / 96 - 10) < 0.15,
							`${name}: glyph scale ${scale}`
						)
				}
				const bounds = await item.locator(".libComponent > svg").evaluateAll((svgs) =>
					svgs.map((svg) => {
						const b = svg.getBBox(),
							v = svg.viewBox.baseVal
						return {
							name: svg.parentElement.title,
							x: b.x,
							y: b.y,
							width: b.width,
							height: b.height,
							vx: v.x,
							vy: v.y,
							vw: v.width,
							vh: v.height,
							source: svg.getAttribute("data-source-preview"),
							terminals: [...svg.querySelectorAll("g > line")].map((line) => {
								const point = new DOMPoint(
									(line.x1.baseVal.value + line.x2.baseVal.value) / 2,
									(line.y1.baseVal.value + line.y2.baseVal.value) / 2
								).matrixTransform(line.getCTM())
								return { x: point.x, y: point.y }
							}),
							unclipped: [...svg.querySelectorAll("use")].every((use) => {
								const id = use.getAttribute("href") || use.getAttribute("xlink:href")
								return document.querySelector(id)?.getAttribute("overflow") === "visible"
							}),
							drawn: svg.getBoundingClientRect().width,
							asked: svg.width.baseVal.value,
						}
					})
				)
				for (const b of bounds) {
					assert.ok(b.width > 0 || b.height > 0, `${b.name}: nonempty preview`)
					assert.ok(b.drawn > b.asked * 0.9, `${b.name}: preview shrank ${JSON.stringify(b)}`)
					assert.ok(
						b.x >= b.vx - 0.1 &&
							b.y >= b.vy - 0.1 &&
							b.x + b.width <= b.vx + b.vw + 0.1 &&
							b.y + b.height <= b.vy + b.vh + 0.1,
						`${b.name}: geometry cropped: ${JSON.stringify(b)}`
					)
					assert.ok(b.unclipped, `${b.name}: nested symbol viewport clips geometry`)
					if (b.name === "Unconnected terminal") {
						const step = 96 / 2.54 / 4
						assert.ok(b.vw >= 2 * step - 0.2, `ocirc picker viewBox too tight: ${JSON.stringify(b)}`)
						assert.ok(b.width < b.vw * 0.4, `ocirc fills the picker cell: ${JSON.stringify(b)}`)
					}
					if (b.source) {
						assert.equal(b.source, "vertical", b.name)
						assert.equal(b.terminals.length, 2)
						assert.ok(
							Math.abs(b.terminals[0].x - b.terminals[1].x) < 0.1 &&
								Math.abs(b.terminals[0].y - b.terminals[1].y) > 1,
							`${b.name}: upright source terminals`
						)
					}
				}
				previews += bounds.length
				await page.screenshot({ path: path.join(output, title.replaceAll(/[^a-z0-9]/gi, "-") + ".png") })
			}
			assert.equal(await page.locator("#path_voltmeter-v2 path").count(), 1)
			await closeComponentMenu()
			await settled()
			for (const [index, tool] of ["modeText", "modeEllipse"].entries()) {
				await page.locator("#" + tool).click()
				await page.mouse.click(300 + index * 250, 350)
				await page.mouse.click(450 + index * 250, 450)
				await page.keyboard.press("Escape")
			}
			const shapes = await save()
			assert.deepEqual(
				shapes.data.drawing.components.map((c) => c.type),
				["rect", "ellipse"]
			)
			for (const c of shapes.data.drawing.components) assert.equal(c.stroke.width, "0.4pt")
			await load(shapes.destination)
			assert.deepEqual((await save()).data, shapes.data, "0.4 pt shapes survive editable SVG round trips")
			assert.deepEqual(errors, [])
			console.log(
				`PASS: ${previews} actual picker previews have visible, uncropped geometry; source terminals are upright.`
			)
			return
		}
		if (symbolReview) {
			await page.setViewportSize({ width: 1440, height: 1950 })
			const threeTerminal = new Set(["NPN", "PNP", "NMOS", "PMOS", "SPDT"])
			const samples = [
				"NPN",
				"PNP",
				"Resistor",
				"Inductor",
				"Capacitor",
				"Diode",
				"SPST",
				"SPDT",
				"Voltage source",
				"Current source",
				"Battery",
				"Controlled voltage source",
				"Controlled current source",
				"Sinusoidal voltage source",
				"NMOS",
				"PMOS",
				"Ammeter",
				"Voltmeter",
				"Potentiometer",
				"Impedance",
			]
			for (const [index, title] of samples.entries()) {
				const x = 190 + (index % 3) * 320
				const y = 170 + Math.floor(index / 3) * 210
				await page.mouse.click(100, 1900)
				await pick(title)
				await settled()
				await page.mouse.click(x, y)
				await page.keyboard.press("Escape")
				await page.locator("#modeStraightLine").click()
				// Keep the comparison wire clear of the lower terminal during the drag below.
				await page.mouse.click(x - 65, y + 90)
				await page.mouse.click(x + 65, y + 90)
				await page.keyboard.press("Enter")
				await page.keyboard.press("Escape")
			}
			await page.mouse.click(100, 1900)
			await page.evaluate((samples) => {
				for (const [index, name] of samples.entries()) {
					const label = document.createElement("div")
					label.className = "symbol-review-label"
					label.textContent = name
					label.style.cssText = `position:fixed;left:${90 + (index % 3) * 320}px;top:${100 + Math.floor(index / 3) * 210}px;background:white;font:13px sans-serif;pointer-events:none`
					document.body.append(label)
				}
			}, samples)
			await page.screenshot({ path: path.join(output, "symbols.png") })
			const original = await save()
			assert.equal(original.data.drawing.components.length, samples.length * 2)
			const joins = await page.evaluate((markup) => {
				const xml = new DOMParser().parseFromString(markup, "image/svg+xml")
				return [...xml.querySelectorAll('svg > g:first-of-type path[stroke-linecap]:not([stroke="none"])')].map(
					(path) => [path.getAttribute("stroke-linecap"), path.getAttribute("stroke-linejoin")]
				)
			}, original.markup)
			assert.equal(joins.length, 6)
			assert.ok(
				joins.every(([cap, join]) => cap === "round" && join === "round"),
				"Export preserves sealed transistor corners"
			)
			if (!isBaseline) {
				for (const group of original.data.drawing.components.filter((c) => c.type === "group")) {
					assert.deepEqual(new Set(group.components.map((w) => w.stroke.width)), new Set(["0.4pt", "0.8pt"]))
				}
				const lengths = await page.evaluate(() =>
					window.mainController.circuitComponents
						.filter((c) => c.fixedPins)
						.map((c) => ({
							id: c.referenceSymbol.tikzName,
							points: c.toJson().points,
							lengths: c.junctionLeads().map(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y)),
						}))
				)
				assert.equal(lengths.length, samples.filter((title) => !threeTerminal.has(title)).length)
				const step = 96 / 2.54 / 4
				for (const { id, points, lengths: pins } of lengths) {
					const bodyOnly = ["american resistor", "american inductor", "american potentiometer", "generic"].includes(id)
					assert.equal(pins.length, bodyOnly ? 0 : 2, id)
					for (const length of pins) assert.ok(length > 0 && length <= step + 0.001, id + " lead " + length)
					if (bodyOnly) assert.ok(Math.abs(Math.abs(points[1].y - points[0].y) - 2 * step) < 0.001)
					for (const { x, y } of points) {
						for (const value of [x, y]) {
							assert.ok(Math.abs(value - Math.round(value / step) * step) < 0.001, id + " tip " + value)
						}
					}
					if (bodyOnly || id === "capacitor")
						assert.equal(points[0].x, points[1].x, id + " starts vertical")
				}
				const leads = await page
					.locator("#canvas use, #canvas [data-symbol-id]")
					.evaluateAll((uses) =>
						uses
							.filter(
								(use) =>
									use.hasAttribute("data-symbol-id") ||
									(use.getAttribute("href") || use.getAttribute("xlink:href") || "").startsWith(
										"#path_"
									)
							)
							.flatMap((use) =>
								[...use.parentElement.children]
									.filter(
										(element) =>
											element.tagName === "line" &&
											element.getAttribute("stroke") !== "transparent"
									)
									.map((element) => Number.parseFloat(getComputedStyle(element).strokeWidth))
							)
					)
				assert.equal(leads.length, samples.filter((title) => !threeTerminal.has(title)).length * 2)
				for (const width of leads) assert.ok(Math.abs(width - (0.4 * 96) / 72) < 1e-5)
			}
			const portable = await context.newPage()
			await portable.setContent(
				`<style>body{margin:0;background:white}svg{width:1000px;height:auto}</style>${original.markup}`
			)
			await portable.screenshot({ path: path.join(output, "portable-svg.png") })
			await portable.close()
			// Exercise real dragging for every reviewed symbol, including grouped transistors.
			for (const [index, name] of samples.entries()) {
				const component = original.data.drawing.components[index * 2]
				if (name === "Potentiometer") assert.equal(component.symbolVersion, 5)
				const start = await page.evaluate((component) => {
					if (component.type === "group") {
						const [a, b] = component.components[0].points
						const point = new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2)
						const screen = point.matrixTransform(document.querySelector("#canvas").getScreenCTM())
						return { x: screen.x, y: screen.y }
					}
					const href =
						(component.type === "node" ? "#node_" : "#path_") +
						component.id.replaceAll(" ", "-") +
						(component.symbolVersion ? "-v" + component.symbolVersion : "")
					const use = [...document.querySelectorAll("#canvas use")].find(
						(use) => (use.getAttribute("href") || use.getAttribute("xlink:href")) === href
					)
					const rect = (
						use ||
						[...document.querySelectorAll("#canvas [data-symbol-id]")].find(
							(e) => e.getAttribute("data-symbol-id") === component.id
						)
					).getBoundingClientRect()
					return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
				}, component)
				await page.mouse.move(start.x, start.y)
				await page.mouse.down()
				await page.mouse.move(start.x + 24, start.y + 14, { steps: 5 })
				const expectedSnaps = threeTerminal.has(name) || name === "Potentiometer" ? 3 : 2
				assert.equal(await page.locator("#canvas [data-snap-indicator]").count(), expectedSnaps, name)
				assert.equal(await page.locator('#canvas rect[stroke="var(--bs-blue)"]').count(), 0, name)
				if (index === 0 || name === "Resistor")
					await page.screenshot({ path: path.join(output, `moving-${name.toLowerCase()}.png`) })
				await page.mouse.up()
				await page.keyboard.press("Control+z")
			}
			assert.deepEqual((await save()).data, original.data, "Drag/undo preserves every symbol")
			await load(original.destination)
			assert.deepEqual((await save()).data, original.data)
			await page.locator("#exportPNGButton").click()
			await exportDialogReady()
			const downloading = page.waitForEvent("download")
			await page.locator("#exportModalSave").click()
			await (await downloading).saveAs(path.join(output, "symbols.png-export.png"))
			await page.locator("#exportModal").waitFor({ state: "hidden" })
			await settled()
			await page.mouse.click(100, 1900)
			await page.evaluate(() =>
				document.querySelectorAll(".symbol-review-label").forEach((label) => label.remove())
			)
			await page.mouse.move(300, 170)
			await page.keyboard.down("Control")
			await page.mouse.wheel(0, -70)
			await page.keyboard.up("Control")
			await page.waitForTimeout(150)
			await page.screenshot({ path: path.join(output, "enlarged.png") })
			assert.deepEqual(errors, [])
			console.log("PASS: Symbol review, comparison wires, editable SVG round trip and PNG export.")
			return
		}
		assert.equal(
			await page.locator("#canvas").evaluate((e) => getComputedStyle(e).backgroundColor),
			"rgb(255, 255, 255)"
		)
		assert.equal(
			await page
				.locator("#canvas")
				.evaluate((e) => getComputedStyle(e).getPropertyValue("--bs-emphasis-color").trim()),
			"#000"
		)
		console.log("PASS: Chromium initializes the editor with white paper and pure black ink.")

		// Check the toolbar at widths on either side of the responsive breakpoints.
		for (const width of [1440, 1280, 1100, 900, 768, 750, 749, 700, 691, 690, 600, 511, 510, 430, 390, 375, 320]) {
			await page.setViewportSize({ width, height: 1000 })
			await page.waitForTimeout(150)
			const bounds = await page.evaluate(() => {
				const rect = (id) => document.querySelector(id).getBoundingClientRect()
				return [
					rect("#brand").right,
					rect("#controlsContainer").left,
					rect("#propertyEditorButton").right,
					rect(".navbar-toggler").width ? rect(".navbar-toggler").left : rect("#propertiesContainer").left,
				]
			})
			assert.ok(bounds[1] >= bounds[0] && bounds[3] >= bounds[2], width + "px header overlaps " + bounds)
			assert.ok(
				Math.abs(bounds[1] - bounds[0] - (bounds[3] - bounds[2])) < 1,
				width + "px toolbar off center " + bounds
			)
			if (width >= 691) {
				const rects = await page.locator("#ctNavbar .navbar-nav > li").evaluateAll((items) =>
					items.map((item) => {
						const r = item.getBoundingClientRect()
						return { x: r.x, right: r.right, width: r.width }
					})
				)
				for (let i = 1; i < rects.length; i++)
					assert.ok(rects[i].x >= rects[i - 1].right - 1, `Toolbar items overlap at ${width}px`)
				assert.ok(rects.at(-1).right <= width, `Help stays visible at ${width}px`)
				assert.equal(await page.locator("#ctNavbar .vr").count(), 2)
				const strokes = await page
					.locator("#addComponentButton path:first-child, #modeDrawLine path")
					.evaluateAll((paths) =>
						paths.map((path) => parseFloat(getComputedStyle(path).strokeWidth) * path.getScreenCTM().a)
					)
				assert.equal(strokes[0], strokes[1], `Picker and wire at ${width}px`)
			}
			await page.screenshot({ path: path.join(output, `layout-${width}.png`) })
		}
		await page.setViewportSize({ width: 1440, height: 1000 })
		console.log("PASS: Toolbar is centered across desktop and mobile widths, with two group dividers on desktop.")

		await page.mouse.click(300, 750)
		assert.equal(await page.locator("#leftOffcanvas").count(), 0)
		assert.equal(await page.locator("#componentFilterInput").count(), 0)
		await page.keyboard.press("a")
		await page.locator("#componentMenuList.show").waitFor()
		const catalog = await page
			.locator("#componentMenuList > .component-menu-item")
			.evaluateAll((items) =>
				Object.fromEntries(
					items.map((item) => [
						item.getAttribute("data-component-group"),
						[...item.querySelectorAll(".libComponent")].map((entry) => entry.title),
					])
				)
			)
		assert.deepEqual(Object.keys(catalog), ["Passive", "Active", "Sources, wiring, and switches", "Digital", "RF"])
		assert.equal(catalog.Miscellaneous, undefined)
		assert.equal(catalog.Mechanical, undefined)
		assert.equal(catalog.Instruments, undefined)
		assert.equal(catalog.Amplifiers, undefined)
		assert.equal(catalog.Wiring, undefined)
		assert.equal(catalog.Components, undefined)
		assert.equal(catalog["Switches, buttons and jumpers"], undefined)
		assert.equal(catalog.Basic, undefined)
		assert.deepEqual([...catalog.Passive].sort(), ["Capacitor", "Inductor", "Potentiometer", "Resistor"])
		assert.deepEqual([...catalog.Active].sort(), [
			"Buffer",
			"Diode",
			"NMOS",
			"NPN",
			"Operational amplifier",
			"PMOS",
			"PNP",
		])
		assert.deepEqual([...catalog["Sources, wiring, and switches"]].sort(), [
			"Ammeter",
			"Battery",
			"Controlled current source",
			"Controlled voltage source",
			"Current arrow",
			"Current source",
			"Earth ground",
			"Jump-over junction",
			"SPDT",
			"SPST",
			"Signal ground",
			"Sinusoidal voltage source",
			"Supply (bar)",
			"Unconnected terminal",
			"VCC/VDD",
			"Voltage source",
			"Voltmeter",
		])
		for (const group of [
			"Tubes",
			"Block diagram",
			"Diodes",
			"Transistors",
			"Inductors",
			"Resistive bipoles",
			"Capacitive and dynamic bipoles",
			"Sources and generators",
		])
			assert.equal(catalog[group], undefined)
		assert.ok(!Object.keys(catalog).some((name) => /bipole/i.test(name)))
		assert.deepEqual([...catalog.RF].sort(), ["Antenna", "Impedance", "Stub", "Transmission Line"])
		assert.deepEqual([...catalog.Digital].sort(), [
			"AND",
			"Buffer",
			"Flip-flop",
			"Inversion bubble",
			"Latch",
			"NAND",
			"NOR",
			"NOT",
			"OR",
			"XNOR",
			"XOR",
		])
		assert.equal(catalog.Switches, undefined)
		assert.ok(!Object.values(catalog).flat().includes("Junction"))
		for (const title of [
			"AND gate (american)",
			"Transmission gate (IEEE)",
			"Schmitt symbol for input pins",
			"Flip-flop T",
		])
			assert.ok(!Object.values(catalog).flat().includes(title), title)

		for (const title of [
			"Open",
			"Polygon",
			"Scissors",
			"Short",
			"Text",
			"Rectangle/Text",
			"Ellipse",
			"Straight line",
			"Straight arrow",
			"Arrow",
			"Connected terminal",
		])
			assert.ok(!Object.values(catalog).flat().includes(title), title)
		assert.ok(
			!Object.values(catalog)
				.flat()
				.some((title) => /european/i.test(title))
		)
		assert.equal(await page.locator("#addComponentButton svg").getAttribute("viewBox"), "0 0 24 24")
		assert.equal(await page.locator("#addComponentButton .solid").count(), 1)
		await page.locator('.component-menu-item[data-component-group="Active"]').hover()
		assert.ok(await page.locator('#submenu-Active .libComponent[title="NPN"]').isVisible())
		await page.screenshot({ path: path.join(output, "component-menu.png") })
		await closeComponentMenu()
		await page.mouse.click(300, 750)
		await page.keyboard.press("a")
		await page.locator("#componentMenuList.show").waitFor()
		assert.deepEqual(
			await page
				.locator("#componentMenuList > .component-menu-item")
				.evaluateAll((items) => items.map((item) => item.getAttribute("data-component-group"))),
			["Passive", "Active", "Sources, wiring, and switches", "Digital", "RF"]
		)
		await closeComponentMenu()
		await page.mouse.click(300, 750)
		console.log(
			"PASS: Toolbar transistor menu lists Passive, Active, Sources, wiring, and switches, Digital, and RF."
		)

		for (const [index, title] of ["NPN", "PNP", "NMOS", "PMOS", "Signal ground"].entries()) {
			await pick(title)
			await page.mouse.click(250 + index * 110, 350)
			await page.keyboard.press("Escape")
		}
		await pick("VCC/VDD")
		await page.mouse.click(800, 350)
		await page.keyboard.press("Escape")

		// Straight lines and arrows share the wire segment editor.
		await page.locator("#modeStraightLine").click()
		await page.mouse.click(250, 520)
		await page.mouse.click(450, 520)
		await page.keyboard.press("Enter")
		await page.keyboard.press("Escape")
		await page.mouse.dblclick(350, 520)
		await page.locator(".line-label-editor").fill("Gain = 10")
		await page.keyboard.press("Enter")
		await page.keyboard.press("Shift+a")
		assert.equal(
			await page.locator("#componentMenuList").evaluate((el) => el.classList.contains("show")),
			false,
			"Shift+A keeps the component menu closed"
		)
		await page.mouse.click(250, 620)
		await page.mouse.click(450, 620)
		await page.keyboard.press("Enter")
		await page.keyboard.press("Escape")
		await page.mouse.dblclick(350, 620)
		await page.locator(".line-label-editor").fill("Out")
		await page.mouse.click(300, 750)
		await settled()
		await page.screenshot({ path: path.join(output, "symbols.png") })
		const original = await save()
		assert.equal(original.data.drawing.components.length, 8)
		assert.equal(original.data.drawing.components.at(-1).endArrow, "stealth", "Shift+A draws an arrow")
		assert.equal(original.data.drawing.components.at(-2).segmentLabels[0].text, "Gain = 10")
		assert.equal(original.data.drawing.components.at(-1).segmentLabels[0].text, "Out")
		console.log("PASS: Six symbols, Shift+A arrow, line drawing and double-click labels.")

		const before = await box()
		await page.mouse.move(500, 700)
		await page.mouse.wheel(60, 90)
		await page.waitForFunction((before) => document.querySelector("#canvas").viewBox.baseVal.x !== before.x, before)
		const panned = await box()
		assert.equal(panned.width, before.width)
		assert.equal(panned.height, before.height)
		assert.ok(panned.x > before.x && panned.y > before.y)
		await page.keyboard.down("Control")
		await page.mouse.wheel(0, -50)
		await page.keyboard.up("Control")
		await page.waitForFunction(
			(before) => document.querySelector("#canvas").viewBox.baseVal.width < before.width,
			panned
		)
		const zoomed = await box()
		await page.mouse.click(500, 700)
		await page.mouse.down({ clickCount: 2 })
		await page.mouse.move(580, 750, { steps: 8 })
		await page.mouse.up()
		const dragged = await box()
		assert.equal(dragged.width, zoomed.width)
		assert.ok(dragged.x < zoomed.x && dragged.y < zoomed.y)
		const start = await box()
		await page.mouse.move(600, 650)
		await page.mouse.down()
		await page.mouse.move(640, 690, { steps: 5 })
		await page.mouse.up()
		assert.deepEqual(await box(), start, "A single drag still draws a selection box")
		console.log("PASS: Two-axis scroll pans, Ctrl+scroll zooms, double-click+drag pans, single drag selects.")

		const saved = await save()
		assert.deepEqual(saved.data, original.data, "Panning, zooming and selection preserve the drawing")
		assert.equal(saved.data.drawing.components.length, 8)
		assert.equal(saved.data.drawing.components.filter((c) => c.type === "group").length, 4)
		assert.ok(saved.markup.includes("<path"))
		assert.ok(!/<text[\s>]/.test(saved.markup), "Saved text is outlined for portable exports")
		await load(saved.destination)
		const restored = await save()
		assert.deepEqual(restored.data, saved.data, "Editable SVG round trip preserves every component")
		await load({
			name: "legacy.json",
			mimeType: "application/json",
			buffer: Buffer.from(JSON.stringify(saved.data.drawing)),
		})
		const legacy = await save()
		assert.deepEqual(legacy.data.drawing, saved.data.drawing, "Legacy JSON remains loadable")
		await load({
			name: "older-drawing.json",
			mimeType: "application/json",
			buffer: Buffer.from(
				JSON.stringify({
					version: "0.1",
					tikzSettings: {},
					components: [
						{
							type: "path",
							id: "european resistor",
							points: [
								{ x: 30, y: -80 },
								{ x: 100, y: -80 },
							],
						},
					],
				})
			),
		})
		assert.equal(
			(await save()).data.drawing.components[0].id,
			"european resistor",
			"Removed picker choices remain editable in older drawings"
		)
		await load({ name: "Drawing.svg", mimeType: "image/svg+xml", buffer: Buffer.from(saved.markup) })
		assert.deepEqual((await save()).data, saved.data)
		console.log("PASS: Default Drawing.svg download, editable SVG round trip, legacy JSON and outlined text.")

		await page.mouse.click(300, 750)
		await page.keyboard.press("ControlOrMeta+A")
		await page.keyboard.press("Backspace")
		await page.getByRole("button", { name: "Reset view", exact: true }).click()

		await page.locator("#helpButton").click()
		await page.locator("#helpModal").waitFor({ state: "visible" })
		await page.waitForTimeout(350)
		const help = await page.locator("#helpModal").innerText()
		assert.match(help, /^R\tRotate the selection or hovered object 90° counterclockwise$/m)
		assert.match(help, /^Shift\+R\tRotate clockwise$/m)
		assert.ok(help.includes("Ctrl/⌘+Shift+Z"))
		assert.doesNotMatch(help, /^R\tResistor$/m)
		assert.doesNotMatch(help, /^L\tInductor$/m)
		assert.doesNotMatch(help, /^C\tCapacitor$/m)
		assert.doesNotMatch(help, /^D\tDiode$/m)
		assert.doesNotMatch(help, /^G\tGround$/m)
		assert.ok(!help.includes("Place a component"))
		assert.ok(!help.includes("Alt/⌥+R"))
		assert.ok(!help.includes("Alt/⌥+L"))
		await page.keyboard.press("Escape")
		await page.locator("#helpModal").waitFor({ state: "hidden" })
		await settled()

		await pick("Resistor")
		await page.mouse.click(240, 240)
		await page.keyboard.press("Escape")
		assert.equal((await save()).data.drawing.components[0].id, "american resistor")
		await page.keyboard.press("l")
		await page.mouse.click(420, 240)
		await page.mouse.click(530, 240)
		await page.keyboard.press("Escape")
		assert.equal((await save()).data.drawing.components.length, 1, "L no longer places an inductor")
		await page.keyboard.press("ControlOrMeta+z")
		assert.equal((await save()).data.drawing.components.length, 0)
		if (process.platform === "darwin") {
			await page.keyboard.press("Meta+y")
			assert.equal((await save()).data.drawing.components.length, 0, "Command+Y does not redo")
		}
		await page.keyboard.press("ControlOrMeta+Shift+Z")
		assert.equal((await save()).data.drawing.components.length, 1)
		assert.equal((await save()).data.drawing.components[0].id, "american resistor")
		await page.mouse.click(240, 240)
		await page.keyboard.press("r")
		const rotated = await save()
		const resistorEnds = rotated.data.drawing.components[0].points
		assert.ok(
			Math.abs(resistorEnds[0].y - resistorEnds[1].y) < 0.001,
			"R rotates the resistor onto a horizontal lead"
		)
		await page.keyboard.press("Shift+r")
		const unrotated = await save()
		const unrotatedEnds = unrotated.data.drawing.components[0].points
		assert.ok(
			Math.abs(unrotatedEnds[0].x - unrotatedEnds[1].x) < 0.001,
			"Shift+R rotates the resistor back onto a vertical lead"
		)
		await page.screenshot({ path: path.join(output, "rotate-r.png") })
		console.log("PASS: R/Shift+R rotate, Command+Shift+Z redoes, component keys no longer place symbols.")

		await page.mouse.click(300, 750)
		await page.keyboard.press("ControlOrMeta+A")
		await page.keyboard.press("Backspace")
		await page.getByRole("button", { name: "Reset view", exact: true }).click()
		const snapCountWhileDragging = async (x, y) => {
			await page.mouse.move(x, y)
			await page.mouse.down()
			await page.mouse.move(x + 12, y + 8, { steps: 8 })
			const count = await page.locator("[data-snap-indicator=true]").count()
			await page.mouse.up()
			return count
		}
		await pick("Jump-over junction")
		await page.mouse.click(280, 280)
		await page.keyboard.press("Escape")
		assert.ok((await snapCountWhileDragging(280, 280)) >= 4)
		await page.locator("#modeJunction").click()
		await page.mouse.click(760, 280)
		await page.keyboard.press("Escape")
		if (!(await page.locator("#properties").isVisible())) await page.locator("#propertyEditorButton").click()
		await page.mouse.click(760, 280)
		const junctionType = page
			.locator("#properties")
			.locator("select")
			.filter({ has: page.locator('option[value="sum"]') })
		assert.equal(await junctionType.inputValue(), "sum")
		const signs = page.locator("#properties").getByRole("group", { name: "Corner signs" })
		assert.ok(await signs.isVisible())
		await signs.getByRole("button", { name: "Upper left plus" }).click()
		assert.equal(await signs.getByRole("button", { name: "Upper left plus" }).getAttribute("aria-pressed"), "true")
		await signs.getByRole("button", { name: "Lower right minus" }).click()
		assert.equal(
			await signs.getByRole("button", { name: "Lower right minus" }).getAttribute("aria-pressed"),
			"true"
		)
		const summingLook = await page.evaluate(() => {
			const group = document.querySelector('#canvas [data-symbol-id="summing junction"]')
			const circle = group?.querySelector("circle")
			const sel = document.querySelector("#canvas .selectionElement")
			const shown = [...(group?.querySelectorAll("[data-junction-corner]") ?? [])].filter(
				(el) => el.getAttribute("display") !== "none"
			)
			const marks = shown.flatMap((el) =>
				[...el.querySelectorAll("[data-corner-sign]")].filter((path) => path.getAttribute("display") !== "none")
			)
			const c = circle?.getBoundingClientRect()
			const s = sel?.getBoundingClientRect()
			return {
				corners: shown.map((el) => el.getAttribute("data-junction-corner")).sort(),
				signs: marks.map((path) => path.getAttribute("data-corner-sign")).sort(),
				circle: c && { w: c.width, h: c.height, cx: c.x + c.width / 2, cy: c.y + c.height / 2 },
				sel: s && { w: s.width, h: s.height },
				marks: marks.map((path) => {
					const r = path.getBoundingClientRect()
					return {
						sign: path.getAttribute("data-corner-sign"),
						w: r.width,
						h: r.height,
						cx: r.x + r.width / 2,
						cy: r.y + r.height / 2,
					}
				}),
			}
		})
		assert.deepEqual(summingLook.corners, ["nw", "se"])
		assert.deepEqual(summingLook.signs, ["minus", "plus"])
		const plus = summingLook.marks.find((mark) => mark.sign === "plus")
		const minus = summingLook.marks.find((mark) => mark.sign === "minus")
		assert.ok(plus.w > 8 && plus.h > 8, "plus mark is visible: " + JSON.stringify(plus))
		assert.ok(minus.w > 8 && minus.h > 0.3, "minus mark is visible: " + JSON.stringify(minus))
		assert.ok(
			summingLook.sel.w < summingLook.circle.w * 1.6 && summingLook.sel.h < summingLook.circle.h * 1.6,
			"selection hugs the junction circle: " + JSON.stringify(summingLook)
		)
		assert.ok(plus.cx < summingLook.circle.cx && plus.cy < summingLook.circle.cy, "plus is upper left")
		assert.ok(minus.cx > summingLook.circle.cx && minus.cy > summingLook.circle.cy, "minus is lower right")
		await page.screenshot({ path: path.join(output, "junction-plus.png") })
		await junctionType.selectOption("multiplication")
		assert.equal(
			await page.evaluate(
				() => document.querySelector('#canvas [data-symbol-id="multiplying junction"]')?.tagName
			),
			"g"
		)
		assert.equal(
			await page.evaluate(() => document.querySelector('#canvas [data-symbol-id="summing junction"]')),
			null
		)
		assert.ok(await page.locator("#properties").getByRole("group", { name: "Corner signs" }).isVisible())
		await page.screenshot({ path: path.join(output, "junction-corners.png") })
		assert.ok((await snapCountWhileDragging(760, 280)) >= 4)
		await pick("NPN")
		await page.mouse.click(520, 280)
		await page.keyboard.press("Escape")
		assert.ok((await snapCountWhileDragging(520, 280)) >= 3)
		await pick("Operational amplifier")
		await page.mouse.click(280, 430)
		await page.keyboard.press("Escape")
		assert.ok((await snapCountWhileDragging(280, 430)) === 3)
		await pick("Buffer", "Active")
		await page.mouse.click(520, 430)
		await page.keyboard.press("Escape")
		assert.ok((await snapCountWhileDragging(520, 430)) >= 2)
		const selectionSize = async (x, y) => {
			await page.mouse.click(x, y)
			return page.evaluate(
				({ x, y }) => {
					const boxes = [...document.querySelectorAll("#canvas rect.selectionElement")]
						.filter((el) => getComputedStyle(el).display !== "none")
						.map((el) => {
							const r = el.getBoundingClientRect()
							return {
								w: Number(el.getAttribute("width")),
								h: Number(el.getAttribute("height")),
								left: r.left,
								right: r.right,
								top: r.top,
								bottom: r.bottom,
							}
						})
					return (
						boxes.find((box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) ||
						boxes.at(-1) ||
						null
					)
				},
				{ x, y }
			)
		}
		const bufferBox = await selectionSize(520, 430)
		await page.screenshot({ path: path.join(output, "buffer-bbox.png") })
		const opampBox = await selectionSize(280, 430)
		await page.screenshot({ path: path.join(output, "opamp-bbox.png") })
		assert.ok(bufferBox && opampBox, "buffer and op amp selection boxes are visible")
		assert.ok(
			Math.abs(bufferBox.w - opampBox.w) < 1 && Math.abs(bufferBox.h - opampBox.h) < (0.5 * 96) / 2.54 / 4,
			"op amp selection matches buffer: " + JSON.stringify({ bufferBox, opampBox })
		)
		await pick("SPDT")
		await page.mouse.click(280, 580)
		await page.keyboard.press("Escape")
		assert.ok((await snapCountWhileDragging(280, 580)) >= 3)
		const properties = page.locator("#propertiesEntries")
		if (!(await page.locator("#properties").isVisible())) await page.locator("#propertyEditorButton").click()
		assert.equal(await properties.getByText("State", { exact: true }).count(), 0)
		assert.equal(await properties.getByText("Arrow", { exact: true }).count(), 0)
		await pick("SPST")
		await page.mouse.click(540, 580)
		await page.keyboard.press("Escape")
		await page.mouse.click(540, 572)
		assert.ok(await properties.getByText("State", { exact: true }).isVisible())
		assert.equal(await properties.locator("select").first().inputValue(), "open")
		assert.equal(await properties.getByText("Arrow", { exact: true }).count(), 0)
		await pick("Transmission Line")
		await page.mouse.click(220, 720)
		await page.mouse.click(520, 720)
		await page.keyboard.press("Escape")
		const barrel = await page.evaluate(
			() => document.querySelector("#canvas [data-tline-barrel]")?.getAttribute("d") || ""
		)
		assert.ok(barrel.includes("H"), barrel)
		assert.ok(barrel.includes(String(96 / 2.54 / 8)), barrel)
		await pick("Stub")
		await page.mouse.click(560, 720)
		await page.keyboard.press("Escape")
		const stubBarrel = await page.evaluate(() => {
			const use = [...document.querySelectorAll("#canvas use")].find((node) =>
				(node.getAttribute("href") || node.getAttribute("xlink:href") || "").includes("node_tlinestub")
			)
			const symbol = document.querySelector("#node_tlinestub-v5")
			return {
				found: use?.href.baseVal === "#node_tlinestub-v5",
				barrel: symbol?.querySelector("[data-tline-barrel]")?.getAttribute("d") || "",
			}
		})
		assert.ok(stubBarrel.found, "stub was not placed")
		assert.ok(stubBarrel.barrel.includes(String(96 / 2.54 / 8)), stubBarrel.barrel)
		await pick("Antenna")
		await page.mouse.click(700, 430)
		await page.keyboard.press("Escape")
		const antennaHit = await page.evaluate(() => {
			const use = [...document.querySelectorAll("#canvas use")].find((node) =>
				(node.getAttribute("href") || node.getAttribute("xlink:href") || "").includes("node_bareantenna")
			)
			const box = use.getBoundingClientRect()
			const paths = [...document.querySelector("#node_bareantenna-v2").querySelectorAll("path")].map(
				(path) => path.getAttribute("d") || ""
			)
			const resistor = document.querySelector("#path_american-resistor-v2 path")?.getAttribute("d") || ""
			const impedance = document.querySelector("#path_generic-v2 path")?.getAttribute("d") || ""
			return { x: box.x + box.width / 2, y: box.y + box.height / 2, paths, resistor, impedance }
		})
		assert.equal(antennaHit.paths.length, 1)
		assert.ok(antennaHit.paths[0].includes("L0 0"), antennaHit.paths[0])
		assert.ok(antennaHit.paths[0].includes("M-9.4488189 -14.17322835"), antennaHit.paths[0])
		assert.ok(!antennaHit.paths.some((d) => /^M0 0V/.test(d)), "antenna still has a mast")
		assert.ok(antennaHit.impedance.includes("H9.4488189V4.72440945"))
		assert.ok(antennaHit.resistor.includes("9.4488189"))
		await page.mouse.click(antennaHit.x, antennaHit.y)
		assert.ok(await properties.getByText("Waves", { exact: true }).isVisible())
		assert.equal(await properties.locator("select").first().inputValue(), "none")
		await page.screenshot({ path: path.join(output, "snap-terminals.png") })
		console.log(
			"PASS: Grid terminal highlights, SPDT leads, switch/antenna properties, junctions and stretched t-line."
		)

		await page.mouse.click(300, 750)
		await page.keyboard.press("ControlOrMeta+A")
		await page.keyboard.press("Backspace")
		await page.getByRole("button", { name: "Reset view", exact: true }).click()
		const step = 96 / 2.54 / 4
		const worldClick = async (gx, gy) => {
			const pos = await page.evaluate(
				({ gx, gy, step }) => {
					const p = new DOMPoint(gx * step, gy * step).matrixTransform(
						document.querySelector("#canvas").getScreenCTM()
					)
					return { x: p.x, y: p.y }
				},
				{ gx, gy, step }
			)
			await page.mouse.click(pos.x, pos.y)
		}
		await page.locator("#modeConnectedTerminal").click()
		await worldClick(8, -12)
		await page.keyboard.press("Escape")
		await page.locator("#modeJunction").click()
		await worldClick(8, -18)
		await page.keyboard.press("Escape")
		await page.mouse.click(
			...(await page.evaluate(
				({ step }) => {
					const p = new DOMPoint(8 * step, -18 * step).matrixTransform(
						document.querySelector("#canvas").getScreenCTM()
					)
					return [p.x, p.y]
				},
				{ step }
			))
		)
		assert.ok(await page.locator("#canvas [data-symbol-id='summing junction']").count())
		assert.equal(
			await page
				.locator("#properties")
				.locator("select")
				.filter({ has: page.locator('option[value="sum"]') })
				.inputValue(),
			"sum"
		)
		await page.screenshot({ path: path.join(output, "toolbar-junction.png") })
		await pick("Unconnected terminal")
		await worldClick(14, -12)
		await page.keyboard.press("Escape")
		await pick("SPST")
		await worldClick(24, -12)
		await page.keyboard.press("Escape")
		await pick("SPDT")
		await worldClick(36, -12)
		await page.keyboard.press("Escape")
		const contactR = (96 / 2.54 / 4) * 0.175
		const terminalR = 1.5080314961
		const terminals = await page.evaluate(() => {
			const rOf = (sel) => Number(document.querySelector(sel)?.getAttribute("r"))
			const dots = [...document.querySelectorAll('symbol[id$="-v2"] [data-contact-dot]')].map((el) =>
				Number(el.getAttribute("r"))
			)
			const useOf = (id) =>
				[...document.querySelectorAll("#canvas use")].find((el) =>
					(el.getAttribute("href") || el.getAttribute("xlink:href") || "").includes(id)
				)
			const boxOf = (id) => {
				const r = useOf(id)?.getBoundingClientRect()
				return r && { w: r.width, h: r.height, x: r.x, y: r.y }
			}
			return {
				circ: rOf("#node_circ circle"),
				ocirc: rOf("#node_ocirc-v2 circle"),
				dots,
				hrefs: [...document.querySelectorAll("#canvas use")].map(
					(el) => el.getAttribute("href") || el.getAttribute("xlink:href")
				),
				circBox: boxOf("node_circ"),
				ocircBox: boxOf("node_ocirc"),
			}
		})
		assert.ok(Math.abs(terminals.circ - terminalR) < 1e-6, "circ r " + terminals.circ)
		assert.ok(Math.abs(terminals.ocirc - contactR) < 1e-6, "ocirc r " + terminals.ocirc)
		assert.ok(terminals.dots.length >= 5, "switch contact dots " + terminals.dots.length)
		assert.ok(
			terminals.dots.every((r) => Math.abs(r - contactR) < 1e-6),
			"switch contacts span 0.35 grid steps: " + terminals.dots.join(",")
		)
		assert.ok(
			terminals.hrefs.some((href) => href.includes("node_circ")) &&
				terminals.hrefs.some((href) => href.includes("node_ocirc")),
			"placed terminals: " + JSON.stringify(terminals)
		)
		assert.ok(terminals.circBox?.w > 1 && terminals.ocircBox?.w > 1, JSON.stringify(terminals))
		assert.ok(
			Math.abs(terminals.circBox.w - terminals.ocircBox.w) / terminals.ocircBox.w < 0.5,
			"circ and ocirc similar size: " + JSON.stringify(terminals)
		)
		await page.screenshot({
			path: path.join(output, "terminal-radii-close.png"),
			clip: {
				x: Math.max(0, terminals.circBox.x - 40),
				y: Math.max(0, terminals.circBox.y - 40),
				width: Math.min(520, terminals.ocircBox.x - terminals.circBox.x + terminals.ocircBox.w + 200),
				height: 120,
			},
		})
		await page.screenshot({ path: path.join(output, "terminal-radii.png") })
		console.log("PASS: Toolbar dot keeps its original size. Menu contacts span 0.35 steps.")

		await page.locator("#exportPNGButton").click()
		await exportDialogReady()
		assert.equal(await page.locator("#exportModalCopy").isVisible(), true)
		assert.equal(await page.locator("#exportModalSave").isVisible(), true)
		await page.screenshot({ path: path.join(output, "export-png-copy.png") })
		await page.locator("#exportModalCopy").click()
		await waitCopied()
		const pngClip = await clipboardContents()
		assert.ok(pngClip.types.includes("image/png"), pngClip.error || pngClip.types.join(","))
		assert.deepEqual(pngClip.png.magic, [137, 80, 78, 71, 13, 10, 26, 10])
		assert.ok(pngClip.png.size > 100)
		const downloading = page.waitForEvent("download")
		await page.locator("#exportModalSave").click()
		const png = await downloading
		assert.equal(png.suggestedFilename(), "Drawing.png")
		const pngPath = path.join(output, "Drawing.png")
		await png.saveAs(pngPath)
		assert.deepEqual((await fs.readFile(pngPath)).subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
		await page.locator("#exportModal").waitFor({ state: "hidden" })
		await settled()
		await page.keyboard.press("ControlOrMeta+Shift+E")
		await exportDialogReady()
		await page.waitForFunction(() => (document.querySelector("#exportedContent")?.value || "").includes("<svg"))
		assert.equal(await page.locator("#exportModalCopy").isVisible(), true)
		await page.screenshot({ path: path.join(output, "export-svg-copy.png") })
		await page.locator("#exportModalCopy").click()
		await waitCopied()
		const svgClip = await clipboardContents()
		assert.ok(svgClip.text.includes("<svg"), svgClip.error || svgClip.text.slice(0, 120))
		await page.locator("#exportModal .btn-close").click()
		await page.locator("#exportModal").waitFor({ state: "hidden" })
		await settled()
		await page.mouse.click(600, 800)
		await page.getByRole("button", { name: "Reset view", exact: true }).click()
		await page.screenshot({ path: path.join(output, "final.png") })
		assert.deepEqual(errors, [], "No browser runtime errors or local asset failures")
		console.log("PASS: PNG and SVG clipboard copy; PNG save; no runtime errors or failed local assets.")
	} finally {
		await page.screenshot({ path: path.join(output, "last-state.png") }).catch(() => {})
		await context.tracing.stop({ path: path.join(output, "trace.zip") })
		await browser.close()
		console.log(`Screenshots, downloads and Playwright trace: ${output}`)
	}
}

main().catch((error) => {
	console.error(error)
	process.exitCode = 1
})
