/**
 * Reference prefix for the parts annotation numbers.
 * Null for everything else: gates, the digital buffer, flip-flops, diodes, grounds, and so on.
 * R L C, Q for MOS and BJT, Z impedance, U for the op amp and the analog buffer, V and I for sources.
 */
export function annotationPrefix(tikzName: string): string | null {
	const name = tikzName.toLowerCase()
	if (name === "generic" || name.includes("impedance")) return "Z"
	if (name.includes("resistor") || name.includes("potentiometer")) return "R"
	if (name.includes("capacitor")) return "C"
	if (name.includes("inductor")) return "L"
	if (/nmos|pmos|nfet|pfet|mosfet|(^|[^a-z])mos([^a-z]|$)|npn|pnp|bjt|transistor/.test(name)) return "Q"
	if (name === "buffer" || name === "op amp") return "U"
	if (name.includes("current")) return "I"
	if (name.includes("voltage") || name.includes("battery")) return "V"
	return null
}

export type AnnotationPoint = { x: number; y: number }

/**
 * Reading order used by schematic annotation.
 * Rows: across the top from left to right, then the next row down.
 * Columns: down the left side from top to bottom, then the next column right.
 * Smaller y is higher on the page.
 */
export function readingOrder<T extends AnnotationPoint>(items: T[], mode: "rows" | "columns", tolerance: number): T[] {
	if (mode === "rows") {
		const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x)
		const groups: T[][] = []
		for (const item of sorted) {
			const last = groups.at(-1)
			if (!last || item.y - last[0].y > tolerance) groups.push([item])
			else last.push(item)
		}
		return groups.flatMap((group) => group.sort((a, b) => a.x - b.x))
	}
	const sorted = [...items].sort((a, b) => a.x - b.x || a.y - b.y)
	const groups: T[][] = []
	for (const item of sorted) {
		const last = groups.at(-1)
		if (!last || item.x - last[0].x > tolerance) groups.push([item])
		else last.push(item)
	}
	return groups.flatMap((group) => group.sort((a, b) => a.y - b.y))
}

const prefixLatex: Record<string, string> = {
	y: "y",
	z: "z",
	a: "a",
	f: "f",
	p: "p",
	n: "n",
	u: "\\mu",
	µ: "\\mu",
	μ: "\\mu",
	m: "m",
	k: "k",
	M: "M",
	G: "G",
	T: "T",
}

const unitLatex: Record<string, string> = {
	ohm: "\\Omega",
	ohms: "\\Omega",
	ω: "\\Omega",
	Ω: "\\Omega",
	f: "F",
	farad: "F",
	h: "H",
	henry: "H",
	v: "V",
	volt: "V",
	volts: "V",
	a: "A",
	amp: "A",
	ampere: "A",
	hz: "Hz",
	w: "W",
	watt: "W",
	s: "s",
	sec: "s",
	second: "s",
}

/**
 * Format a number with a metric prefix the way siunitx would: a thin space,
 * then an upright prefix and unit. Returns null when the text is not that kind of value.
 */
export function formatSiunitx(input: string): string | null {
	const text = input.trim()
	if (!text || text.includes("$") || text.includes("\\")) return null
	const match = text.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)[\s]*([a-zA-ZµμΩω]+)?$/)
	if (!match) return null
	const number = match[1]
	const rest = match[2] ?? ""
	if (!rest) return null
	let prefix = ""
	let unit = rest
	if (rest.length > 1 && prefixLatex[rest[0]] && unitLatex[rest.slice(1).toLowerCase()]) {
		prefix = prefixLatex[rest[0]]
		unit = unitLatex[rest.slice(1).toLowerCase()]
	} else if (prefixLatex[rest] && rest.length === 1) {
		prefix = prefixLatex[rest]
		unit = ""
	} else if (unitLatex[rest.toLowerCase()]) {
		unit = unitLatex[rest.toLowerCase()]
	} else {
		return null
	}
	const body = `${prefix}${unit}`
	return `$${number}\\,\\mathrm{${body}}$`
}
