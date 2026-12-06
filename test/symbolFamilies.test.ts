import assert from "node:assert/strict"
import { test } from "node:test"
import {
	familyChoiceForTikz,
	familyForTikz,
	familyPairParse,
	familyPairTikz,
} from "../src/scripts/utils/symbolFamilies.ts"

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

test("SPST state and arrow map CircuiTikZ aliases without dropping the loaded identity until edited", () => {
	const family = familyForTikz("switch")
	assert.equal(family?.label, "SPST")
	assert.equal(family?.pickerTikz, "normal open switch")
	assert.deepEqual(familyPairParse(family, "normal open switch"), { state: "open", toggle: false })
	assert.deepEqual(familyPairParse(family, "normal closed switch"), { state: "closed", toggle: false })
	assert.deepEqual(familyPairParse(family, "closing switch"), { state: "open", toggle: true })
	assert.deepEqual(familyPairParse(family, "opening switch"), { state: "closed", toggle: true })
	assert.deepEqual(familyPairParse(family, "switch"), { state: "open", toggle: true })
	assert.equal(familyPairTikz(family, "open", false), "normal open switch")
	assert.equal(familyPairTikz(family, "closed", true), "opening switch")
	assert.equal(familyForTikz("cute open switch"), undefined)
	assert.equal(familyForTikz("push button"), undefined)
})

test("SPDT throw and arrow share one picker family", () => {
	const family = familyForTikz("spdt")
	assert.equal(family?.label, "SPDT")
	assert.equal(family?.pickerTikz, "spdt")
	assert.deepEqual(familyPairParse(family, "spdt"), { state: "upper", toggle: false })
	assert.deepEqual(familyPairParse(family, "cute spdt down"), { state: "lower", toggle: false })
	assert.equal(familyPairTikz(family, "upper", true), "cute spdt up arrow")
	assert.equal(familyPairTikz(family, "lower", true), "cute spdt down arrow")
})

test("antenna waves are a property on one picker icon", () => {
	const family = familyForTikz("bareantenna")
	assert.equal(family?.label, "Antenna")
	assert.equal(familyChoiceForTikz(family, "bareantenna")?.name, "None")
	assert.equal(familyChoiceForTikz(family, "bareTXantenna")?.key, "sending")
	assert.equal(familyChoiceForTikz(family, "bareRXantenna")?.tikzName, "bareRXantenna")
})
