import { bodyStrokePx, gridStep as g, strokePx, tlineBarrelPath } from "./rfGeometry"
import { ieeeGateLayout, isMultiInputIeeeGate } from "./ieeeGateGeometry"

type Pin = [name: string, x: number, y: number]
export type SymbolDesign = { svg: string; pins: Pin[] }

// Dimensions and terminals share the same fixed 2.5 mm unit. Convert only at the SVG boundary.
const coord = (n: number) => +(n * g).toFixed(8)
const thin = `stroke-width="${strokePx}"`
const body = `stroke-width="${bodyStrokePx}"`
const fillable = 'class="fillable"'
function path(commands: string, attrs = body) {
	// M, L, H, V, Q, S and C have only coordinate operands.
	const d = commands.replace(/-?(?:\d+\.?\d*|\.\d+)/g, (n) => String(coord(Number(n))))
	return `<path d="${d}" ${attrs}/>`
}
function circle(x: number, y: number, r: number, attrs = body) {
	return `<circle cx="${coord(x)}" cy="${coord(y)}" r="${coord(r)}" ${attrs}/>`
}
function design(svg: string, pins: Pin[]): SymbolDesign {
	return {
		svg: `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ${thin}>${svg}</g>`,
		pins,
	}
}
function bipole(svg: string, half: number, other: Pin[] = []) {
	return design(svg, [["START", -half, 0], ["END", half, 0], ...other])
}
function sign(plus: boolean, x: number, y: number) {
	return `<g data-polarity="${plus ? "plus" : "minus"}" data-cx="${coord(x)}" data-cy="${coord(y)}" transform="translate(${coord(x)} ${coord(y)})"/>`
}

function passive(name: string, version: number) {
	const variable = name.startsWith("variable ")
	const kind = name.replace(/^variable /, "")
	if (kind === "american potentiometer" && version >= 4) {
		// KiCad Device:R_Potentiometer_US, rotated for a left-to-right path.
		// One 100 mil interval is one grid step. Extend the wiper lead to the next grid point.
		const track = path("M-1 0H-.9L-.75 -.4 -.45 .4 -.15 -.4 .15 .4 .45 -.4 .75 .4 .9 0H1")
		const stem = path("M0 -2V-.6", thin)
		const arrow = path("M0 -.45L-.2 -.9 .2 -.9Z", thin + ' fill="currentColor"')
		return bipole(track + stem + arrow, 1, [["wiper", 0, -2]])
	}
	let svg: string
	switch (kind) {
		case "american potentiometer":
		case "american resistor":
			svg = path("M-1 0L-.833333 -.5 -.5 .5 -.166667 -.5 .166667 .5 .5 -.5 .833333 .5 1 0")
			break
		case "american inductor": {
			// Four half-ellipses meet on the wire axis and crest at the resistor peak height.
			const arch = `a${coord(0.25)} ${coord(0.5)} 0 0 1 ${coord(0.5)} 0`
			svg = `<path d="M${coord(-1)} 0${arch.repeat(4)}" ${body}/>`
			break
		}
		case "capacitor":
			svg = path("M-.2 -.8V.8M.2 -.8V.8")
			break
		case "generic":
			svg = path("M-1 -.5H1V.5H-1Z", body + " " + fillable)
			break
		default:
			return
	}
	if (kind === "american potentiometer") {
		// The flat contact touches only the middle crest. Keep the original arrow in saved drawings.
		if (version >= 3) return bipole(svg + path("M0 -2V-.5", thin) + path("M-.35 -.5H.35"), 1, [["wiper", 0, -2]])
		return bipole(svg + path("M0 -2V-.30", thin) + path("M-.3 -.84L0 -.30 .3 -.84", body), 1, [["wiper", 0, -2]])
	}
	if (variable && kind === "american inductor" && version >= 4) {
		// Run along the coil with the head just beyond the last arch.
		const shaft = path("M-.9 .54L.9 -.54", thin)
		const head = path("M1.15 -.69L.895 -.339 .72 -.63Z", 'stroke="none" fill="currentColor"')
		return bipole(svg + shaft + head, 1)
	}
	if (variable && version >= 3) {
		// The adjustment arrow clears the peaks of the zigzag and the coil.
		svg +=
			path("M-.78 .78L.8 -.8", thin) + path("M.98 -.98L.81 -.57 .57 -.81Z", 'stroke="none" fill="currentColor"')
		return bipole(svg, kind === "capacitor" ? 0.2 : 1)
	}
	if (variable) {
		svg +=
			path("M-1.15 1.15L1.15 -1.15", thin) +
			path("M1.15 -1.15L.94 -.61 .61 -.94Z", 'stroke="none" fill="currentColor"')
	}
	return bipole(svg, kind === "capacitor" ? 0.2 : 1, variable ? [["wiper", -1.15, 1.15]] : [])
}

function source(name: string) {
	const meter = name === "ammeter" || name === "voltmeter"
	const sine = name === "sinusoidal voltage source"
	if (!meter && !sine && !/^american (controlled )?(voltage|current) source$/.test(name)) return
	const controlled = name.includes("controlled")
	const r = controlled ? 1.75 : 1.5
	let svg =
		controlled ?
			path("M-1.75 0L0 -1.75 1.75 0 0 1.75Z", body + " " + fillable)
		:	circle(0, 0, r, body + " " + fillable)
	if (meter) svg += '<g data-upright-mark="true" fill="currentColor" stroke="none"/>'
	else if (sine) svg += path("M-1 0C-.667 -1 -.333 -1 0 0S.667 1 1 0", thin + ' data-sine-wave="true"')
	else if (name.includes("current"))
		svg += path("M-1 0H.65", thin) + path("M1 0L.43 -.26 .43 .26Z", 'stroke="none" fill="currentColor"')
	else svg += sign(true, -0.68, 0) + sign(false, 0.68, 0)
	return bipole(svg, r)
}

function amplifier(opAmp: boolean, compact: boolean) {
	const h = opAmp ? 2.2 : 2
	let svg = path(`M-2 -${h}L3 0 -2 ${h}Z`, body + " " + fillable) + (compact ? "" : path("M3 0H4", thin))
	const input = compact ? -2 : -3
	const output = compact ? 3 : 4
	if (!opAmp)
		return design(svg + (compact ? "" : path("M-3 0H-2", thin)), [
			["in", input, 0],
			["out", output, 0],
		])
	// The supply leads meet the sloped edges, while their external pins stay on the grid.
	if (!compact)
		svg +=
			path("M-3 -1H-2M-3 1H-2", thin) + path(`M0 -2V-${h * 0.6}M0 2V${h * 0.6}`, thin + ' data-power-pins="true"')
	return design(svg + sign(true, -1.12, -1) + sign(false, -1.12, 1), [
		["+", input, -1],
		["-", input, 1],
		["out", output, 0],
		...(compact ?
			[]
		:	([
				["up", 0, -2],
				["down", 0, 2],
			] as Pin[])),
	])
}

export function sequentialHalfHeight(version: number) {
	return version >= 3 ? 4.5 : 3
}

function sequential(name: string, schmitt: boolean, version: number) {
	const flipFlop = name.startsWith("flipflop")
	const jk = name.endsWith("JK"),
		sr = name.endsWith("SR")
	const halfHeight = sequentialHalfHeight(version)
	const pitch = (2 * halfHeight) / 3
	const clockY = jk || sr ? 0 : pitch
	// Seven steps wide leave room for PRE/RST between the input letters and Q-bar at 10 pt.
	let svg = path(`M-3.5 -${halfHeight}H3.5V${halfHeight}H-3.5Z`, body + " " + fillable)
	const pins: Pin[] = []
	const labels: string[] = []
	const row = (slot: number, x: number, y: number, label: string) => {
		pins.push(["pin " + slot, x * 4, y])
		svg += path(`M${x * 4} ${y}H${x * 3.5}`, thin)
		if (label) labels.push(`<path data-ff-label="${label}" transform="translate(${coord(x * 2.55)} ${coord(y)})"/>`)
	}
	row(
		1,
		-1,
		-pitch,
		jk ? "J"
		: sr ? "S"
		: "D"
	)
	if (jk || sr) {
		if (flipFlop || jk) row(2, -1, 0, flipFlop ? "" : "E")
		row(3, -1, pitch, jk ? "K" : "R")
	} else row(3, -1, pitch, flipFlop ? "" : "E")
	row(6, 1, -pitch, "Q")
	row(4, 1, pitch, "Qn")
	if (flipFlop)
		svg += path(`M-3.5 ${clockY - 0.38}L-2.85 ${clockY} -3.5 ${clockY + 0.38}`, thin + ' data-clock="true"')
	if (schmitt) svg += path("M-.7 .3H.2V-.3H.7M-.2 .3V-.3H.2", thin + ' data-schmitt="true"')
	return design(svg + `<g data-ff-labels="true" fill="currentColor" stroke="none">${labels.join("")}</g>`, pins)
}

const contact = (x: number, y: number) =>
	circle(x, y, 0.175, thin + ' data-contact-dot="true" data-wire-cover="true" fill="#fff"')
function switchDesign(name: string, compact: boolean) {
	if (name === "spdt" || name === "cute spdt down") {
		const y = name === "spdt" ? -1 : 1
		const pin = compact ? 1 : 2
		return design(
			(compact ? "" : path("M-2 0H-1.175M1.175 -1H2M1.175 1H2", thin)) +
				path(`M-1 0L1 ${y}`) +
				contact(-1, 0) +
				contact(1, -1) +
				contact(1, 1),
			[
				["in", -pin, 0],
				["out 1", pin, -1],
				["out 2", pin, 1],
			]
		)
	}
	return bipole(
		path(name === "normal open switch" ? "M-1 0L.8 -.87" : "M-1 0H1") + contact(-1, 0) + contact(1, 0),
		1,
		[
			["left", -1, 0],
			["right", 1, 0],
		]
	)
}

export function barrelArtwork(length: number) {
	const half = g / 2
	return `<path ${body} data-tline-barrel="true" d="${tlineBarrelPath(length, half, false)}"/><path ${thin} data-tline-rim="true" d="${barrelRim(length)}"/>`
}
export function barrelRim(length: number) {
	const x = length / 2 - g / 4
	return `M${x} ${-g / 2}A${g / 4} ${g / 2} 0 0 0 ${x} ${g / 2}`
}

export function latestDesignVersion(name: string) {
	if (name === "american potentiometer" || name === "variable american inductor" || name === "tlinestub") return 4
	if (
		[
			"op amp",
			"buffer",
			"spdt",
			"cute spdt down",
			"latch",
			"latch SR",
			"latch JK",
			"variable american resistor",
			"variable capacitor",
		].includes(name) ||
		isMultiInputIeeeGate(name) ||
		name.startsWith("flipflop ")
	)
		return 3
	return 2
}

/** New library geometry. Unrecognized entries retain their original authored definition. */
export function symbolDesign(
	name: string,
	schmitt = false,
	version = latestDesignVersion(name)
): SymbolDesign | undefined {
	const gate = ieeeGateLayout(name, 2, schmitt, [], version)
	if (gate) return { svg: gate.svg, pins: gate.pins.map((pin) => [pin.name, pin.x / g, pin.y / g]) }
	const plain = passive(name, version) ?? source(name)
	if (plain) return plain
	const center: Pin[] = [["center", 0, 0]]
	switch (name) {
		case "battery":
			return bipole(path("M-.675 -1V1M-.225 -.4V.4M.225 -1V1M.675 -.4V.4"), 0.675)
		case "empty diode":
		case "empty Zener diode":
		case "empty Schottky diode": {
			const bar =
				name.includes("Zener") ? "M.32 -.8L.52 -.6V.6L.72 .8"
				: name.includes("Schottky") ? "M.26 -.4V-.6H.52V.6H.78V.4"
				: "M.52 -.6V.6"
			return bipole(path("M-.52 -.6L.52 0 -.52 .6Z", body + " " + fillable) + path(bar), 0.52)
		}
		case "op amp":
		case "buffer":
			return amplifier(name === "op amp", version >= 3)
		case "flipflop SR":
		case "flipflop D":
		case "flipflop JK":
		case "latch":
		case "latch SR":
		case "latch JK":
			return sequential(name, schmitt, version)
		case "sground":
			return design(path("M0 0V.5", thin) + path("M-.5 .5H.5L0 1Z"), center)
		case "tlground":
			return design(path("M0 0V.5", thin) + path("M-.5 .5H.5M-.25 .75H.25M-.05 1H.05"), center)
		case "vcc":
			return design(path("M0 0V-1", thin) + path("M-.5 -.5L0 -1 .5 -.5"), center)
		case "supply-up-flat":
			return design(path("M0 0V-.5", thin) + path("M-.5 -.5H.5"), center)
		case "spdt":
		case "cute spdt down":
		case "normal open switch":
		case "normal closed switch":
			return switchDesign(name, version >= 3)
		case "ocirc":
			return design(circle(0, 0, 0.175, thin + ' data-wire-cover="true" fill="#fff"'), center)
		case "current arrow":
			return design(path("M-.45 -.3L.45 0 -.45 .3Z", 'fill="currentColor" stroke="none"'), [])
		case "inversion bubble":
			return design(circle(0, 0, 0.2, thin), [["out", 0, 0]])
		case "bareantenna":
		case "bareTXantenna":
		case "bareRXantenna": {
			const dir = name.includes("TX") ? 1 : -1
			let svg = path("M-1 -1.5L0 0 1 -1.5Z", body + " " + fillable)
			if (name !== "bareantenna")
				for (const n of [1.35, 1.75, 2.15]) {
					const x = dir * n
					svg += path(`M${x} -1.5Q${x + 0.66 * dir} -.75 ${x} 0`, thin + ' data-antenna-waves="true"')
				}
			return design(svg, center)
		}
		case "tline":
			return bipole(barrelArtwork(3 * g), 1.5)
		case "tlinestub":
			if (version === 3) return design(`<g transform="translate(${g} 0)">${barrelArtwork(2 * g)}</g>`, center)
			return design(
				path("M0 0H1", thin) + `<g transform="translate(${2 * g} 0)">${barrelArtwork(2 * g)}</g>`,
				center
			)
	}
}
