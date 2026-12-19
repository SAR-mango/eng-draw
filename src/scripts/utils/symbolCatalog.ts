import { familyForTikz, familySearchTerms } from "./symbolFamilies"

/** Picker policy only: the full symbol database remains available when loading older drawings. */
type CatalogSymbol = { tikzName: string; displayName: string; groupName: string; componentClass: string }

const transistorNames = new Set(["npn", "pnp", "nmos", "pmos"])
const diodeNames = new Set(["empty diode"])
const passiveNames = new Set(["american resistor", "american potentiometer", "american inductor", "capacitor"])
const switchNames = new Set(["normal open switch", "spdt"])
const rfNames = new Set(["bareantenna", "tline", "tlinestub"])
const displayNames: Record<string, string> = {
	"american potentiometer": "Potentiometer",
	"generic": "Impedance",
	"tline": "Transmission Line",
	"tlinestub": "Stub",
}
const digitalNames = new Set([
	"ieeestd and port",
	"ieeestd or port",
	"ieeestd nand port",
	"ieeestd nor port",
	"ieeestd xor port",
	"ieeestd xnor port",
	"ieeestd buffer port",
	"ieeestd not port",
	"inversion bubble",
	"flipflop SR",
	"latch SR",
])
const digitalDisplayNames: Record<string, string> = {
	"ieeestd and port": "AND",
	"ieeestd or port": "OR",
	"ieeestd nand port": "NAND",
	"ieeestd nor port": "NOR",
	"ieeestd xor port": "XOR",
	"ieeestd xnor port": "XNOR",
	"ieeestd buffer port": "Buffer",
	"ieeestd not port": "NOT",
}
const digitalSearchTerms: Record<string, string[]> = {
	"ieeestd and port": ["and", "ieee", "gate"],
	"ieeestd or port": ["or", "ieee", "gate"],
	"ieeestd nand port": ["nand", "ieee", "gate"],
	"ieeestd nor port": ["nor", "ieee", "gate"],
	"ieeestd xor port": ["xor", "ieee", "gate", "exclusive"],
	"ieeestd xnor port": ["xnor", "ieee", "gate", "exclusive"],
	"ieeestd buffer port": ["buffer", "ieee", "gate"],
	"ieeestd not port": ["not", "inverter", "ieee", "gate"],
}
const sourceNames = new Set([
	"american voltage source",
	"american current source",
	"american controlled voltage source",
	"american controlled current source",
	"sinusoidal voltage source",
	"battery",
])

export function usesShortPins(tikzName: string) {
	const name = familyForTikz(tikzName)?.pickerTikz ?? tikzName
	return sourceNames.has(name) || name === "voltmeter" || name === "ammeter"
}

/** New two-terminal library parts have fixed leads. Transmission lines still span two clicks. */
export function fixedPinPlacement(tikzName: string): "horizontal" | "vertical" | undefined {
	const name = familyForTikz(tikzName)?.pickerTikz ?? tikzName
	if (passiveNames.has(name) || sourceNames.has(name) || name === "generic") return "vertical"
	if (diodeNames.has(name) || ["normal open switch", "voltmeter", "ammeter"].includes(name)) return "horizontal"
}

const supplyNames = new Set(["sground", "tlground", "vcc", "supply-up-flat"])
const wiringNames = new Set(["ocirc", "current arrow", "jump crossing", "ammeter", "voltmeter"])

export const pickerGroupOrder = ["Passive", "Active", "Sources, wiring, and switches", "Digital", "RF"] as const
export type PickerGroupName = (typeof pickerGroupOrder)[number]

const tikzOrder = [
	"american resistor",
	"american inductor",
	"capacitor",
	"american potentiometer",
	"npn",
	"pnp",
	"nmos",
	"pmos",
	"empty diode",
	"buffer",
	"op amp",
	"ieeestd and port",
	"ieeestd or port",
	"ieeestd nand port",
	"ieeestd nor port",
	"ieeestd xor port",
	"ieeestd xnor port",
	"ieeestd buffer port",
	"ieeestd not port",
	"flipflop SR",
	"latch SR",
	"inversion bubble",
	"american voltage source",
	"american current source",
	"american controlled voltage source",
	"american controlled current source",
	"sinusoidal voltage source",
	"battery",
	"sground",
	"tlground",
	"vcc",
	"supply-up-flat",
	"ammeter",
	"voltmeter",
	"ocirc",
	"current arrow",
	"jump crossing",
	"normal open switch",
	"spdt",
	"bareantenna",
	"generic",
	"tline",
	"tlinestub",
]

export function symbolInPicker(symbol: CatalogSymbol): boolean {
	if (symbol.groupName === "Amplifiers") return ["op amp", "buffer"].includes(symbol.tikzName)
	if (symbol.groupName === "Instruments") return ["ammeter", "voltmeter"].includes(symbol.tikzName)
	if (symbol.groupName === "Wiring") return ["ocirc", "current arrow", "jump crossing"].includes(symbol.tikzName)
	if (symbol.groupName === "Grounds and supply voltages") return supplyNames.has(symbol.tikzName)
	if (/european/i.test(`${symbol.tikzName} ${symbol.displayName}`)) return false
	if (symbol.groupName === "Miscellaneous" || symbol.componentClass === "misc") return false
	if (symbol.groupName === "Mechanical" || symbol.componentClass === "mechanicals") return false
	if (["Block diagram", "Tubes"].includes(symbol.groupName)) return false
	if (symbol.tikzName === "circ") return false // Connected terminal is already in the toolbar.
	if (symbol.tikzName === "summing junction" || symbol.tikzName === "multiplying junction") return false // Junction is already in the toolbar.
	if (symbol.groupName === "Switches, buttons and jumpers") return switchNames.has(symbol.tikzName)
	if (symbol.groupName === "Diodes") return diodeNames.has(symbol.tikzName)
	if (symbol.groupName === "Transistors") return transistorNames.has(symbol.tikzName)
	if (["resistors", "capacitors", "inductors"].includes(symbol.componentClass))
		return passiveNames.has(symbol.tikzName) || symbol.tikzName === "generic"
	if (symbol.groupName === "Sources and generators") return sourceNames.has(symbol.tikzName)
	if (symbol.groupName === "RF components") return rfNames.has(symbol.tikzName)
	if (["Logic gates", "Flipflops"].includes(symbol.groupName)) return digitalNames.has(symbol.tikzName)
	if (symbol.tikzName === "generic") return true
	return true
}

export function pickerDisplayName(symbol: CatalogSymbol): string {
	return (
		familyForTikz(symbol.tikzName)?.label ??
		digitalDisplayNames[symbol.tikzName] ??
		displayNames[symbol.tikzName] ??
		symbol.displayName
	)
}

export function pickerSearchData(symbol: CatalogSymbol): string[] {
	if (symbol.tikzName === "generic") return ["impedance", "z", "rf"]
	return digitalSearchTerms[symbol.tikzName] ?? familySearchTerms(symbol.tikzName)
}

export function pickerGroupId(name: string): string {
	return name.replace(/[^\d\w]+/gi, "-").replace(/^-+|-+$/g, "")
}

/** Toolbar menu sections. Saved CircuiTikZ identities stay unchanged. */
export function pickerGroupName(symbol: CatalogSymbol): PickerGroupName | string {
	if (digitalNames.has(symbol.tikzName) || ["Logic gates", "Flipflops"].includes(symbol.groupName)) return "Digital"
	if (symbol.tikzName === "generic" || rfNames.has(symbol.tikzName) || symbol.groupName === "RF components")
		return "RF"
	if (
		transistorNames.has(symbol.tikzName) ||
		diodeNames.has(symbol.tikzName) ||
		["op amp", "buffer"].includes(symbol.tikzName) ||
		["Transistors", "Diodes", "Amplifiers"].includes(symbol.groupName)
	)
		return "Active"
	if (passiveNames.has(symbol.tikzName)) return "Passive"
	if (["resistors", "capacitors", "inductors"].includes(symbol.componentClass) && symbol.tikzName !== "generic")
		return "Passive"
	if (
		sourceNames.has(symbol.tikzName) ||
		supplyNames.has(symbol.tikzName) ||
		wiringNames.has(symbol.tikzName) ||
		switchNames.has(symbol.tikzName) ||
		[
			"Instruments",
			"Wiring",
			"Grounds and supply voltages",
			"Sources and generators",
			"Switches, buttons and jumpers",
		].includes(symbol.groupName)
	)
		return "Sources, wiring, and switches"
	return "Sources, wiring, and switches"
}

/** Rows within each flyout, in catalog order. */
export function pickerSymbolRow(name: string): number {
	if (supplyNames.has(name) || name === "op amp" || name === "buffer") return 1
	if (["flipflop SR", "latch SR", "inversion bubble"].includes(name)) return 1
	if (wiringNames.has(name)) return 2
	if (switchNames.has(name)) return 3
	return 0
}

export function pickerSymbolOrder(tikzName: string): number {
	const index = tikzOrder.indexOf(tikzName)
	return index < 0 ? tikzOrder.length : index
}
