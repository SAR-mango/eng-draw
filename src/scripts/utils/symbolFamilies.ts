/** Picker families: one drawer icon, extra CircuiTikZ identities as properties. Hidden members stay loadable. */
export type FamilyChoice = {
	key: string
	name: string
	tikzName: string
	aliases?: string[]
}

export type SymbolFamily = {
	label: string
	pickerTikz: string
	members: string[]
	searchTerms?: string[]
	variable?: { off: string; on: string }
	choice?: { label: string; id: string; options: FamilyChoice[] }
}

export const symbolFamilies: SymbolFamily[] = [
	{
		label: "Resistor",
		pickerTikz: "american resistor",
		members: ["american resistor", "variable american resistor"],
		searchTerms: ["variable"],
		variable: { off: "american resistor", on: "variable american resistor" },
	},
	{
		label: "Inductor",
		pickerTikz: "american inductor",
		members: ["american inductor", "variable american inductor"],
		searchTerms: ["variable"],
		variable: { off: "american inductor", on: "variable american inductor" },
	},
	{
		label: "Capacitor",
		pickerTikz: "capacitor",
		members: ["capacitor", "variable capacitor"],
		searchTerms: ["variable"],
		variable: { off: "capacitor", on: "variable capacitor" },
	},
	{
		label: "Diode",
		pickerTikz: "empty diode",
		members: ["empty diode", "empty Schottky diode", "empty Zener diode"],
		searchTerms: ["silicon", "zener", "schottky"],
		choice: {
			label: "Type",
			id: "family:diode-type",
			options: [
				{ key: "silicon", name: "Silicon", tikzName: "empty diode" },
				{ key: "zener", name: "Zener", tikzName: "empty Zener diode" },
				{ key: "schottky", name: "Schottky", tikzName: "empty Schottky diode" },
			],
		},
	},
	{
		label: "SPST",
		pickerTikz: "normal open switch",
		members: [
			"switch",
			"closing switch",
			"opening switch",
			"normal open switch",
			"normal closed switch",
			"opening normal closed switch",
			"closing normal closed switch",
			"opening normal open switch",
			"closing normal open switch",
		],
		searchTerms: ["switch", "spst", "nos", "ncs", "open", "closed", "closing", "opening"],
		choice: {
			label: "State",
			id: "family:switch-state",
			options: [
				{
					key: "open",
					name: "Open",
					tikzName: "normal open switch",
					aliases: ["switch", "closing switch", "closing normal open switch", "opening normal open switch"],
				},
				{
					key: "closed",
					name: "Closed",
					tikzName: "normal closed switch",
					aliases: ["opening switch", "closing normal closed switch", "opening normal closed switch"],
				},
			],
		},
	},
	{
		label: "SPDT",
		pickerTikz: "spdt",
		members: [
			"spdt",
			"cute spdt up",
			"cute spdt mid",
			"cute spdt down",
			"cute spdt up arrow",
			"cute spdt mid arrow",
			"cute spdt down arrow",
		],
		searchTerms: ["switch", "spdt", "throw"],
		choice: {
			label: "State",
			id: "family:spdt-state",
			options: [
				{
					key: "upper",
					name: "Upper",
					tikzName: "spdt",
					aliases: ["cute spdt up", "cute spdt mid", "cute spdt up arrow", "cute spdt mid arrow"],
				},
				{
					key: "lower",
					name: "Lower",
					tikzName: "cute spdt down",
					aliases: ["cute spdt down arrow"],
				},
			],
		},
	},
	{
		label: "Antenna",
		pickerTikz: "bareantenna",
		members: ["bareantenna", "bareTXantenna", "bareRXantenna"],
		searchTerms: ["tx", "rx", "sending", "receiving", "waves"],
		choice: {
			label: "Waves",
			id: "family:antenna-waves",
			options: [
				{ key: "none", name: "None", tikzName: "bareantenna" },
				{ key: "sending", name: "Sending", tikzName: "bareTXantenna" },
				{ key: "receiving", name: "Receiving", tikzName: "bareRXantenna" },
			],
		},
	},
	{
		label: "Flip-flop",
		pickerTikz: "flipflop SR",
		members: ["flipflop SR", "flipflop JK", "flipflop D"],
		searchTerms: ["sr", "jk", "d", "ff", "flipflop"],
		choice: {
			label: "Type",
			id: "family:flipflop-type",
			options: [
				{ key: "sr", name: "SR", tikzName: "flipflop SR" },
				{ key: "jk", name: "JK", tikzName: "flipflop JK" },
				{ key: "d", name: "D", tikzName: "flipflop D" },
			],
		},
	},
	{
		label: "Latch",
		pickerTikz: "latch SR",
		members: ["latch SR", "latch JK", "latch"],
		searchTerms: ["sr", "jk", "d", "latch"],
		choice: {
			label: "Type",
			id: "family:latch-type",
			options: [
				{ key: "sr", name: "SR", tikzName: "latch SR" },
				{ key: "jk", name: "JK", tikzName: "latch JK" },
				{ key: "d", name: "D", tikzName: "latch" },
			],
		},
	},
	{
		label: "Junction",
		pickerTikz: "summing junction",
		members: ["summing junction", "multiplying junction"],
		searchTerms: ["summing", "adder", "plus", "times", "mixer", "multiplying", "product"],
		choice: {
			label: "Type",
			id: "family:junction-type",
			options: [
				{ key: "sum", name: "Sum", tikzName: "summing junction" },
				{ key: "multiplication", name: "Multiplication", tikzName: "multiplying junction" },
			],
		},
	},
]

export function familyForTikz(tikzName: string): SymbolFamily | undefined {
	return symbolFamilies.find((family) => family.members.includes(tikzName))
}

export function familyChoiceForTikz(family: SymbolFamily, tikzName: string): FamilyChoice | undefined {
	return family.choice?.options.find((option) => option.tikzName === tikzName || option.aliases?.includes(tikzName))
}

export function familySearchTerms(tikzName: string): string[] {
	const family = familyForTikz(tikzName)
	if (!family || family.pickerTikz !== tikzName) return []
	return [...family.members, ...(family.searchTerms ?? [])]
}
