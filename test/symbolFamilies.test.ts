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

test("SPST states map CircuiTikZ aliases without dropping the loaded identity until edited", () => {
	const family = familyForTikz("switch")
	assert.equal(family?.label, "SPST")
	assert.equal(family?.pickerTikz, "normal open switch")
	assert.equal(familyChoiceForTikz(family, "normal open switch")?.key, "open")
	assert.equal(familyChoiceForTikz(family, "normal closed switch")?.key, "closed")
	assert.equal(familyChoiceForTikz(family, "switch")?.key, "closing")
	assert.equal(familyChoiceForTikz(family, "closing switch")?.tikzName, "closing switch")
	assert.equal(familyChoiceForTikz(family, "opening normal closed switch")?.key, "opening")
	assert.equal(familyForTikz("spdt"), undefined)
	assert.equal(familyForTikz("cute open switch"), undefined)
	assert.equal(familyForTikz("push button"), undefined)
})
