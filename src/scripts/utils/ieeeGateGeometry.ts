import { bodyStrokePx, gridStep, strokePx } from "./rfGeometry"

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

/**
 * CircuiTikZ IEEE AND/OR 2-input size, before the ±3g rebuild.
 * Pins lie on minor grid intersections; inversion bubbles are ~0.2g.
 */
export const ieeeGatePinX = 2 * gridStep
export const ieeeGateBubbleR = 0.2 * gridStep
const andLeft = -1.25 * gridStep
const andRight = -andLeft
const bufLeft = -1.1 * gridStep
const bufHalf = 1.25 * gridStep
/** The buffer tip reaches the same grid point as the inverter's outer rim, so the two symbols are the same width. */
const bufferTip = bufLeft + 4 * gridStep
/** The inverter circle's right side meets that grid point, and the tip moves out to touch the circle. */
const notOut = bufLeft + 4 * gridStep
const notTip = notOut - 2 * ieeeGateBubbleR

// ANSI OR gates have a pointed nose and a concave input edge.
const orUnit = { topJoin: -1.22, tip: 1.23, cBackY: 0.38, xorGap: 0.23 }

/** CircuiTikZ hysteresis mark, scaled to the restored 2-input body and kept at that center for every height. */
const schmittPath =
	"M-5.4330527962 1.8897616536 H-3.5432996461 V-1.8897659054 H0.2362024025 M-1.6535507476 -1.8897616536 V1.8897616536 H-5.4330612997"
const bufferSchmittPath =
	"M-6.1417142136 1.8897616536 H-4.2519610634 V-1.8897659054 H-0.4724590148 M-2.3622121649 -1.8897616536 V1.8897616536 H-6.1417227171"

const viewBoxPad = 0.3

export type IeeeGatePin = {
	name: string
	x: number
	y: number
}

export type IeeeGateLayout = {
	kind: IeeeGateKind | "buffer" | "not"
	inputs: number
	halfHeight: number
	svg: string
	pins: IeeeGatePin[]
	bubbleX?: (index: number) => number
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

/**
 * One grid step between inputs when that lands every pin on the grid (odd counts).
 * Even counts use two steps so the pins stay centered and on the grid.
 */
export function ieeeGateInputPitch(inputs: number): number {
	const n = clampIeeeGateInputs(inputs)
	return n % 2 === 1 ? gridStep : 2 * gridStep
}

export function ieeeGateInputYs(inputs: number): number[] {
	const n = clampIeeeGateInputs(inputs)
	const pitch = ieeeGateInputPitch(n)
	return Array.from({ length: n }, (_, index) => (index - (n - 1) / 2) * pitch)
}

export function ieeeGateHalfHeight(inputs: number): number {
	return Math.max(...ieeeGateInputYs(inputs).map(Math.abs)) + gridStep / 2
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

/** x on a cubic that runs bottom-to-top (y decreasing) at the given y. */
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

function orX(unit: number): number {
	return unit * gridStep
}

/** Depth of the IEEE OR left indent, scaled with height so tall gates stay curved. */
function orLeftIndent(halfHeight: number): number {
	return Math.min(0.4 * halfHeight, 0.65 * gridStep)
}

function orLeftJoinX(): number {
	return orX(orUnit.topJoin)
}

function orLeftControlX(halfHeight: number): number {
	return orLeftJoinX() + orLeftIndent(halfHeight)
}

function xorBarX(): number {
	return orLeftJoinX() - orX(orUnit.xorGap)
}

function xorBarControlX(halfHeight: number): number {
	return xorBarX() + orLeftIndent(halfHeight)
}

function orBodyPath(halfHeight: number, scaleX: number): string {
	const H = halfHeight
	const join = orLeftJoinX() * scaleX
	const tip = orX(orUnit.tip) * scaleX
	const leftCx = orLeftControlX(H) * scaleX
	return [
		`M${fmt(join)} ${fmt(-H)}`,
		`C${fmt(join + 0.46 * (tip - join))} ${fmt(-H)} ${fmt(tip * 0.44)} ${fmt(-0.94 * H)} ${fmt(tip)} 0`,
		`C${fmt(tip * 0.44)} ${fmt(0.94 * H)} ${fmt(join + 0.46 * (tip - join))} ${fmt(H)} ${fmt(join)} ${fmt(H)}`,
		`C${fmt(leftCx)} ${fmt(orUnit.cBackY * H)} ${fmt(leftCx)} ${fmt(-orUnit.cBackY * H)} ${fmt(join)} ${fmt(-H)}`,
		"Z",
	].join("")
}

function xorBarPath(halfHeight: number, scaleX: number): string {
	const H = halfHeight
	const x = xorBarX() * scaleX
	const cx = xorBarControlX(H) * scaleX
	return [
		`M${fmt(x)} ${fmt(H)}`,
		`C${fmt(cx)} ${fmt(orUnit.cBackY * H)} ${fmt(cx)} ${fmt(-orUnit.cBackY * H)} ${fmt(x)} ${fmt(-H)}`,
	].join("")
}

function orLeftX(halfHeight: number, y: number): number {
	const H = halfHeight
	const join = orLeftJoinX()
	const cx = orLeftControlX(H)
	return cubicXAtY(join, H, cx, orUnit.cBackY * H, cx, -orUnit.cBackY * H, join, -H, y)
}

function xorLeftX(halfHeight: number, y: number): number {
	const H = halfHeight
	const x = xorBarX()
	const cx = xorBarControlX(H)
	return cubicXAtY(x, H, cx, orUnit.cBackY * H, cx, -orUnit.cBackY * H, x, -H, y)
}

/** Find the center on the outward normal of the OR back (or XOR bar).
 * The circle stays on the input row even when its tangent point is above or below it.
 */
function inputBubbleX(h: number, scaleX: number, xor: boolean, row: number, distance: number) {
	const x = (xor ? xorBarX() : orLeftJoinX()) * scaleX
	const depth = orLeftIndent(h) * scaleX
	const cy = orUnit.cBackY * h
	let lo = 0,
		hi = 1,
		center = x
	for (let i = 0; i < 32; i++) {
		const t = (lo + hi) / 2
		const point = cubicPoint(t, x, h, x + depth, cy, x + depth, -cy, x, -h)
		const dx = depth * (1 - 2 * t)
		const dy = (cy - h) * ((1 - t) ** 2 + t * t) - 4 * cy * t * (1 - t)
		const scale = distance / Math.hypot(dx, dy)
		center = point.x + dy * scale
		if (point.y - dx * scale > row) lo = t
		else hi = t
	}
	return center
}

function andBodyPath(halfHeight: number, scaleX: number, version: number): string {
	const left = fmt(andLeft * scaleX)
	const radius = version >= 2 ? Math.min(halfHeight, andRight * scaleX) : halfHeight
	const shoulder = fmt(andRight * scaleX - radius)
	const r = fmt(halfHeight)
	return `M${left} -${r}H${shoulder}A${fmt(radius)} ${r} 0 0 1 ${shoulder} ${r}H${left}Z`
}

/**
 * A bubble sits against the body. The lead runs from its outer rim to the pin.
 * `removablePin` marks a bubble the user placed, so it can show a delete control.
 */
function terminal(
	bodyX: number,
	pinX: number,
	y: number,
	inverted: boolean,
	removablePin?: string,
	bubbleX?: number
): string {
	const direction = Math.sign(pinX - bodyX) || 1
	if (!inverted && Math.abs(pinX - bodyX) < 1e-6) return ""
	if (!inverted) return `<path fill="none" d="M${fmt(pinX)} ${fmt(y)}H${fmt(bodyX)}" data-pin-lead="true"/>`
	// Preserve existing grid pins even on a short lead. A lead must never cross the hollow interior.
	const center = bubbleX ?? bodyX + direction * ieeeGateBubbleR
	const rim = center + direction * ieeeGateBubbleR
	const lead = `<path fill="none" d="M${fmt(pinX)} ${fmt(y)}H${fmt(rim)}" data-pin-lead="true"/>`
	const circle =
		`<circle class="fillable" fill="none" cx="${fmt(center)}" cy="${fmt(y)}" r="${fmt(ieeeGateBubbleR)}"` +
		(removablePin ? ` pointer-events="all"` : "") +
		"/>"
	if (!removablePin) return lead + circle
	// Larger than the bubble so the mark reads as an X at the usual zoom.
	const arm = 0.45 * gridStep
	const x0 = fmt(center - arm)
	const x1 = fmt(center + arm)
	const y0 = fmt(y - arm)
	const y1 = fmt(y + arm)
	const hit = arm + strokePx
	return (
		lead +
		`<g data-user-bubble="${removablePin}">` +
		circle +
		`<g class="bubble-delete" visibility="hidden">` +
		`<rect fill="transparent" stroke="none" x="${fmt(center - hit)}" y="${fmt(y - hit)}" ` +
		`width="${fmt(2 * hit)}" height="${fmt(2 * hit)}"/>` +
		`<path fill="none" stroke="#e00000" stroke-width="${fmt(strokePx * 2.25)}" stroke-linecap="round" ` +
		`d="M${x0} ${y0}L${x1} ${y1}M${x0} ${y1}L${x1} ${y0}"/>` +
		`</g></g>`
	)
}

export function isDigitalGate(name: string): boolean {
	return isMultiInputIeeeGate(name) || name === "ieeestd buffer port" || name === "ieeestd not port"
}

function hitRect(viewBox: IeeeGateLayout["viewBox"]): string {
	return `<rect class="clickBackground" fill="transparent" stroke="none" width="${fmt(viewBox.w)}" height="${fmt(viewBox.h)}" x="${fmt(viewBox.x)}" y="${fmt(viewBox.y)}"/>`
}

/** The preview or placed gate supplies the stroke width for its own scale. */
function wrapGateStroke(parts: string[]): string {
	return `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${parts.join("")}</g>`
}

function boxFor(halfHeight: number, pinX = ieeeGatePinX, pad = viewBoxPad): IeeeGateLayout["viewBox"] {
	return {
		x: -pinX - pad,
		y: -halfHeight - pad,
		w: 2 * pinX + 2 * pad,
		h: 2 * halfHeight + 2 * pad,
	}
}

export function ieeeGateLayout(
	tikzName: string,
	inputs: number,
	schmitt = false,
	toggled: readonly string[] = [],
	version = 1
): IeeeGateLayout | null {
	if (tikzName === "ieeestd buffer port" || tikzName === "ieeestd not port")
		return ieeeBufferNotLayout(tikzName === "ieeestd not port", schmitt, toggled, version)
	const kind = ieeeGateKind(tikzName)
	if (!kind) return null
	const n = clampIeeeGateInputs(inputs)
	const halfHeight = ieeeGateHalfHeight(n)
	const ys = ieeeGateInputYs(n)
	const inverted = kind === "nand" || kind === "nor" || kind === "xnor"
	const orLike = kind === "or" || kind === "nor" || kind === "xor" || kind === "xnor"
	const xorLike = kind === "xor" || kind === "xnor"
	// Keep the previous pin span on older gates. New pins end at the first grid point outside the artwork.
	const width = Math.min(5 * gridStep, 3.5 * gridStep + (halfHeight - 1.5 * gridStep) * 0.5)
	const scaleX =
		version >= 2 ?
			width / (orLike ? orX(orUnit.tip - orUnit.topJoin) : andRight - andLeft)
		:	halfHeight / (1.5 * gridStep)
	const bodyRight = orLike ? orX(orUnit.tip) * scaleX : andRight * scaleX
	const pinX =
		version >= 2 ?
			Math.ceil(width / (2 * gridStep) + 1) * gridStep
		:	Math.ceil((bodyRight + 2 * ieeeGateBubbleR) / gridStep) * gridStep
	const attachX = (y: number) =>
		xorLike ? xorLeftX(halfHeight, y) * scaleX
		: orLike ? orLeftX(halfHeight, y) * scaleX
		: andLeft * scaleX

	const outer = (x: number, bubble: boolean) =>
		Math.ceil((Math.abs(x) + (bubble ? 2 * ieeeGateBubbleR : 0)) / gridStep - 1e-8) * gridStep
	const inputX = ys.map((y, i) => (version >= 3 ? -outer(attachX(y), toggled.includes("in " + (i + 1))) : -pinX))
	const outputX = version >= 3 ? outer(bodyRight, inverted !== toggled.includes("out")) : pinX
	const viewBox = boxFor(
		halfHeight,
		Math.max(outputX, ...inputX.map(Math.abs)),
		version >= 2 ? bodyStrokePx / 2 : viewBoxPad
	)
	if (version >= 3) {
		// The XOR bar can extend left of the outermost input even with every pin on the grid.
		const left = Math.min(
			...inputX,
			(xorLike ? xorBarX()
			: orLike ? orLeftJoinX()
			: andLeft) * scaleX
		)
		viewBox.x = left - bodyStrokePx / 2
		viewBox.w = outputX - left + bodyStrokePx
	}
	// The hit target is underneath the pins so a placed bubble can receive hover.
	const parts: string[] = [hitRect(viewBox)]
	const heavy = version >= 2 ? ` stroke-width="${bodyStrokePx}"` : ""
	if (orLike) {
		parts.push(`<path class="fillable" fill="none"${heavy} d="${orBodyPath(halfHeight, scaleX)}"/>`)
	} else {
		parts.push(`<path class="fillable" fill="none"${heavy} d="${andBodyPath(halfHeight, scaleX, version)}"/>`)
	}
	if (xorLike) {
		parts.push(`<path fill="none"${heavy} d="${xorBarPath(halfHeight, scaleX)}"/>`)
	}
	if (schmitt) {
		const center = (attachX(0) + bodyRight) / 2
		parts.push(
			`<path data-schmitt="true" transform="translate(${fmt(center + 2.6)} 0)" fill="none" d="${schmittPath}"/>`
		)
	}
	const distance = ieeeGateBubbleR + (version >= 2 ? bodyStrokePx / 2 : 0)
	// Use the pin span after attachment for both the floating preview and the finished gate.
	const bubbleX = (index: number) => {
		if (index === n) {
			const pin = version >= 3 ? outer(bodyRight, true) : pinX
			return Math.min(bodyRight + distance, pin - ieeeGateBubbleR)
		}
		const y = ys[index]
		const edge = attachX(y)
		const pin = version >= 3 ? -outer(edge, true) : -pinX
		const center = orLike ? inputBubbleX(halfHeight, scaleX, xorLike, y, distance) : edge - distance
		return Math.max(center, pin + ieeeGateBubbleR)
	}
	ys.forEach((y, i) => {
		const name = `in ${i + 1}`
		const placed = toggled.includes(name)
		const center = placed ? bubbleX(i) : undefined
		parts.push(terminal(attachX(y), inputX[i], y, placed, placed ? name : undefined, center))
	})
	const outputPlaced = !inverted && toggled.includes("out")
	parts.push(
		terminal(
			bodyRight,
			outputX,
			0,
			inverted !== toggled.includes("out"),
			outputPlaced ? "out" : undefined,
			bubbleX(n)
		)
	)

	const pins: IeeeGatePin[] = ys.map((y, index) => ({
		name: `in ${index + 1}`,
		x: inputX[index],
		y,
	}))
	pins.push({ name: "out", x: outputX, y: 0 })

	return {
		kind,
		inputs: n,
		halfHeight,
		svg: wrapGateStroke(parts),
		pins,
		bubbleX,
		viewBox,
	}
}

export function ieeeBufferNotLayout(
	inverted: boolean,
	schmitt = false,
	_toggled: readonly string[] = [],
	version = 1
): IeeeGateLayout {
	if (version >= 2) {
		const base = -1.5 * gridStep,
			tip = -base,
			pin = 2 * gridStep
		const apex = inverted ? tip - 2 * ieeeGateBubbleR : tip
		const viewBox = boxFor(bufHalf, pin, bodyStrokePx / 2)
		const parts = [
			hitRect(viewBox),
			`<path class="fillable" fill="none" stroke-width="${bodyStrokePx}" d="M${base} ${-bufHalf}L${apex} 0 ${base} ${bufHalf}Z"/>`,
			terminal(base, -pin, 0, false),
			terminal(apex, pin, 0, inverted, undefined, apex + ieeeGateBubbleR + bodyStrokePx / 2),
		]
		if (schmitt) parts.push(`<path data-schmitt="true" fill="none" d="${bufferSchmittPath}"/>`)
		return {
			kind: inverted ? "not" : "buffer",
			inputs: 1,
			halfHeight: bufHalf,
			svg: wrapGateStroke(parts),
			viewBox,
			pins: [
				{ name: "in", x: -pin, y: 0 },
				{ name: "out", x: pin, y: 0 },
			],
		}
	}
	const apex = inverted ? notTip : bufferTip
	const outX = inverted ? notOut : bufferTip
	const parts = [
		`<path class="fillable" fill="none" d="M${fmt(bufLeft)} ${fmt(-bufHalf)}L${fmt(apex)} 0 ${fmt(bufLeft)} ${fmt(bufHalf)}Z"/>`,
	]
	if (inverted) {
		parts.push(
			`<circle class="fillable" fill="none" cx="${fmt(notOut - ieeeGateBubbleR)}" cy="0" r="${fmt(ieeeGateBubbleR)}"/>`
		)
	}
	if (schmitt) {
		parts.push(`<path data-schmitt="true" fill="none" d="${bufferSchmittPath}"/>`)
	}
	// The body is not centered on the origin, so a box grown from the farthest coordinate
	// leaves a wide empty margin on the input side.
	const minX = bufLeft
	const maxX = Math.max(outX, apex)
	const viewBox = {
		x: minX - viewBoxPad,
		y: -bufHalf - viewBoxPad,
		w: maxX - minX + 2 * viewBoxPad,
		h: 2 * bufHalf + 2 * viewBoxPad,
	}
	parts.push(hitRect(viewBox))
	return {
		kind: inverted ? "not" : "buffer",
		inputs: 1,
		halfHeight: bufHalf,
		svg: wrapGateStroke(parts),
		pins: [
			{ name: "in", x: bufLeft, y: 0 },
			{ name: "out", x: outX, y: 0 },
		],
		viewBox,
	}
}
