/** Picker policy only: the full symbol database remains available when loading older drawings. */
type CatalogSymbol = { tikzName: string; displayName: string; groupName: string; componentClass: string }

const transistorNames = new Set(["npn", "pnp", "nmos", "pmos"])
const diodeNames = new Set(["empty diode", "empty Schottky diode", "empty Zener diode"])
const passiveNames = new Set([
	"american resistor",
	"variable american resistor",
	"american inductor",
	"variable american inductor",
	"capacitor",
	"variable capacitor",
])
const sourceNames = new Set([
	"american voltage source",
	"american current source",
	"american controlled voltage source",
	"american controlled current source",
	"sinusoidal voltage source",
	"sinusoidal current source",
	"battery",
])

export function symbolInPicker(symbol: CatalogSymbol): boolean {
	if (symbol.groupName === "Amplifiers") return ["op amp", "buffer"].includes(symbol.tikzName)
	if (symbol.groupName === "Instruments") return ["ammeter", "voltmeter"].includes(symbol.tikzName)
	if (symbol.groupName === "Wiring") return ["ocirc", "jump crossing"].includes(symbol.tikzName)
	if (symbol.groupName === "Grounds and supply voltages")
		return ["sground", "tlground", "cground", "vcc", "vee", "supply-up-flat"].includes(symbol.tikzName)
	if (/european/i.test(`${symbol.tikzName} ${symbol.displayName}`)) return false
	if (symbol.groupName === "Miscellaneous" || symbol.componentClass === "misc") return false
	if (symbol.groupName === "Mechanical" || symbol.componentClass === "mechanicals") return false
	if (["Block diagram", "Tubes"].includes(symbol.groupName)) return false
	if (symbol.tikzName === "circ") return false // Connected terminal is already in the toolbar.
	if (symbol.groupName === "Diodes") return diodeNames.has(symbol.tikzName)
	if (symbol.groupName === "Transistors") return transistorNames.has(symbol.tikzName)
	if (["resistors", "capacitors", "inductors"].includes(symbol.componentClass))
		return passiveNames.has(symbol.tikzName)
	if (symbol.groupName === "Sources and generators") return sourceNames.has(symbol.tikzName)
	return true
}

/** Keep everyday electronics together without changing their saved symbol identities. */
export function pickerGroupName(symbol: CatalogSymbol): string {
	if (["Instruments", "Wiring", "Amplifiers"].includes(symbol.groupName)) return "Components"
	if (["Logic gates", "Flipflops"].includes(symbol.groupName)) return "Digital"
	if (
		["Transistors", "Diodes", "Sources and generators"].includes(symbol.groupName) ||
		["resistors", "capacitors", "inductors"].includes(symbol.componentClass)
	)
		return "Components"
	return symbol.groupName?.replace(/bipoles/gi, "components") || "Other components"
}
