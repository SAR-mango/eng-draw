import { gridStep } from "./rfGeometry"

/** CircuiTikZ IEEE ports that grow with `number inputs`. Buffer and NOT stay one-in, one-out. */
export const multiInputIeeeGates = [
	"ieeestd and port",
	"ieeestd nand port",
	"ieeestd or port",
	"ieeestd nor port",
	"ieeestd xor port",
	"ieeestd xnor port",
] as const

export type MultiInputIeeeGate = (typeof multiInputIeeeGates)[number]
export type IeeeGateKind = "and" | "nand" | "or" | "nor" | "xor" | "xnor"

export const ieeeGateInputMin = 2
export const ieeeGateInputMax = 8

export const ieeeGateInputChoices: { key: string; name: string }[] = Array.from(
	{ length: ieeeGateInputMax - ieeeGateInputMin + 1 },
	(_, index) => {
		const count = String(ieeeGateInputMin + index)
		return { key: count, name: count }
	}
)

/** CircuiTikZ hysteresis mark, kept at the two-input body center for every height. */
const schmittPath =
	"M-10.8661055924 3.7795233073 H-7.0865992921 V-3.7795318108 H0.472404805 M-3.3071014953 -3.7795233073 V3.7795233073 H-10.8661225994"

const viewBoxPad = 0.3

export type IeeeGatePin = {
	name: string
	x: number
	y: number
}

export type IeeeGateLayout = {
	kind: IeeeGateKind
	inputs: number
	halfHeight: number
	svg: string
	pins: IeeeGatePin[]
	viewBox: { x: number; y: number; w: number; h: number }
}

const kindByTikz: Record<MultiInputIeeeGate, IeeeGateKind> = {
	"ieeestd and port": "and",
	"ieeestd nand port": "nand",
	"ieeestd or port": "or",
	"ieeestd nor port": "nor",
	"ieeestd xor port": "xor",
	"ieeestd xnor port": "xnor",
}

export function isMultiInputIeeeGate(tikzName: string): tikzName is MultiInputIeeeGate {
	return (multiInputIeeeGates as readonly string[]).includes(tikzName)
}

export function ieeeGateKind(tikzName: string): IeeeGateKind | null {
	return isMultiInputIeeeGate(tikzName) ? kindByTikz[tikzName] : null
}

export function clampIeeeGateInputs(count: number): number {
	if (!Number.isFinite(count)) return ieeeGateInputMin
	return Math.min(ieeeGateInputMax, Math.max(ieeeGateInputMin, Math.round(count)))
}

/** Pin y values, top to bottom, on the quarter-centimeter grid. */
export function ieeeGateInputYs(inputs: number): number[] {
	const n = clampIeeeGateInputs(inputs)
	return Array.from({ length: n }, (_, index) => (2 * index - (n - 1)) * gridStep)
}

function fmt(value: number): string {
	if (Math.abs(value) < 1e-12) return "0"
	return value.toFixed(10)
}

function cubicPoint(
	t: number,
	p0x: number,
	p0y: number,
	p1x: number,
	p1y: number,
	p2x: number,
	p2y: number,
	p3x: number,
	p3y: number
): { x: number; y: number } {
	const u = 1 - t
	const u2 = u * u
	const t2 = t * t
	const a = u2 * u
	const b = 3 * u2 * t
	const c = 3 * u * t2
	const d = t2 * t
	return {
		x: a * p0x + b * p1x + c * p2x + d * p3x,
		y: a * p0y + b * p1y + c * p2y + d * p3y,
	}
}

/** x on a cubic that runs top-to-bottom (y decreasing) at the given y. */
export function cubicXAtY(
	p0x: number,
	p0y: number,
	p1x: number,
	p1y: number,
	p2x: number,
	p2y: number,
	p3x: number,
	p3y: number,
	y: number
): number {
	let lo = 0
	let hi = 1
	for (let step = 0; step < 60; step++) {
		const mid = (lo + hi) / 2
		const point = cubicPoint(mid, p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y)
		if (point.y > y) lo = mid
		else hi = mid
	}
	return cubicPoint((lo + hi) / 2, p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y).x
}

function orBodyPath(halfHeight: number): string {
	const k = halfHeight / (2 * gridStep)
	const left = -2 * gridStep
	const right = 2 * gridStep
	return [
		`M${fmt(left)} ${fmt(-halfHeight)}`,
		`C${fmt(0.2 * gridStep)} ${fmt(-halfHeight)} ${fmt(1.3 * gridStep)} ${fmt(-1.1 * gridStep * k)} ${fmt(right)} 0`,
		`C${fmt(1.3 * gridStep)} ${fmt(1.1 * gridStep * k)} ${fmt(0.2 * gridStep)} ${fmt(halfHeight)} ${fmt(left)} ${fmt(halfHeight)}`,
		`C${fmt(-0.7 * gridStep)} ${fmt(0.8 * gridStep * k)} ${fmt(-0.7 * gridStep)} ${fmt(-0.8 * gridStep * k)} ${fmt(left)} ${fmt(-halfHeight)}`,
		"Z",
	].join("")
}

function xorBarPath(halfHeight: number): string {
	const k = halfHeight / (2 * gridStep)
	const x = -2.5 * gridStep
	return [
		`M${fmt(x)} ${fmt(halfHeight)}`,
		`C${fmt(-1.2 * gridStep)} ${fmt(0.8 * gridStep * k)} ${fmt(-1.2 * gridStep)} ${fmt(-0.8 * gridStep * k)} ${fmt(x)} ${fmt(-halfHeight)}`,
	].join("")
}

function orLeftX(halfHeight: number, y: number): number {
	const k = halfHeight / (2 * gridStep)
	return cubicXAtY(
		-2 * gridStep,
		halfHeight,
		-0.7 * gridStep,
		0.8 * gridStep * k,
		-0.7 * gridStep,
		-0.8 * gridStep * k,
		-2 * gridStep,
		-halfHeight,
		y
	)
}

function xorLeftX(halfHeight: number, y: number): number {
	const k = halfHeight / (2 * gridStep)
	return cubicXAtY(
		-2.5 * gridStep,
		halfHeight,
		-1.2 * gridStep,
		0.8 * gridStep * k,
		-1.2 * gridStep,
		-0.8 * gridStep * k,
		-2.5 * gridStep,
		-halfHeight,
		y
	)
}

function andBodyPath(halfHeight: number): string {
	const left = -2 * gridStep
	const rx = 2 * gridStep
	return [
		`M${fmt(left)} ${fmt(-halfHeight)}`,
		"H0",
		`A${fmt(rx)} ${fmt(halfHeight)} 0 0 1 0 ${fmt(halfHeight)}`,
		`H${fmt(left)}`,
		"Z",
	].join("")
}

export function ieeeGateLayout(tikzName: string, inputs: number, schmitt = false): IeeeGateLayout | null {
	const kind = ieeeGateKind(tikzName)
	if (!kind) return null
	const n = clampIeeeGateInputs(inputs)
	const halfHeight = n * gridStep
	const pinX = 3 * gridStep
	const ys = ieeeGateInputYs(n)
	const inverted = kind === "nand" || kind === "nor" || kind === "xnor"
	const orLike = kind === "or" || kind === "nor" || kind === "xor" || kind === "xnor"
	const xorLike = kind === "xor" || kind === "xnor"
	const attachX = (y: number) =>
		xorLike ? xorLeftX(halfHeight, y)
		: orLike ? orLeftX(halfHeight, y)
		: -2 * gridStep

	const parts: string[] = []
	if (orLike) {
		parts.push(`<path class="fillable" fill="currentFill" d="${orBodyPath(halfHeight)}"/>`)
	} else {
		parts.push(`<path class="fillable" fill="currentFill" d="${andBodyPath(halfHeight)}"/>`)
	}
	if (xorLike) {
		parts.push(`<path fill="none" d="${xorBarPath(halfHeight)}"/>`)
	}
	parts.push(`<path fill="none" d="${ys.map((y) => `M${fmt(-pinX)} ${fmt(y)}H${fmt(attachX(y))}`).join("")}"/>`)
	if (inverted) {
		parts.push(
			`<circle class="fillable" fill="currentFill" cx="${fmt(2.5 * gridStep)}" cy="0" r="${fmt(0.5 * gridStep)}"/>`
		)
	} else {
		parts.push(`<path fill="none" d="M${fmt(2 * gridStep)} 0H${fmt(pinX)}"/>`)
	}
	if (schmitt) {
		parts.push(`<path data-schmitt="true" fill="none" d="${schmittPath}"/>`)
	}

	const viewBox = {
		x: -pinX - viewBoxPad,
		y: -halfHeight - viewBoxPad,
		w: 2 * pinX + 2 * viewBoxPad,
		h: 2 * halfHeight + 2 * viewBoxPad,
	}
	parts.push(
		`<rect class="clickBackground" fill="transparent" stroke="none" width="${fmt(viewBox.w)}" height="${fmt(viewBox.h)}" x="${fmt(viewBox.x)}" y="${fmt(viewBox.y)}"/>`
	)

	const pins: IeeeGatePin[] = ys.map((y, index) => ({
		name: `in ${index + 1}`,
		x: -pinX,
		y,
	}))
	pins.push({ name: "out", x: pinX, y: 0 })

	return {
		kind,
		inputs: n,
		halfHeight,
		svg: parts.join(""),
		pins,
		viewBox,
	}
}
