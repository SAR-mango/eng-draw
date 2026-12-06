import { familyForTikz, familySearchTerms } from "./symbolFamilies"

/** Picker policy only: the full symbol database remains available when loading older drawings. */
type CatalogSymbol = { tikzName: string; displayName: string; groupName: string; componentClass: string }

const transistorNames = new Set(["npn", "pnp", "nmos", "pmos"])
const diodeNames = new Set(["empty diode"])
const passiveNames = new Set(["american resistor", "american inductor", "capacitor"])
const switchNames = new Set(["normal open switch", "spdt"])
const rfNames = new Set(["bareantenna", "tline", "tlinestub"])
const rfDisplayNames: Record<string, string> = {
	generic: "Impedance",
	tline: "T-line",
	tlinestub: "Stub",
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

export function symbolInPicker(symbol: CatalogSymbol): boolean {
	if (symbol.groupName === "Amplifiers") return ["op amp", "buffer"].includes(symbol.tikzName)
	if (symbol.groupName === "Instruments") return ["ammeter", "voltmeter"].includes(symbol.tikzName)
	if (symbol.groupName === "Wiring")
		return ["ocirc", "jump crossing", "summing junction", "multiplying junction"].includes(symbol.tikzName)
	if (symbol.groupName === "Grounds and supply voltages")
		return ["sground", "tlground", "cground", "vcc", "vee", "supply-up-flat"].includes(symbol.tikzName)
	if (/european/i.test(`${symbol.tikzName} ${symbol.displayName}`)) return false
	if (symbol.groupName === "Miscellaneous" || symbol.componentClass === "misc") return false
	if (symbol.groupName === "Mechanical" || symbol.componentClass === "mechanicals") return false
	if (["Block diagram", "Tubes"].includes(symbol.groupName)) return false
	if (symbol.tikzName === "circ") return false // Connected terminal is already in the toolbar.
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
		rfDisplayNames[symbol.tikzName] ??
		symbol.displayName
	)
}

export function pickerSearchData(symbol: CatalogSymbol): string[] {
	if (symbol.tikzName === "generic") return ["impedance", "z", "rf"]
	if (symbol.tikzName === "summing junction") return ["summing", "adder", "plus", "junction"]
	if (symbol.tikzName === "multiplying junction") return ["multiplying", "mixer", "times", "product", "junction"]
	return digitalSearchTerms[symbol.tikzName] ?? familySearchTerms(symbol.tikzName)
}

/** Keep everyday electronics together without changing their saved symbol identities. */
export function pickerGroupName(symbol: CatalogSymbol): string {
	if (["Instruments", "Wiring", "Amplifiers", "Switches, buttons and jumpers"].includes(symbol.groupName))
		return "Components"
	if (["Logic gates", "Flipflops"].includes(symbol.groupName)) return "Digital"
	if (symbol.tikzName === "generic") return "RF components"
	if (
		["Transistors", "Diodes", "Sources and generators"].includes(symbol.groupName) ||
		["resistors", "capacitors", "inductors"].includes(symbol.componentClass)
	)
		return "Components"
	return symbol.groupName?.replace(/bipoles/gi, "components") || "Other components"
}
