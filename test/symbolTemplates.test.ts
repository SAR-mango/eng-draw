import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { symbolTemplate } from "../src/scripts/utils/symbolTemplates.ts"
import { buildDrawingFile, embedDrawing, ownDrawingText, readDrawingFile } from "../src/scripts/utils/drawingFile.ts"

test("transistor templates are groups of editable wires", () => {
	assert.equal(symbolTemplate("ground"), null)
	assert.equal(symbolTemplate("npn_bodydiode"), null)
	assert.equal(symbolTemplate("resistor"), null)
	for (const name of ["npn", "pnp", "nmos", "pmos"]) {
		const template = symbolTemplate(name)!
		assert.ok(template.components.length > 0)
		for (const wire of template.components) {
			assert.equal(wire.directions.length, wire.points.length - 1)
			assert.equal(wire.arrowControls, false)
			assert.ok(wire.points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)))
		}
		const file = buildDrawingFile({ version: "0.1", tikzSettings: {}, components: [template] }, name, "light")
		assert.deepEqual(readDrawingFile(embedDrawing("<svg></svg>", file), ownDrawingText), { svg: true, file })
	}
})

test("MOSFETs use a 3 × 4 terminal envelope with heavy bars and thin leads", () => {
	const g = 96 / 2.54 / 4
	for (const name of ["nmos", "pmos"]) {
		const wires = symbolTemplate(name)!.components
		const base = 0
		assert.deepEqual(wires[0].points, [
			{ x: -g, y: 0 },
			{ x: base, y: 0 },
		])
		assert.deepEqual(wires[1].points, [
			{ x: base, y: -g },
			{ x: base, y: g },
		])
		for (const [index, wire] of wires.entries()) {
			const heavy = index === 1 || index === 2
			assert.deepEqual(wire.stroke.width, { value: heavy ? 0.72 : 0.4, unit: "pt" })
		}
		assert.equal(wires[2].points[0].x, 0.35 * g)
	}
	for (const name of ["nmos", "pmos"]) {
		const wires = symbolTemplate(name)!.components.slice(-4)
		for (const [branch, sign] of [
			[0, -1],
			[2, 1],
		]) {
			const start = wires[branch].points[0]
			const mid = wires[branch].points[1]
			const [joint, bend, end] = wires[branch + 1].points
			assert.deepEqual(joint, mid)
			assert.deepEqual(end, { x: 2 * g, y: sign * 2 * g })
			assert.equal(bend.x, end.x)
			assert.ok(Math.abs((mid.x - start.x) * (bend.y - start.y) - (mid.y - start.y) * (bend.x - start.x)) < 1e-6)
			assert.ok(mid.x > start.x + 0.5 * g && mid.x < bend.x - 0.5 * g)
		}
	}
})

test("bipolar symbols have symmetric leads and a half-step base pin", () => {
	const g = 96 / 2.54 / 4
	for (const name of ["npn", "pnp"]) {
		const wires = symbolTemplate(name)!.components
		assert.deepEqual(
			wires.map((w) => w.stroke.width.value),
			[0.4, 0.8, 0.4, 0.4, 0.4, 0.4]
		)
		assert.deepEqual(
			wires.map((w) => w.points.map((p) => [p.x / g, p.y / g].map((v) => +v.toFixed(3)))),
			[
				[
					[-1, 0],
					[-0.5, 0],
				],
				[
					[-0.5, -1.25],
					[-0.5, 1.25],
				],
				[
					[-0.5, -0.5],
					[1, -1.25],
				],
				[
					[1, -1.25],
					[1, -2],
				],
				[
					[-0.5, 0.5],
					[1, 1.25],
				],
				[
					[1, 1.25],
					[1, 2],
				],
			]
		)
		assert.deepEqual(
			wires.map((w) => w.startArrow || w.endArrow || ""),
			["", "", name === "pnp" ? "stealth" : "", "", name === "npn" ? "stealth" : "", ""]
		)
	}
})
test("only the emitter or source has an arrow, with polarity set by the type", () => {
	for (const name of ["npn", "nmos"]) {
		const arrows = symbolTemplate(name)!.components.filter((wire) => wire.endArrow)
		assert.equal(arrows.length, 1)
		assert.equal(arrows[0].endArrow, "stealth")
		assert.ok(arrows[0].points.every((point) => point.y > 0))
	}
	for (const name of ["pnp", "pmos"]) {
		const arrows = symbolTemplate(name)!.components.filter((wire) => wire.startArrow)
		assert.equal(arrows.length, 1)
		assert.equal(arrows[0].startArrow, "stealth")
		assert.ok(arrows[0].points.every((point) => point.y < 0))
	}
})

test("legacy signal and earth grounds match the supply bar width", () => {
	const g = 96 / 2.54 / 4
	const half = (g / 2).toFixed(8).replaceAll(".", "\\.")
	const svg = readFileSync("src/data/symbols.svg", "utf8")
	const signal = svg.match(/id="node_sground"[\s\S]*?<\/symbol>/)?.[0] ?? ""
	const earth = svg.match(/id="node_tlground"[\s\S]*?<\/symbol>/)?.[0] ?? ""
	assert.match(signal, new RegExp(`M-${half} 0H${half}L0 ${half}Z`))
	assert.match(earth, new RegExp(`M-${half} 0H${half}`))
	assert.equal(earth.includes("<circle"), false)
	const bars = [...earth.matchAll(/M(-?[\d.]+) [\d.]+H([\d.]+)/g)].map((match) => Number(match[2]) - Number(match[1]))
	assert.equal(bars.length, 3)
	assert.ok(bars[0] > bars[1] && bars[1] > bars[2])
	assert.ok(bars[2] < bars[0] / 6)
})
