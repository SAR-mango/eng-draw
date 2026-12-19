import assert from "node:assert/strict"
import { test } from "node:test"
import { latestDesignVersion, symbolDesign } from "../src/scripts/utils/symbolDesign.ts"
import { gridStep, strokePx, bodyStrokePx } from "../src/scripts/utils/rfGeometry.ts"
import { ieeeGateLayout } from "../src/scripts/utils/ieeeGateGeometry.ts"

const near = (value: number, target: number) => assert.ok(Math.abs(value - target) < 1e-6, `${value} vs ${target}`)
const paths = (name: string, version?: number) =>
	[...symbolDesign(name, false, version)!.svg.matchAll(/<path d="([^"]+)"/g)].map((match) =>
		[...match[1].matchAll(/-?[\d.]+/g)].map((n) => Number(n[0]) / gridStep)
	)

test("battery plates alternate in length at a constant pitch", () => {
	const [plate] = paths("battery")
	const xs = [-0.675, -0.225, 0.225, 0.675]
	for (const [index, x] of xs.entries()) {
		near(plate[index * 3], x)
		near(plate[index * 3 + 2] - plate[index * 3 + 1], index % 2 ? 0.8 : 2)
	}
})

test("one-step power symbols have the same connection point and a 100/50/10 earth taper", () => {
	for (const name of ["sground", "tlground", "vcc", "supply-up-flat"]) {
		assert.deepEqual(symbolDesign(name)!.pins, [["center", 0, 0]])
		const [stem, bar] = paths(name)
		near(stem[0], 0)
		near(stem[1], 0)
		near(bar[0], -0.5)
		near(bar[2], name === "vcc" ? 0 : 0.5)
	}
	const [stem, bars] = paths("tlground")
	assert.equal(stem.length, 3)
	near(bars[2] - bars[0], 1)
	near(bars[5] - bars[3], 0.5)
	near(bars[8] - bars[6], 0.1)
	near(bars[7] - bars[4], 0.25)
})

test("passive bodies, switches and amplifiers use stable variant anchors", () => {
	for (const name of [
		"american resistor",
		"american inductor",
		"generic",
		"normal open switch",
		"normal closed switch",
	]) {
		assert.deepEqual(symbolDesign(name)!.pins.slice(0, 2), [
			["START", -1, 0],
			["END", 1, 0],
		])
	}
	for (const name of ["capacitor", "american resistor", "american inductor"]) {
		assert.deepEqual(symbolDesign("variable " + name)!.pins.slice(0, 2), symbolDesign(name)!.pins)
	}
	const [cap] = paths("capacitor")
	near(cap[3] - cap[0], 0.4)
	near(cap[2] - cap[1], 1.6)
	assert.deepEqual(symbolDesign("spdt")!.pins, symbolDesign("cute spdt down")!.pins)
	assert.deepEqual(symbolDesign("op amp")!.pins.slice(0, 3), [
		["+", -2, -1],
		["-", -2, 1],
		["out", 3, 0],
	])
	assert.deepEqual(symbolDesign("buffer")!.pins[1], ["out", 3, 0])
})

test("fixed and variable inductors have four equal open arches between the leads", () => {
	for (const name of ["american inductor", "variable american inductor"]) {
		const d = symbolDesign(name)!.svg.match(/<path d="([^"]+)"/)![1]
		const [start, ...arches] = d.split("a")
		const [x, y] = start.slice(1).split(" ").map(Number)
		near(x, -gridStep)
		assert.equal(y, 0)
		assert.equal(arches.length, 4)
		for (const arch of arches) {
			const [rx, ry, rotation, large, sweep, dx, dy] = arch.split(" ").map(Number)
			near(rx, gridStep / 4)
			near(ry, gridStep / 2)
			near(dx, 2 * rx)
			assert.deepEqual([rotation, large, sweep, dy], [0, 0, 1, 0])
		}
	}
})

test("the stub starts at the connection point and preserves the version 4 feed", () => {
	assert.deepEqual(symbolDesign("tlinestub")!.pins, [["center", 0, 0]])
	assert.equal(paths("tlinestub", 3).length, 0)
	assert.equal(symbolDesign("tlinestub")!.svg, symbolDesign("tlinestub", false, 3)!.svg)
	const [pin] = paths("tlinestub", 4)
	assert.deepEqual(pin.slice(0, 2), [0, 0])
	near(pin[2], 1)
	assert.deepEqual(symbolDesign("tline")!.pins, [
		["START", -1.5, 0],
		["END", 1.5, 0],
	])
})

test("compact pins stop at the first available grid point and leave toolbar artwork alone", () => {
	assert.equal(symbolDesign("op amp")!.pins.length, 3)
	assert.equal(symbolDesign("op amp", false, 2)!.pins.length, 5)
	assert.deepEqual(
		symbolDesign("spdt")!.pins.map((pin) => pin[1]),
		[-1, 1, 1]
	)
	for (const name of ["circ", "summing junction", "multiplying junction"]) assert.equal(symbolDesign(name), undefined)
	for (const kind of ["and", "nand", "or", "nor", "xor", "xnor"]) {
		for (let inputs = 2; inputs <= 8; inputs++) {
			const layout = ieeeGateLayout("ieeestd " + kind + " port", inputs, false, ["in 1"], 3)!
			for (const pin of layout.pins) near(pin.x / gridStep, Math.round(pin.x / gridStep))
			for (const lead of layout.svg.matchAll(/<path fill="none" d="M(-?[\d.]+) -?[\d.]+H(-?[\d.]+)"/g)) {
				assert.ok(Math.abs(Number(lead[1]) - Number(lead[2])) < gridStep)
			}
		}
	}
})

test("version 2 digital gates keep one pin span across families and cap width at five steps", () => {
	for (let inputs = 2; inputs <= 8; inputs++) {
		const common = ieeeGateLayout("ieeestd and port", inputs, false, [], 2)!
		for (const kind of ["and", "nand", "or", "nor", "xor", "xnor"]) {
			const layout = ieeeGateLayout("ieeestd " + kind + " port", inputs, true, ["in 1"], 2)!
			assert.deepEqual(layout.pins, common.pins)
			assert.ok(layout.svg.includes('stroke-width="' + bodyStrokePx + '"'))
			assert.ok(layout.svg.includes('data-user-bubble="in 1"'))
			const d = layout.svg.match(/<path class="fillable"[^>]* d="([^"]+)"/)![1]
			const left = Number(d.match(/^M(-?[\d.]+)/)![1])
			const right = kind.endsWith("and") ? -left : Number(d.split("C")[1].split(" ")[4])
			const width = (right - left) / gridStep
			if (inputs === 2) near(width, 3.5)
			assert.ok(width <= 5.00001)
		}
	}
	assert.deepEqual(symbolDesign("ieeestd buffer port")!.pins, symbolDesign("ieeestd not port")!.pins)
})

test("stroke weights are in paper units, independent of the snap grid", () => {
	near((strokePx * 72) / 96, 0.4)
	near((bodyStrokePx * 72) / 96, 0.72)
	for (const name of [
		"op amp",
		"battery",
		"american resistor",
		"empty Schottky diode",
		"tline",
		"bareTXantenna",
		"latch JK",
		"spdt",
		"american controlled voltage source",
	]) {
		const { svg } = symbolDesign(name)!
		assert.ok(svg.includes('stroke-width="' + bodyStrokePx + '"'), name)
		assert.ok(svg.includes('stroke-width="' + strokePx + '"'), name)
		assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
	}
	assert.equal(symbolDesign("european resistor"), undefined)
})

test("Only the potentiometer has a wiper terminal on new passive symbols", () => {
	const pins = symbolDesign("american resistor")!.pins
	assert.deepEqual(symbolDesign("american potentiometer")!.pins, [...pins, ["wiper", 0, -1]])
	for (const name of ["variable american resistor", "variable american inductor", "variable capacitor"]) {
		assert.equal(symbolDesign(name)!.pins.length, 2)
		assert.equal(symbolDesign(name, false, 2)!.pins.length, 3)
		assert.ok(
			paths(name, 3)
				.slice(-2)
				.flat()
				.every((n) => Math.abs(n) < 1)
		)
	}
})

test("the variable inductor arrow follows the coil and clears the last arch", () => {
	const name = "variable american inductor"
	const [, [x, y, endX, endY], [tipX, tipY, ax, ay, bx, by]] = paths(name)
	assert.ok(tipX > 1 && tipX < 1.25 && x < 0)
	const slope = (tipY - y) / (tipX - x)
	assert.ok(slope < -0.5 && slope > -0.7)
	near(endY - y, slope * (endX - x))
	near((ay + by) / 2 - y, slope * ((ax + bx) / 2 - x))
	assert.ok(Math.max(ay, by) < -0.3)
	assert.deepEqual(paths(name, 3).slice(-2), paths("variable american resistor", 3).slice(-2))
})

test("The US potentiometer has a centered filled wiper clear of the three zigzags", () => {
	const name = "american potentiometer"
	assert.equal(latestDesignVersion(name), 5)
	const rounded = paths(name).map((path) => path.map((n) => +n.toFixed(6)))
	assert.deepEqual(rounded, [
		[-1, 0, -0.9, -0.75, -0.4, -0.45, 0.4, -0.15, -0.4, 0.15, 0.4, 0.45, -0.4, 0.75, 0.4, 0.9, 0, 1],
		[0, -1, -0.6],
		[0, -0.45, -0.2, -0.9, 0.2, -0.9],
	])
	assert.match(symbolDesign(name)!.svg, /<path [^>]+fill="currentColor"/)
	assert.deepEqual(symbolDesign(name, false, 4)!.pins.at(-1), ["wiper", 0, -2])
	near(paths(name, 4)[1][1], -2)
})

test("Version 3 drawings keep the flat potentiometer contact", () => {
	const name = "american potentiometer"
	const [, stem, bar] = paths(name, 3)
	assert.equal(bar.length, 3)
	near(stem[0], 0)
	near(stem[1], -2)
	near(stem[2], -0.5)
	near(bar[1], stem[2])
	assert.ok(bar[0] < -1 / 6 && bar[2] > 0 && bar[2] < 0.5)
	assert.deepEqual(symbolDesign(name, false, 2)!.pins, symbolDesign(name, false, 3)!.pins)
})

test("Tall flip-flops and latches align each pin with its row and retain old geometry on reload", () => {
	for (const name of ["flipflop SR", "flipflop D", "flipflop JK", "latch SR", "latch", "latch JK"]) {
		assert.equal(latestDesignVersion(name), 3)
		const [box] = paths(name)
		assert.ok(box[3] - box[1] > box[2] - box[0])
		const old = symbolDesign(name, false, 2)!.pins
		assert.deepEqual(
			symbolDesign(name)!.pins,
			old.map(([pin, x, y]) => [pin, x, y * 1.5])
		)
		assert.deepEqual(symbolDesign(name, true)!.pins, symbolDesign(name)!.pins)
	}
})
