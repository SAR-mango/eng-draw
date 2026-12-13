import assert from "node:assert/strict"
import { test } from "node:test"
import {
	pickerDisplayName,
	pickerGroupId,
	pickerGroupName,
	pickerGroupOrder,
	symbolInPicker,
} from "../src/scripts/utils/symbolCatalog.ts"

const entry = (tikzName: string, groupName: string, componentClass = "", displayName = tikzName) => ({
	tikzName,
	groupName,
	componentClass,
	displayName,
})

test("the picker offers four transistors and only the non-variable basic passives", () => {
	for (const name of ["npn", "pnp", "nmos", "pmos"]) assert.ok(symbolInPicker(entry(name, "Transistors")))
	for (const name of ["nmosd", "pfet", "npn bodydiode", "hemt", "nigbt"])
		assert.equal(symbolInPicker(entry(name, "Transistors")), false)
	for (const [kind, name] of [
		["resistors", "american resistor"],
		["resistors", "american potentiometer"],
		["inductors", "american inductor"],
		["capacitors", "capacitor"],
	] as const)
		assert.ok(symbolInPicker(entry(name, "", kind)))
	for (const [kind, name] of [
		["resistors", "variable american resistor"],
		["inductors", "variable american inductor"],
		["capacitors", "variable capacitor"],
	] as const)
		assert.equal(symbolInPicker(entry(name, "", kind)), false)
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
	assert.equal(symbolInPicker(entry("empty Schottky diode", "Diodes", "diodes")), false)
	assert.equal(symbolInPicker(entry("american and port", "Logic gates")), false)
})

test("the picker keeps one diode icon and excludes mechanical and toolbar duplicates", () => {
	assert.ok(symbolInPicker(entry("empty diode", "Diodes", "diodes")))
	assert.equal(pickerDisplayName(entry("empty diode", "Diodes", "diodes", "Silicon diode")), "Diode")
	for (const name of [
		"empty Schottky diode",
		"empty Zener diode",
		"full diode",
		"empty ZZener diode",
		"empty tunnel diode",
		"led",
		"photodiode",
	])
		assert.equal(symbolInPicker(entry(name, "Diodes", "diodes")), false)
	assert.equal(symbolInPicker(entry("spring", "Mechanical", "mechanicals")), false)
	assert.equal(symbolInPicker(entry("circ", "Connections")), false)
	assert.ok(symbolInPicker(entry("ocirc", "Connections")))
	assert.equal(symbolInPicker(entry("summing junction", "Wiring")), false)
	assert.equal(symbolInPicker(entry("multiplying junction", "Wiring")), false)
})

test("only SPST and SPDT remain from the switches section", () => {
	const group = "Switches, buttons and jumpers"
	assert.ok(symbolInPicker(entry("normal open switch", group, "switches")))
	assert.ok(symbolInPicker(entry("spdt", group, "switches")))
	assert.equal(pickerDisplayName(entry("normal open switch", group, "switches", "Normally open switch")), "SPST")
	assert.equal(pickerGroupName(entry("normal open switch", group, "switches")), "Sources, wiring, and switches")
	assert.equal(pickerGroupName(entry("spdt", group, "switches")), "Sources, wiring, and switches")
	for (const name of [
		"switch",
		"closing switch",
		"opening switch",
		"normal closed switch",
		"push button",
		"cute open switch",
		"cute spdt up",
		"reed",
		"open jumper",
	])
		assert.equal(symbolInPicker(entry(name, group, "switches")), false)
})

test("the toolbar menu splits Passive, Active, Digital, Sources, wiring, and switches, and RF", () => {
	assert.deepEqual([...pickerGroupOrder], ["Passive", "Active", "Sources, wiring, and switches", "Digital", "RF"])
	assert.equal(pickerGroupId("Sources, wiring, and switches"), "Sources-wiring-and-switches")
	assert.equal(pickerGroupName(entry("american resistor", "", "resistors")), "Passive")
	assert.equal(pickerGroupName(entry("american potentiometer", "", "resistors")), "Passive")
	assert.equal(pickerDisplayName(entry("american potentiometer", "", "resistors")), "Potentiometer")
	assert.equal(pickerGroupName(entry("npn", "Transistors")), "Active")
	assert.equal(pickerGroupName(entry("empty diode", "Diodes", "diodes")), "Active")
	assert.equal(pickerGroupName(entry("op amp", "Amplifiers")), "Active")
	assert.equal(pickerGroupName(entry("buffer", "Amplifiers")), "Active")
	assert.equal(
		pickerGroupName(entry("american voltage source", "Sources and generators")),
		"Sources, wiring, and switches"
	)
	assert.equal(pickerGroupName(entry("sground", "Grounds and supply voltages")), "Sources, wiring, and switches")
	assert.equal(pickerGroupName(entry("ocirc", "Wiring")), "Sources, wiring, and switches")
	assert.equal(
		pickerGroupName(entry("normal open switch", "Switches, buttons and jumpers", "switches")),
		"Sources, wiring, and switches"
	)
	for (const group of ["Block diagram", "Tubes"]) assert.equal(symbolInPicker(entry("symbol", group)), false)
	assert.equal(pickerGroupName(entry("generic", "RF components")), "RF")
	assert.equal(pickerGroupName(entry("gate", "Logic gates")), "Digital")
	assert.equal(pickerGroupName(entry("flipflop", "Flipflops")), "Digital")
})

test("Digital keeps IEEE gates plus one flip-flop and one latch", () => {
	for (const name of [
		"ieeestd and port",
		"ieeestd or port",
		"ieeestd nand port",
		"ieeestd nor port",
		"ieeestd xor port",
		"ieeestd xnor port",
		"ieeestd buffer port",
		"ieeestd not port",
		"flipflop SR",
		"latch SR",
	])
		assert.ok(
			symbolInPicker(
				entry(name, name.startsWith("flip") || name.startsWith("latch") ? "Flipflops" : "Logic gates")
			)
		)
	assert.equal(pickerDisplayName(entry("ieeestd and port", "Logic gates", "", "AND gate (IEEE)")), "AND")
	assert.equal(pickerDisplayName(entry("ieeestd buffer port", "Logic gates", "", "Buffer port (IEEE)")), "Buffer")
	assert.equal(pickerDisplayName(entry("ieeestd not port", "Logic gates", "", "NOT gate (IEEE)")), "NOT")
	assert.equal(pickerDisplayName(entry("flipflop SR", "Flipflops", "", "Flip-flop SR")), "Flip-flop")
	assert.equal(pickerDisplayName(entry("latch SR", "Flipflops", "", "Latch SR")), "Latch")
	for (const [group, name] of [
		["Logic gates", "american and port"],
		["Logic gates", "american nand port"],
		["Logic gates", "ieee tgate"],
		["Logic gates", "ieee double tgate"],
		["Logic gates", "notcirc"],
		["Logic gates", "schmitt symbol"],
		["Logic gates", "schmitt"],
		["Logic gates", "invschmitt"],
		["Logic gates", "ieeestd schmitt port"],
		["Logic gates", "ieeestd invschmitt port"],
		["Flipflops", "flipflop T"],
		["Flipflops", "flipflop D"],
		["Flipflops", "flipflop JK"],
		["Flipflops", "latch"],
		["Flipflops", "latch JK"],
	] as const)
		assert.equal(symbolInPicker(entry(name, group)), false)
})

test("grounds and supplies are signal, earth, and two supply markers", () => {
	for (const name of ["sground", "tlground", "vcc", "supply-up-flat"])
		assert.ok(symbolInPicker(entry(name, "Grounds and supply voltages")))
	for (const name of ["vee", "cground", "ground", "rground", "nground", "pground", "tground", "supply-down-flat"])
		assert.equal(symbolInPicker(entry(name, "Grounds and supply voltages")), false)
})

test("meter, wiring and switch choices merge into Sources, wiring, and switches", () => {
	for (const [group, names] of [
		["Instruments", ["ammeter", "voltmeter"]],
		["Wiring", ["ocirc", "current arrow", "jump crossing"]],
		["Switches, buttons and jumpers", ["normal open switch", "spdt"]],
	] as const)
		for (const name of names) {
			assert.ok(symbolInPicker(entry(name, group)))
			assert.equal(pickerGroupName(entry(name, group)), "Sources, wiring, and switches")
		}
	assert.equal(pickerDisplayName(entry("summing junction", "Wiring", "", "Summing junction")), "Junction")
	assert.equal(symbolInPicker(entry("summing junction", "Wiring")), false)
	for (const name of ["ohmmeter", "oscope", "rmeter"]) assert.equal(symbolInPicker(entry(name, "Instruments")), false)
	for (const name of ["plain crossing", "circ", "currarrow", "multiwire", "bnc", "multiplying junction"])
		assert.equal(symbolInPicker(entry(name, "Wiring")), false)
})

test("RF keeps antenna, impedance, t-line and stub", () => {
	assert.ok(symbolInPicker(entry("bareantenna", "RF components", "RF")))
	assert.equal(pickerDisplayName(entry("bareantenna", "RF components", "RF", "Bare Antenna")), "Antenna")
	assert.ok(symbolInPicker(entry("tline", "RF components", "RF")))
	assert.equal(pickerDisplayName(entry("tline", "RF components", "RF", "Transmission line")), "Transmission Line")
	assert.ok(symbolInPicker(entry("tlinestub", "RF components", "RF")))
	assert.equal(pickerDisplayName(entry("tlinestub", "RF components", "RF", "Transmission line stub")), "Stub")
	assert.ok(symbolInPicker(entry("generic", "Resistive bipoles", "resistors")))
	assert.equal(
		pickerDisplayName(entry("generic", "Resistive bipoles", "resistors", "Generic (symmetric) bipole")),
		"Impedance"
	)
	assert.equal(pickerGroupName(entry("generic", "Resistive bipoles", "resistors")), "RF")
	for (const name of ["match", "dinantenna", "mslstub", "mstline", "waves", "antenna"])
		assert.equal(symbolInPicker(entry(name, "RF components", "RF")), false)
})

test("only buffer and standard op amp appear in Active", () => {
	for (const name of ["buffer", "op amp"]) {
		assert.ok(symbolInPicker(entry(name, "Amplifiers")))
		assert.equal(pickerGroupName(entry(name, "Amplifiers")), "Active")
	}
	for (const name of ["en amp", "fd op amp", "gm amp", "inst amp", "plain amp"])
		assert.equal(symbolInPicker(entry(name, "Amplifiers")), false)
})
