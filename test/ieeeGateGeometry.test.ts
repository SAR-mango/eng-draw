import assert from "node:assert/strict"
import { test } from "node:test"
import { gridStep, strokePx } from "../src/scripts/utils/rfGeometry.ts"
import {
	clampIeeeGateInputs,
	ieeeBufferNotLayout,
	ieeeGateBubbleR,
	ieeeGateHalfHeight,
	ieeeGateInputMax,
	ieeeGateInputMin,
	ieeeGateInputYs,
	ieeeGateKind,
	ieeeGateLayout,
	ieeeGatePinX,
	isMultiInputIeeeGate,
} from "../src/scripts/utils/ieeeGateGeometry.ts"

const onGrid = (value: number) => Math.abs(value / gridStep - Math.round(value / gridStep)) < 1e-6
const onHalfGrid = (value: number) => Math.abs(value / (gridStep / 2) - Math.round(value / (gridStep / 2))) < 1e-6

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

test("two-input AND matches CircuiTikZ IEEE size: 1g pin spacing and ±2g leads", () => {
	const layout = ieeeGateLayout("ieeestd and port", 2)
	assert.ok(layout)
	assert.equal(layout.inputs, 2)
	assert.equal(layout.halfHeight, gridStep)
	assert.equal(layout.pins[1].y - layout.pins[0].y, gridStep)
	assert.deepEqual(
		layout.pins.map((pin) => [pin.name, pin.x, pin.y]),
		[
			["in 1", -ieeeGatePinX, -gridStep / 2],
			["in 2", -ieeeGatePinX, gridStep / 2],
			["out", ieeeGatePinX, 0],
		]
	)
	assert.match(layout.svg, /M-11\.8110236220 -9\.4488188976H2\.3622047244A9\.4488188976 9\.4488188976/)
	assert.match(layout.svg, new RegExp(`stroke-width="${strokePx.toFixed(10)}"`))
	assert.ok(!layout.svg.includes("data-schmitt"))
})

test("two-input OR uses the shallower CircuiTikZ IEEE shield, not the ±3g rebuild cubics", () => {
	const orGate = ieeeGateLayout("ieeestd or port", 2)
	const xorGate = ieeeGateLayout("ieeestd xor port", 2)
	assert.ok(orGate && xorGate)
	assert.ok(!orGate.svg.includes("C1.8897637795"))
	assert.ok(!orGate.svg.includes("M-18.8976377953 -18.8976377953"))
	assert.match(orGate.svg, /M-5\.2720629921 -9\.4488188976C1\.6686614173 -6\.8031496063/)
	assert.ok(!orGate.svg.includes("L-13.6255748031"), "no straight top/bottom on the OR shield")
	assert.ok(!orGate.svg.includes("-9.6437480315"), "no CircuiTikZ near-horizontal shelf control")
	assert.match(xorGate.svg, /M-7\.0862362205 9\.4488188976C-4\.3336062992/)
})

test("OR-family left edge stays a curve at every input count", () => {
	for (const n of [2, 5, 8]) {
		const orGate = ieeeGateLayout("ieeestd or port", n)
		assert.ok(orGate)
		assert.ok(!orGate.svg.includes("L-"), `${n}-input OR has a straight L`)
		const left = [...orGate.svg.matchAll(/C(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/g)]
		assert.ok(left.length >= 3, `${n}-input cubics`)
		const close = left[2]
		const join = Number(close[5])
		const control = Number(close[1])
		assert.ok(control > join, `${n}-input indent ${control} vs join ${join}`)
		if (n > 2) {
			const two = ieeeGateLayout("ieeestd or port", 2)
			const twoClose = [
				...(two?.svg ?? "").matchAll(/C(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/g),
			][2]
			assert.ok(control > Number(twoClose[1]), `${n}-input indent should grow`)
		}
	}
})

test("OR-family top and bottom curve off the corners instead of a shelf", () => {
	const cubicPoint = (
		t: number,
		p0x: number,
		p0y: number,
		p1x: number,
		p1y: number,
		p2x: number,
		p2y: number,
		p3x: number,
		p3y: number
	) => {
		const u = 1 - t
		const a = u * u * u
		const b = 3 * u * u * t
		const c = 3 * u * t * t
		const d = t * t * t
		return { x: a * p0x + b * p1x + c * p2x + d * p3x, y: a * p0y + b * p1y + c * p2y + d * p3y }
	}
	for (const n of [2, 8]) {
		const orGate = ieeeGateLayout("ieeestd or port", n)
		assert.ok(orGate)
		const d = orGate.svg.match(/class="fillable"[^>]*d="([^"]+)"/)?.[1]
		assert.ok(d, `${n}-input body`)
		const nums = [...d.matchAll(/-?[\d.]+/g)].map(Number)
		const point = cubicPoint(0.15, nums[0], nums[1], nums[2], nums[3], nums[4], nums[5], nums[6], nums[7])
		const half = ieeeGateHalfHeight(n)
		assert.ok(
			point.y - nums[1] > 0.08 * half,
			`${n}-input still has a top shelf at t=0.15: ${point.y} vs ${nums[1]}`
		)
	}
})

test("NAND inversion bubble stays the CircuiTikZ IEEE radius, not 0.5g", () => {
	const layout = ieeeGateLayout("ieeestd nand port", 5)
	assert.ok(layout)
	assert.match(layout.svg, /<circle class="fillable"/)
	assert.match(layout.svg, new RegExp(`r="${ieeeGateBubbleR.toFixed(10)}"`))
	assert.ok(ieeeGateBubbleR < 0.25 * gridStep)
	assert.equal(layout.pins.at(-1)?.name, "out")
	assert.equal(layout.pins.at(-1)?.x, ieeeGatePinX)
})

test("Digital buffer and NOT stay smaller than the 1 cm analog op amp triangle", () => {
	const buffer = ieeeBufferNotLayout(false)
	const notGate = ieeeBufferNotLayout(true)
	assert.equal(buffer.halfHeight, 1.25 * gridStep)
	assert.ok(buffer.halfHeight < 2 * gridStep)
	assert.match(buffer.svg, /M-10\.3937007874 -11\.8110236220L10\.3937007874 0 -10\.3937007874 11\.8110236220Z/)
	assert.deepEqual(
		buffer.pins.map((pin) => [pin.name, pin.x, pin.y]),
		[
			["in", -ieeeGatePinX, 0],
			["out", ieeeGatePinX, 0],
		]
	)
	assert.match(notGate.svg, /<circle class="fillable"/)
	assert.match(notGate.svg, new RegExp(`r="${ieeeGateBubbleR.toFixed(10)}"`))
	assert.ok(!buffer.svg.includes("<circle"))
})

test("inverted-gate output leads stop at the bubble rims", () => {
	const layouts = [
		ieeeGateLayout("ieeestd nand port", 2),
		ieeeGateLayout("ieeestd nor port", 2),
		ieeeGateLayout("ieeestd xnor port", 8),
		ieeeBufferNotLayout(true),
	]
	for (const layout of layouts) {
		assert.ok(layout)
		const cx = Number(layout.svg.match(/cx="([^"]+)"/)?.[1])
		const radius = Number(layout.svg.match(/\br="([^"]+)"/)?.[1])
		const horiz = [...layout.svg.matchAll(/M(-?[\d.]+) 0H(-?[\d.]+)/g)]
		assert.ok(horiz.length >= 2, layout.kind)
		for (const [, a, b] of horiz) {
			const lo = Math.min(Number(a), Number(b))
			const hi = Math.max(Number(a), Number(b))
			assert.ok(
				hi <= cx - radius + 1e-8 || lo >= cx + radius - 1e-8,
				`${layout.kind} lead ${a}–${b} enters bubble ${cx}±${radius}`
			)
		}
	}
	assert.match(ieeeGateLayout("ieeestd and port", 2)?.svg ?? "", /M11\.8110236220 0H18\.8976377953/)
})

test("input pins follow 1g IEEE spacing from 2 through 8", () => {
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
			assert.equal(layout.halfHeight, ieeeGateHalfHeight(n))
			for (const pin of layout.pins) {
				assert.ok(onGrid(pin.x), `${name} ${n} ${pin.name} x`)
				assert.ok(onHalfGrid(pin.y), `${name} ${n} ${pin.name} y`)
				if (n % 2 === 1) assert.ok(onGrid(pin.y), `${name} ${n} ${pin.name} odd y`)
			}
			if (n === 3) assert.match(layout.svg, /data-schmitt="true"/)
			else assert.ok(!layout.svg.includes("data-schmitt"))
		}
	}
	assert.deepEqual(
		ieeeGateInputYs(2),
		[-0.5, 0.5].map((step) => step * gridStep)
	)
	assert.deepEqual(
		ieeeGateInputYs(8),
		[-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5].map((step) => step * gridStep)
	)
})
