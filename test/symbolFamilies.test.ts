import assert from "node:assert/strict"
import { test } from "node:test"
import { familyChoiceForTikz, familyForTikz } from "../src/scripts/utils/symbolFamilies.ts"

test("variable passives share one picker family", () => {
	for (const [fixed, variable] of [
		["american resistor", "variable american resistor"],
		["american inductor", "variable american inductor"],
		["capacitor", "variable capacitor"],
	] as const) {
		const family = familyForTikz(fixed)
		assert.equal(family, familyForTikz(variable))
		assert.equal(family?.pickerTikz, fixed)
		assert.equal(family?.variable?.off, fixed)
		assert.equal(family?.variable?.on, variable)
	}
})

test("diode type choices cover silicon, zener and schottky", () => {
	const family = familyForTikz("empty diode")
	assert.equal(family?.label, "Diode")
	assert.equal(familyChoiceForTikz(family, "empty diode")?.name, "Silicon")
	assert.equal(familyChoiceForTikz(family, "empty Zener diode")?.key, "zener")
	assert.equal(familyChoiceForTikz(family, "empty Schottky diode")?.tikzName, "empty Schottky diode")
})

test("SPST state maps CircuiTikZ aliases without an Arrow property", () => {
	const family = familyForTikz("switch")
	assert.equal(family?.label, "SPST")
	assert.equal(family?.pickerTikz, "normal open switch")
	assert.equal(familyChoiceForTikz(family, "normal open switch")?.key, "open")
	assert.equal(familyChoiceForTikz(family, "normal closed switch")?.key, "closed")
	assert.equal(familyChoiceForTikz(family, "closing switch")?.key, "open")
	assert.equal(familyChoiceForTikz(family, "opening switch")?.key, "closed")
	assert.equal(familyChoiceForTikz(family, "switch")?.key, "open")
	assert.equal(familyChoiceForTikz(family, "normal open switch")?.tikzName, "normal open switch")
	assert.equal(familyChoiceForTikz(family, "normal closed switch")?.tikzName, "normal closed switch")
	assert.equal(familyForTikz("cute open switch"), undefined)
	assert.equal(familyForTikz("push button"), undefined)
})

test("SPDT throw is a State choice without an Arrow property", () => {
	const family = familyForTikz("spdt")
	assert.equal(family?.label, "SPDT")
	assert.equal(family?.pickerTikz, "spdt")
	assert.equal(familyChoiceForTikz(family, "spdt")?.key, "upper")
	assert.equal(familyChoiceForTikz(family, "cute spdt down")?.key, "lower")
	assert.equal(familyChoiceForTikz(family, "cute spdt up arrow")?.key, "upper")
	assert.equal(familyChoiceForTikz(family, "cute spdt down arrow")?.key, "lower")
	assert.equal(familyChoiceForTikz(family, "spdt")?.tikzName, "spdt")
	assert.equal(familyChoiceForTikz(family, "cute spdt down")?.tikzName, "cute spdt down")
})

test("antenna waves are a property on one picker icon", () => {
	const family = familyForTikz("bareantenna")
	assert.equal(family?.label, "Antenna")
	assert.equal(familyChoiceForTikz(family, "bareantenna")?.name, "None")
	assert.equal(familyChoiceForTikz(family, "bareTXantenna")?.key, "sending")
	assert.equal(familyChoiceForTikz(family, "bareRXantenna")?.tikzName, "bareRXantenna")
})

test("one flip-flop and one latch expose SR, JK and D types", () => {
	const flipflop = familyForTikz("flipflop SR")
	assert.equal(flipflop?.label, "Flip-flop")
	assert.equal(flipflop?.pickerTikz, "flipflop SR")
	assert.equal(familyChoiceForTikz(flipflop, "flipflop SR")?.key, "sr")
	assert.equal(familyChoiceForTikz(flipflop, "flipflop JK")?.name, "JK")
	assert.equal(familyChoiceForTikz(flipflop, "flipflop D")?.tikzName, "flipflop D")
	assert.equal(familyForTikz("flipflop T"), undefined)
	const latch = familyForTikz("latch SR")
	assert.equal(latch?.label, "Latch")
	assert.equal(latch?.pickerTikz, "latch SR")
	assert.equal(familyChoiceForTikz(latch, "latch SR")?.key, "sr")
	assert.equal(familyChoiceForTikz(latch, "latch JK")?.key, "jk")
	assert.equal(familyChoiceForTikz(latch, "latch")?.name, "D")
})

test("one junction icon selects sum or multiplication", () => {
	const family = familyForTikz("summing junction")
	assert.equal(family, familyForTikz("multiplying junction"))
	assert.equal(family?.label, "Junction")
	assert.equal(family?.pickerTikz, "summing junction")
	assert.equal(familyChoiceForTikz(family, "summing junction")?.name, "Sum")
	assert.equal(familyChoiceForTikz(family, "multiplying junction")?.key, "multiplication")
	assert.equal(familyChoiceForTikz(family, "multiplying junction")?.tikzName, "multiplying junction")
})
