import assert from "node:assert/strict"
import { test } from "node:test"
import { designatorPrefix, formatSiunitx, readingOrder } from "../src/scripts/utils/designators.ts"

test("designator prefixes follow the usual schematic letters", () => {
	assert.equal(designatorPrefix("american resistor", "Resistor"), "R")
	assert.equal(designatorPrefix("capacitor", "Capacitor"), "C")
	assert.equal(designatorPrefix("npn", "NPN"), "Q")
	assert.equal(designatorPrefix("nmos", "NMOS"), "M")
	assert.equal(designatorPrefix("ieeestd and port", "AND"), "U")
	assert.equal(designatorPrefix("op amp", "Operational amplifier"), "U")
})

test("reading order is rows across, then columns down", () => {
	const items = [
		{ id: "br", x: 2, y: 2 },
		{ id: "tl", x: 0, y: 0 },
		{ id: "tr", x: 2, y: 0 },
		{ id: "bl", x: 0, y: 2 },
	]
	assert.deepEqual(
		readingOrder(items, "rows", 0.5).map((item) => item.id),
		["tl", "tr", "bl", "br"]
	)
	assert.deepEqual(
		readingOrder(items, "columns", 0.5).map((item) => item.id),
		["tl", "bl", "tr", "br"]
	)
})

test("metric values format like siunitx", () => {
	assert.equal(formatSiunitx("10k"), "$10\\,\\mathrm{k}$")
	assert.equal(formatSiunitx("4.7uF"), "$4.7\\,\\mathrm{\\muF}$")
	assert.equal(formatSiunitx("2.2MOhm"), "$2.2\\,\\mathrm{M\\Omega}$")
	assert.equal(formatSiunitx("100n"), "$100\\,\\mathrm{n}$")
	assert.equal(formatSiunitx("$R_1$"), null)
	assert.equal(formatSiunitx("hello"), null)
})
