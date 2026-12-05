import assert from "node:assert/strict"
import { test } from "node:test"
import { pickerGroupName, symbolInPicker } from "../src/scripts/utils/symbolCatalog.ts"

const entry = (tikzName: string, groupName: string, componentClass = "", displayName = tikzName) => ({
	tikzName,
	groupName,
	componentClass,
	displayName,
})

test("the picker offers four transistors and only fixed/variable basic passives", () => {
	for (const name of ["npn", "pnp", "nmos", "pmos"]) assert.ok(symbolInPicker(entry(name, "Transistors")))
	for (const name of ["nmosd", "pfet", "npn bodydiode", "hemt", "nigbt"])
		assert.equal(symbolInPicker(entry(name, "Transistors")), false)
	for (const [kind, names] of [
		["resistors", ["american resistor", "variable american resistor"]],
		["inductors", ["american inductor", "variable american inductor"]],
		["capacitors", ["capacitor", "variable capacitor"]],
	] as const)
		for (const name of names) assert.ok(symbolInPicker(entry(name, "", kind)))
	for (const [name, kind] of [
		["cute inductor", "inductors"],
		["transformer", "inductors"],
		["curved capacitor", "capacitors"],
		["thermistor", "resistors"],
	])
		assert.equal(symbolInPicker(entry(name, "", kind)), false)
})

test("only the requested sources remain in the picker", () => {
	for (const name of [
		"american voltage source",
		"american current source",
		"american controlled voltage source",
		"american controlled current source",
		"sinusoidal voltage source",
		"battery",
	])
		assert.ok(symbolInPicker(entry(name, "Sources and generators")))
	for (const name of [
		"sinusoidal current source",
		"dcvsource",
		"dcisource",
		"battery1",
		"square voltage source",
		"noise current source",
		"nullator",
	])
		assert.equal(symbolInPicker(entry(name, "Sources and generators")), false)
})

test("European and miscellaneous choices are removed without hiding unrelated symbols", () => {
	assert.equal(symbolInPicker(entry("european and port", "Logic gates")), false)
	assert.equal(symbolInPicker(entry("eground", "Grounds and supply voltages", "", "European style ground")), false)
	assert.equal(symbolInPicker(entry("fuse", "Miscellaneous", "misc")), false)
	assert.ok(symbolInPicker(entry("empty diode", "Diodes", "diodes")))
	assert.ok(symbolInPicker(entry("american and port", "Logic gates")))
})

test("the picker keeps exactly the three standard diode families and excludes mechanical and toolbar duplicates", () => {
	for (const name of ["empty diode", "empty Schottky diode", "empty Zener diode"])
		assert.ok(symbolInPicker(entry(name, "Diodes", "diodes")))
	for (const name of ["full diode", "empty ZZener diode", "empty tunnel diode", "led", "photodiode"])
		assert.equal(symbolInPicker(entry(name, "Diodes", "diodes")), false)
	assert.equal(symbolInPicker(entry("spring", "Mechanical", "mechanicals")), false)
	assert.equal(symbolInPicker(entry("circ", "Connections")), false)
	assert.ok(symbolInPicker(entry("ocirc", "Connections")))
})

test("standard electronics share the Components section and obsolete sections are excluded", () => {
	for (const group of ["Transistors", "Diodes", "Sources and generators"])
		assert.equal(pickerGroupName(entry("symbol", group)), "Components")
	for (const kind of ["resistors", "capacitors", "inductors"])
		assert.equal(pickerGroupName(entry("symbol", "old bipoles", kind)), "Components")
	for (const group of ["Block diagram", "Tubes"]) assert.equal(symbolInPicker(entry("symbol", group)), false)
	assert.equal(pickerGroupName(entry("symbol", "RF components")), "RF components")
	assert.equal(pickerGroupName(entry("gate", "Logic gates")), "Digital")
	assert.equal(pickerGroupName(entry("flipflop", "Flipflops")), "Digital")
})

test("grounds and supplies are limited to three tailless grounds and three supply markers", () => {
	for (const name of ["sground", "tlground", "cground", "vcc", "vee", "supply-up-flat"])
		assert.ok(symbolInPicker(entry(name, "Grounds and supply voltages")))
	for (const name of ["ground", "rground", "nground", "pground", "tground", "supply-down-flat"])
		assert.equal(symbolInPicker(entry(name, "Grounds and supply voltages")), false)
})

test("meter and wiring choices merge into Components", () => {
	for (const [group, names] of [
		["Instruments", ["ammeter", "voltmeter"]],
		["Wiring", ["ocirc", "jump crossing"]],
	] as const)
		for (const name of names) {
			assert.ok(symbolInPicker(entry(name, group)))
			assert.equal(pickerGroupName(entry(name, group)), "Components")
		}
	for (const name of ["ohmmeter", "oscope", "rmeter"]) assert.equal(symbolInPicker(entry(name, "Instruments")), false)
	for (const name of ["plain crossing", "circ", "currarrow", "multiwire", "bnc"])
		assert.equal(symbolInPicker(entry(name, "Wiring")), false)
})

test("only buffer and standard op amp appear in Components", () => {
	for (const name of ["buffer", "op amp"]) {
		assert.ok(symbolInPicker(entry(name, "Amplifiers")))
		assert.equal(pickerGroupName(entry(name, "Amplifiers")), "Components")
	}
	for (const name of ["en amp", "fd op amp", "gm amp", "inst amp", "plain amp"])
		assert.equal(symbolInPicker(entry(name, "Amplifiers")), false)
})
