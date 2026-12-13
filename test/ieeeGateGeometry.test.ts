import assert from "node:assert/strict"
import { test } from "node:test"
import { libraryGlyphPt, libraryStrokePx, librarySymbolScale } from "../src/scripts/utils/libraryScale.ts"
import { bodyStrokePx, gridStep, strokePx } from "../src/scripts/utils/rfGeometry.ts"
import {
	clampIeeeGateInputs,
	ieeeBufferNotLayout,
	ieeeGateBubbleR,
	ieeeGateHalfHeight,
	ieeeGateInputMax,
	ieeeGateInputMin,
	ieeeGateInputPitch,
	ieeeGateInputYs,
	ieeeGateKind,
	ieeeGateLayout,
	ieeeGatePinX,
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

test("two-input AND has symmetric grid-aligned pins and ±2g leads", () => {
	const layout = ieeeGateLayout("ieeestd and port", 2)
	assert.ok(layout)
	assert.equal(layout.inputs, 2)
	assert.equal(layout.halfHeight, 1.5 * gridStep)
	assert.equal(layout.pins[1].y - layout.pins[0].y, 2 * gridStep)
	assert.deepEqual(
		layout.pins.map((pin) => [pin.name, pin.x, pin.y]),
		[
			["in 1", -ieeeGatePinX, -gridStep],
			["in 2", -ieeeGatePinX, gridStep],
			["out", ieeeGatePinX, 0],
		]
	)
	assert.match(layout.svg, /M-11\.8110236220 -14\.1732283465H-2\.3622047244A14\.1732283465 14\.1732283465/)
	assert.doesNotMatch(layout.svg, /stroke-width=/, "Gate artwork inherits the placement stroke")
	assert.ok(!layout.svg.includes("data-schmitt"))
})

test("OR-family shields remain curved and inputs reach the outer edge", () => {
	for (const name of ["or", "nor", "xor", "xnor"]) {
		for (let n = 2; n <= 8; n++) {
			const gate = ieeeGateLayout(`ieeestd ${name} port`, n)
			assert.ok(gate)
			const d = gate.svg.match(/class="fillable"[^>]*d="([^"]+)"/)?.[1]
			assert.ok(d)
			const values = [...d.matchAll(/-?[\d.]+/g)].map(Number)
			const [x0, y0, x1, y1, x2, y2, x3, y3] = values
			// The upper edge has nonzero curvature throughout, even for tall gates.
			for (const t of [0, 0.25, 0.5, 0.75, 1]) {
				const dx = 3 * ((1 - t) ** 2 * (x1 - x0) + 2 * (1 - t) * t * (x2 - x1) + t * t * (x3 - x2))
				const dy = 3 * ((1 - t) ** 2 * (y1 - y0) + 2 * (1 - t) * t * (y2 - y1) + t * t * (y3 - y2))
				const ddx = 6 * ((1 - t) * (x2 - 2 * x1 + x0) + t * (x3 - 2 * x2 + x1))
				const ddy = 6 * ((1 - t) * (y2 - 2 * y1 + y0) + t * (y3 - 2 * y2 + y1))
				assert.ok(Math.abs(dx * ddy - dy * ddx) > 1, `${name} ${n} at ${t}`)
			}
			const inputPath = [...gate.svg.matchAll(/M(-?[\d.]+) (-?[\d.]+)H(-?[\d.]+)/g)].filter(
				(match) => Math.abs(Number(match[1]) + gate.pins.at(-1)!.x) < 1e-6
			)
			assert.equal(inputPath.length, n)
			for (const match of inputPath) assert.ok(Number(match[3]) > -gate.pins.at(-1)!.x, `${name} ${n} lead`)
		}
	}
})

test("NAND inversion bubble stays the CircuiTikZ IEEE radius, not 0.5g", () => {
	const layout = ieeeGateLayout("ieeestd nand port", 5)
	assert.ok(layout)
	assert.match(layout.svg, /<circle class="fillable" fill="none"/)
	assert.equal(layout.svg.includes('fill="white"'), false)
	assert.match(layout.svg, new RegExp(`r="${ieeeGateBubbleR.toFixed(10)}"`))
	assert.ok(ieeeGateBubbleR < 0.25 * gridStep)
	assert.equal(layout.pins.at(-1)?.name, "out")
	assert.ok(onGrid(layout.pins.at(-1)!.x))
})

test("Digital buffer and NOT stay smaller than the 1 cm analog op amp triangle", () => {
	const buffer = ieeeBufferNotLayout(false)
	const notGate = ieeeBufferNotLayout(true)
	assert.equal(buffer.halfHeight, 1.25 * gridStep)
	assert.ok(buffer.halfHeight < 2 * gridStep)
	const bufferTip = (-1.1 * gridStep + 4 * gridStep).toFixed(10)
	assert.match(buffer.svg, new RegExp(`L${bufferTip.replace(".", "\\.")} 0`))
	assert.ok(!/H-?[\d.]+/.test(buffer.svg), "buffer has no output lead")
	assert.deepEqual(
		buffer.pins.map((pin) => [pin.name, pin.x, pin.y]),
		[
			["in", -1.1 * gridStep, 0],
			["out", -1.1 * gridStep + 4 * gridStep, 0],
		]
	)
	assert.match(notGate.svg, /<circle class="fillable"/)
	assert.match(notGate.svg, new RegExp(`r="${ieeeGateBubbleR.toFixed(10)}"`))
	assert.equal(notGate.pins[0].x, -1.1 * gridStep)
	assert.ok(Math.abs(notGate.pins[1].x - (-1.1 * gridStep + 4 * gridStep)) < 1e-8)
	assert.ok(!buffer.svg.includes("<circle"))
	assert.ok(Math.abs(buffer.viewBox.w - notGate.viewBox.w) < 1e-6, "buffer and NOT share a width")
	assert.ok(Math.abs(buffer.viewBox.x - -1.1 * gridStep) < 0.5, "buffer box starts at the input")
	assert.ok(Math.abs(notGate.viewBox.x - -1.1 * gridStep) < 0.5, "NOT box starts at the input")
	assert.ok(Math.abs(buffer.viewBox.x + buffer.viewBox.w - buffer.pins[1].x) < 0.5, "buffer box ends at the tip")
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
		const pinX = layout.pins.at(-1)!.x
		if (layout.kind === "not") {
			const apex = Number(layout.svg.match(/L(-?[\d.]+) 0/)?.[1])
			assert.ok(Math.abs(cx + radius - pinX) < 1e-6, "NOT pin is the bubble rim")
			assert.ok(Math.abs(cx - radius - apex) < 1e-6, "NOT bubble touches the tip")
		} else {
			assert.ok(horiz.length >= 1, layout.kind)
			assert.ok(Math.abs(cx + radius - pinX) > 0.2 * gridStep, layout.kind)
		}
		for (const [, a, b] of horiz) {
			const lo = Math.min(Number(a), Number(b))
			const hi = Math.max(Number(a), Number(b))
			assert.ok(
				hi <= cx - radius + 1e-8 || lo >= cx + radius - 1e-8,
				`${layout.kind} lead ${a}–${b} enters bubble ${cx}±${radius}`
			)
		}
	}
	assert.match(ieeeGateLayout("ieeestd and port", 2)?.svg ?? "", /M18\.8976377953 0H11\.8110236220/)
})

test("all gate pins stay on the grid from 2 through 8 inputs", () => {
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
			const pitch = ieeeGateInputPitch(n)
			for (let i = 1; i < n; i++) assert.ok(Math.abs(layout.pins[i].y - layout.pins[i - 1].y - pitch) < 1e-8)
			assert.equal(layout.halfHeight, ieeeGateHalfHeight(n))
			for (const pin of layout.pins) {
				assert.ok(onGrid(pin.x), `${name} ${n} ${pin.name} x`)
				assert.ok(onGrid(pin.y), `${name} ${n} ${pin.name} y`)
			}
			if (n === 3) assert.match(layout.svg, /data-schmitt="true"/)
			else assert.ok(!layout.svg.includes("data-schmitt"))
		}
	}
	assert.equal(ieeeGateInputPitch(2), 2 * gridStep)
	assert.equal(ieeeGateInputPitch(3), gridStep)
	assert.equal(ieeeGateInputPitch(4), 2 * gridStep)
	assert.deepEqual(
		ieeeGateInputYs(2),
		[-1, 1].map((step) => step * gridStep)
	)
	assert.deepEqual(
		ieeeGateInputYs(3),
		[-1, 0, 1].map((step) => step * gridStep)
	)
	assert.deepEqual(
		ieeeGateInputYs(8),
		[-7, -5, -3, -1, 1, 3, 5, 7].map((step) => step * gridStep)
	)
})

test("user-placed inversion bubbles carry a delete mark above the gate hit target", () => {
	const and = ieeeGateLayout("ieeestd and port", 2, false, ["in 1", "out"])
	assert.ok(and)
	assert.match(and.svg, /data-user-bubble="in 1"/)
	assert.match(and.svg, /data-user-bubble="out"/)
	assert.match(and.svg, /class="bubble-delete"/)
	assert.ok(and.svg.indexOf("clickBackground") < and.svg.indexOf("data-user-bubble"))
	assert.equal(ieeeGateLayout("ieeestd and port", 2)?.svg.includes("data-user-bubble"), false)
	const nand = ieeeGateLayout("ieeestd nand port", 2)
	assert.ok(nand)
	assert.equal(nand.svg.includes("data-user-bubble"), false)
	assert.match(nand.svg, /<circle /)
	const nandInput = ieeeGateLayout("ieeestd nand port", 3, false, ["in 2", "out"])
	assert.ok(nandInput)
	assert.match(nandInput.svg, /data-user-bubble="in 2"/)
	assert.equal(nandInput.svg.includes('data-user-bubble="out"'), false)
})

test("menu artwork keeps 0.4 pt strokes and 10 pt glyphs after scaling", () => {
	for (const [name, artworkScale] of [
		["ieeestd and port", 1],
		["latch SR", 1],
		["ocirc", 1],
		["american voltage source", 0.4464267645],
		["american controlled voltage source", 0.3826564713],
	] as const) {
		const scale = librarySymbolScale(name)
		assert.ok(Math.abs(libraryStrokePx(-scale, artworkScale) * scale * artworkScale - strokePx) < 1e-8)
		assert.ok(Math.abs(libraryGlyphPt(name, artworkScale) * scale * artworkScale - 10) < 1e-8)
	}
	assert.equal(libraryStrokePx(1), strokePx)
})

test("Gate outlines and pin leads stay outside each hollow inversion bubble", () => {
	for (const name of ["and", "nand", "or", "nor", "xor", "xnor"]) {
		for (let n = 2; n <= 8; n++) {
			const pins = Array.from({ length: n }, (_, i) => "in " + (i + 1))
			if (["and", "or", "xor"].includes(name)) pins.push("out")
			const gate = ieeeGateLayout("ieeestd " + name + " port", n, false, pins, 3)!
			const circles = [...gate.svg.matchAll(/<circle [^>]*cx="([^"]+)" cy="([^"]+)"/g)]
			assert.equal(circles.length, n + 1)
			const outline = [...gate.svg.matchAll(/<path [^>]*stroke-width="[^"]+" d="(M[^"]+)"/g)].map((m) => m[1])
			const numbers = (d: string) => [...d.matchAll(/-?[\d.]+/g)].map((m) => Number(m[0]))
			const front = name.includes("or") ? numbers(outline[0].split("C")[1])[4] : -numbers(outline[0])[0]
			for (const [i, circle] of circles.entries()) {
				const [, cx, cy] = circle.map(Number)
				const pin = gate.pins[i]
				assert.ok(Math.abs(cy - pin.y) < 1e-7)
				assert.ok(Math.abs(cx - pin.x) >= ieeeGateBubbleR - 1e-6, name + " lead crosses the bubble")
				let distance = i === n ? cx - front : -front - cx
				if (i < n && name.includes("or")) {
					// Independently sample the rendered back curve, including the XOR bar.
					const curve = outline[name.startsWith("x") ? 1 : 0].split("C")
					const [x, y] = numbers(curve[0])
					const [a, b, c, d, e, f] = numbers(curve.at(-1)!)
					distance = Infinity
					for (let j = 0; j <= 2000; j++) {
						const t = j / 2000,
							u = 1 - t
						const px = u ** 3 * x + 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 * e
						const py = u ** 3 * Math.abs(y) + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * f
						distance = Math.min(distance, Math.hypot(px - cx, py - cy))
					}
				}
				const clearance = distance - ieeeGateBubbleR - bodyStrokePx / 2
				assert.ok(Math.abs(clearance) <= strokePx / 2 + 1e-4, [name, n, i, clearance].join(" "))
			}
		}
	}
})
