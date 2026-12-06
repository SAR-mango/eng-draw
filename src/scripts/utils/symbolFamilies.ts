/** Picker families: one drawer icon, extra CircuiTikZ identities as properties. Hidden members stay loadable. */
export type FamilyChoice = {
	key: string
	name: string
	tikzName: string
	aliases?: string[]
}

export type FamilyPair = {
	state: { label: string; id: string; options: { key: string; name: string }[] }
	toggle: { label: string; id: string }
	cell: Record<string, { off: string; on: string }>
	aliases?: Record<string, { state: string; toggle: boolean }>
}

export type SymbolFamily = {
	label: string
	pickerTikz: string
	members: string[]
	searchTerms?: string[]
	variable?: { off: string; on: string }
	choice?: { label: string; id: string; options: FamilyChoice[] }
	pair?: FamilyPair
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
		searchTerms: ["switch", "spst", "nos", "ncs", "open", "closed", "closing", "opening", "arrow"],
		pair: {
			state: {
				label: "State",
				id: "family:switch-state",
				options: [
					{ key: "open", name: "Open" },
					{ key: "closed", name: "Closed" },
				],
			},
			toggle: { label: "Arrow", id: "family:switch-arrow" },
			cell: {
				open: { off: "normal open switch", on: "closing switch" },
				closed: { off: "normal closed switch", on: "opening switch" },
			},
			aliases: {
				"switch": { state: "open", toggle: true },
				"closing normal open switch": { state: "open", toggle: true },
				"closing normal closed switch": { state: "closed", toggle: true },
				"opening normal open switch": { state: "open", toggle: true },
				"opening normal closed switch": { state: "closed", toggle: true },
			},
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
		searchTerms: ["switch", "spdt", "throw", "arrow"],
		pair: {
			state: {
				label: "State",
				id: "family:spdt-state",
				options: [
					{ key: "upper", name: "Upper" },
					{ key: "lower", name: "Lower" },
				],
			},
			toggle: { label: "Arrow", id: "family:spdt-arrow" },
			cell: {
				upper: { off: "spdt", on: "cute spdt up arrow" },
				lower: { off: "cute spdt down", on: "cute spdt down arrow" },
			},
			aliases: {
				"cute spdt up": { state: "upper", toggle: false },
				"cute spdt mid": { state: "upper", toggle: false },
				"cute spdt mid arrow": { state: "upper", toggle: true },
			},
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
]

export function familyForTikz(tikzName: string): SymbolFamily | undefined {
	return symbolFamilies.find((family) => family.members.includes(tikzName))
}

export function familyChoiceForTikz(family: SymbolFamily, tikzName: string): FamilyChoice | undefined {
	return family.choice?.options.find((option) => option.tikzName === tikzName || option.aliases?.includes(tikzName))
}

export function familyPairParse(
	family: SymbolFamily,
	tikzName: string
): { state: string; toggle: boolean } | undefined {
	const pair = family.pair
	if (!pair) return undefined
	const alias = pair.aliases?.[tikzName]
	if (alias) return alias
	for (const [state, cell] of Object.entries(pair.cell)) {
		if (cell.off === tikzName) return { state, toggle: false }
		if (cell.on === tikzName) return { state, toggle: true }
	}
	return { state: pair.state.options[0].key, toggle: false }
}

export function familyPairTikz(family: SymbolFamily, state: string, toggle: boolean): string | undefined {
	const cell = family.pair?.cell[state]
	if (!cell) return undefined
	return toggle ? cell.on : cell.off
}

export function familySearchTerms(tikzName: string): string[] {
	const family = familyForTikz(tikzName)
	if (!family || family.pickerTikz !== tikzName) return []
	return [...family.members, ...(family.searchTerms ?? [])]
}
