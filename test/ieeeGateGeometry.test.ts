import assert from "node:assert/strict"
import { test } from "node:test"
import { gridStep } from "../src/scripts/utils/rfGeometry.ts"
import {
	clampIeeeGateInputs,
	ieeeGateInputMax,
	ieeeGateInputMin,
	ieeeGateInputYs,
	ieeeGateKind,
	ieeeGateLayout,
	isMultiInputIeeeGate,
} from "../src/scripts/utils/ieeeGateGeometry.ts"

const onGrid = (value: number) => Math.abs(value / gridStep - Math.round(value / gridStep)) < 1e-6

test("only AND/OR/NAND/NOR/XOR/XNOR grow with input count", () => {
	assert.equal(isMultiInputIeeeGate("ieeestd and port"), true)
	assert.equal(isMultiInputIeeeGate("ieeestd buffer port"), false)
	assert.equal(isMultiInputIeeeGate("ieeestd not port"), false)
	assert.equal(ieeeGateKind("ieeestd nand port"), "nand")
	assert.equal(ieeeGateKind("ieeestd xnor port"), "xnor")
	assert.equal(ieeeGateKind("ieeestd buffer port"), null)
})

test("input count defaults to 2 and clamps to 8", () => {
	assert.equal(clampIeeeGateInputs(2), 2)
	assert.equal(clampIeeeGateInputs(8), 8)
	assert.equal(clampIeeeGateInputs(1), ieeeGateInputMin)
	assert.equal(clampIeeeGateInputs(99), ieeeGateInputMax)
	assert.equal(clampIeeeGateInputs(Number.NaN), 2)
})

test("two-input AND matches the authored IEEE body, pins and viewBox", () => {
	const layout = ieeeGateLayout("ieeestd and port", 2)
	assert.ok(layout)
	assert.equal(layout.inputs, 2)
	assert.equal(layout.halfHeight, 2 * gridStep)
	assert.match(
		layout.svg,
		new RegExp(
			`M-18\\.8976377953 -18\\.8976377953H0A18\\.8976377953 18\\.8976377953 0 0 1 0 18\\.8976377953H-18\\.8976377953Z`
		)
	)
	assert.deepEqual(
		layout.pins.map((pin) => [pin.name, pin.x, pin.y]),
		[
			["in 1", -3 * gridStep, -gridStep],
			["in 2", -3 * gridStep, gridStep],
			["out", 3 * gridStep, 0],
		]
	)
	assert.ok(Math.abs(layout.viewBox.x - (-3 * gridStep - 0.3)) < 1e-9)
	assert.ok(Math.abs(layout.viewBox.y - (-2 * gridStep - 0.3)) < 1e-9)
	assert.ok(!layout.svg.includes("data-schmitt"))
})

test("two-input OR and XOR input leads meet the authored curves", () => {
	const orGate = ieeeGateLayout("ieeestd or port", 2)
	const xorGate = ieeeGateLayout("ieeestd xor port", 2)
	assert.ok(orGate && xorGate)
	assert.match(orGate.svg, /H-11\.8209666121/)
	assert.match(xorGate.svg, /H-16\.5453760609/)
})

test("NAND keeps a 0.5g inversion bubble at the output pin", () => {
	const layout = ieeeGateLayout("ieeestd nand port", 5)
	assert.ok(layout)
	assert.match(layout.svg, /<circle class="fillable"/)
	assert.match(layout.svg, new RegExp(`cx="23\\.6220472441"`))
	assert.match(layout.svg, new RegExp(`r="4\\.7244094488"`))
	assert.equal(layout.pins.at(-1)?.name, "out")
	assert.equal(layout.pins.at(-1)?.x, 3 * gridStep)
})

test("input pins stay on the quarter-centimeter grid from 2 through 8", () => {
	for (const name of [
		"ieeestd and port",
		"ieeestd or port",
		"ieeestd nand port",
		"ieeestd nor port",
		"ieeestd xor port",
		"ieeestd xnor port",
	]) {
		for (let n = 2; n <= 8; n++) {
			const layout = ieeeGateLayout(name, n, n === 3)
			assert.ok(layout, name)
			assert.equal(layout.pins.length, n + 1, `${name} ${n}`)
			assert.deepEqual(
				layout.pins.slice(0, n).map((pin) => pin.y),
				ieeeGateInputYs(n)
			)
			assert.equal(layout.halfHeight, n * gridStep)
			for (const pin of layout.pins) {
				assert.ok(onGrid(pin.x) && onGrid(pin.y), `${name} ${n} ${pin.name}`)
			}
			if (n === 3) assert.match(layout.svg, /data-schmitt="true"/)
			else assert.ok(!layout.svg.includes("data-schmitt"))
		}
	}
	assert.deepEqual(
		ieeeGateInputYs(8),
		[-7, -5, -3, -1, 1, 3, 5, 7].map((step) => step * gridStep)
	)
})
