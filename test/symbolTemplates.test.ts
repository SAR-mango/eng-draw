import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { symbolTemplate } from "../src/scripts/utils/symbolTemplates.ts"
import { buildDrawingFile, embedDrawing, ownDrawingText, readDrawingFile } from "../src/scripts/utils/drawingFile.ts"

test("only the six redesigned symbols use wire templates", () => {
	assert.equal(symbolTemplate("ground"), null)
	assert.equal(symbolTemplate("npn_bodydiode"), null)
	assert.equal(symbolTemplate("resistor"), null)
	for (const name of ["npn", "pnp", "nmos", "pmos", "sground", "vcc"]) {
		const template = symbolTemplate(name)!
		assert.ok(template.components.length > 0)
		for (const wire of template.components) {
			assert.equal(wire.directions.length, wire.points.length - 1)
			assert.ok(wire.points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)))
		}
		const file = buildDrawingFile({ version: "0.1", tikzSettings: {}, components: [template] }, name, "light")
		assert.deepEqual(readDrawingFile(embedDrawing("<svg></svg>", file), ownDrawingText), { svg: true, file })
	}
})

test("BJT uses 0.4 pt strokes and bent collector/emitter leads", () => {
	const g = 96 / 2.54 / 4
	for (const name of ["npn", "pnp"]) {
		const wires = symbolTemplate(name)!.components
		assert.deepEqual(
			wires[0].points,
			[
				{ x: -g, y: 0 },
				{ x: 0, y: 0 },
			],
			"the base lead connects horizontally to the center of the base bar"
		)
		assert.deepEqual(wires[0].directions, ["--"])
		assert.deepEqual(wires[1].points, [
			{ x: 0, y: -g / 2 },
			{ x: 0, y: g / 2 },
		])
		for (const wire of wires) assert.deepEqual(wire.stroke?.width, { value: 0.4, unit: "pt" })
		assert.deepEqual(
			wires[2].points,
			wires[3].points.map(({ x, y }) => ({ x, y: -y })),
			"the emitter and collector branches share symmetric geometry"
		)
		assert.deepEqual(wires[2].points, [
			{ x: 0, y: g / 4 },
			{ x: g, y: 0.75 * g },
		])
		assert.deepEqual(wires[4].points, [
			{ x: g, y: -0.75 * g },
			{ x: g, y: -g },
		])
		assert.deepEqual(wires[5].points, [
			{ x: g, y: 0.75 * g },
			{ x: g, y: g },
		])
	}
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
	for (const name of ["nmos", "pmos"]) {
		assert.deepEqual(symbolTemplate(name)!.components[0].points[0], { x: -g, y: 0 })
		const points = symbolTemplate(name)!.components.flatMap((wire) => wire.points)
		assert.ok(points.some((p) => p.x === g && p.y === -g) && points.some((p) => p.x === g && p.y === g))
	}
})

test("signal ground is a closed triangle with no tail and templates are independent", () => {
	const g = 96 / 2.54 / 4
	const ground = symbolTemplate("sground")!
	assert.equal(ground.components.length, 1)
	const points = ground.components[0].points
	assert.deepEqual(points[0], points.at(-1))
	assert.equal(new Set(points.map((p) => p.y)).size, 2)
	const xs = points.map((p) => p.x)
	assert.ok(
		Math.abs(Math.max(...xs) - Math.min(...xs) - 0.8 * 1.33 * g) < 0.01,
		"signal ground is 33% wider than the resistor body"
	)
	ground.components[0].points[0].x = 0
	assert.notEqual(symbolTemplate("sground")!.components[0].points[0].x, 0)
})

test("placed signal and earth grounds are 33% wider than the resistor zigzag", () => {
	const g = 96 / 2.54 / 4
	const half = (0.4 * 1.33 * g).toFixed(8).replaceAll(".", "\\.")
	const svg = readFileSync("src/data/symbols.svg", "utf8")
	const signal = svg.match(/id="node_sground"[\s\S]*?<\/symbol>/)?.[0] ?? ""
	const earth = svg.match(/id="node_tlground"[\s\S]*?<\/symbol>/)?.[0] ?? ""
	assert.match(signal, new RegExp(`M-${half} 0H${half}L0 ${half}Z`))
	assert.match(earth, new RegExp(`M-${half} 0H${half}`))
	assert.equal(earth.includes("<circle"), false)
	assert.match(earth, /M-0\.75590551 7\.2H0\.75590551/)
	const bars = [...earth.matchAll(/M(-?[\d.]+) [\d.]+H([\d.]+)/g)].map((match) => Number(match[2]) - Number(match[1]))
	assert.equal(bars.length, 4)
	assert.ok(bars[3] < bars[2] / 2, "the bottom earth mark is a short line")
})
