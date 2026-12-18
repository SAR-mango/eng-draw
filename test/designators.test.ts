import assert from "node:assert/strict"
import { test } from "node:test"
import {
	symbolTextMode,
	annotationPrefix,
	referenceNumber,
	referenceText,
	formatSiunitx,
	readingOrder,
} from "../src/scripts/utils/designators.ts"

test("only a matching part prefix and numeric suffix count as a reference", () => {
	for (const text of ["R12", "$R_{12}$", "R_12", "$R12$"]) assert.equal(referenceNumber("R", text), 12)
	assert.equal(referenceNumber("TL", "TL03"), 3)
	assert.equal(referenceNumber("Q", "Q1"), 1)
	for (const text of ["RL", "C1", "$R_{L}$", "R1a", "R", "R1 + R2", ""])
		assert.equal(referenceNumber("R", text), undefined)
})

test("annotation letters cover passives, transistors, impedance, analog amplifiers, and sources", () => {
	assert.equal(annotationPrefix("american resistor"), "R")
	assert.equal(annotationPrefix("american inductor"), "L")
	assert.equal(annotationPrefix("capacitor"), "C")
	assert.equal(annotationPrefix("empty diode"), "D")
	assert.equal(annotationPrefix("zener diode"), "D")
	assert.equal(annotationPrefix("schottky diode"), "D")
	assert.equal(annotationPrefix("npn"), "Q")
	assert.equal(annotationPrefix("nmos"), "Q")
	assert.equal(annotationPrefix("generic"), "Z")
	assert.equal(annotationPrefix("op amp"), "U")
	assert.equal(annotationPrefix("buffer"), "U")
	assert.equal(annotationPrefix("american voltage source"), "V")
	assert.equal(annotationPrefix("american current source"), "I")
	assert.equal(annotationPrefix("ieeestd buffer port"), "U")
	assert.equal(annotationPrefix("ieeestd and port"), "U")
	assert.equal(annotationPrefix("flipflop SR"), "U")
	assert.equal(annotationPrefix("current arrow"), null)
})

test("RF symbols use upright references, while markers and instruments have dedicated manual fields", () => {
	for (const [name, prefix] of [
		["bareantenna", "A"],
		["bareTXantenna", "A"],
		["bareRXantenna", "A"],
		["tline", "TL"],
		["tlinestub", "ST"],
	]) {
		assert.equal(annotationPrefix(name), prefix)
		assert.equal(referenceText(prefix, 1), prefix + "1")
		assert.equal(symbolTextMode(name), "numbered")
	}
	for (const name of ["ammeter", "voltmeter", "current arrow"]) assert.equal(symbolTextMode(name), "pair")
	for (const name of ["circ", "ocirc", "inversion bubble", "jump crossing"])
		assert.equal(symbolTextMode(name), "none")
	for (const name of ["sground", "tlground", "vcc", "supply-up-flat"]) assert.equal(symbolTextMode(name), "label")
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
	assert.equal(formatSiunitx("10k"), "$10\\mathrm{k}$")
	assert.equal(formatSiunitx("4.7uF"), "$4.7\\mathrm{\\mu{}F}$")
	assert.equal(formatSiunitx("2.2MOhm"), "$2.2\\mathrm{M\\Omega}$")
	assert.equal(formatSiunitx("100n"), "$100\\mathrm{n}$")
	assert.equal(formatSiunitx("$R_1$"), null)
	assert.equal(formatSiunitx("hello"), null)
})

test("part numbers stay upright and quantities use math subscripts", () => {
	for (const name of ["normal open switch", "normal closed switch", "spdt"]) assert.equal(annotationPrefix(name), "S")
	assert.equal(annotationPrefix("battery"), "B")
	assert.equal(annotationPrefix("latch JK"), "U")
	for (const prefix of "USBQD") assert.equal(referenceText(prefix, 12), prefix + "12")
	for (const prefix of "RLCZVI") assert.equal(referenceText(prefix, 12), "$" + prefix + "_{12}$")
})
