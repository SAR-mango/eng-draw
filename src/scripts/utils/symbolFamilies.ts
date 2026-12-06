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
				{ key: "open", name: "Open", tikzName: "normal open switch" },
				{ key: "closed", name: "Closed", tikzName: "normal closed switch" },
				{
					key: "closing",
					name: "Closing",
					tikzName: "closing switch",
					aliases: ["switch", "closing normal open switch", "closing normal closed switch"],
				},
				{
					key: "opening",
					name: "Opening",
					tikzName: "opening switch",
					aliases: ["opening normal open switch", "opening normal closed switch"],
				},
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
