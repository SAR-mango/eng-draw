/**
 * The property editor (the tune icon after Redo) lists the properties of the components in the drawing, or
 * in the selection, by what they set: stroke color, stroke width, fill color, text color, and so on. This module names
 * them and groups their values. Pure functions only, so test/propertyCatalog.test.ts runs them under Node.
 *
 * A property of a component is matched by its id (the same ids the multiple-selection form uses). Several ids can be
 * one entry: the text color of a rectangle or ellipse, the label color of a wire, and the label color of a symbol are
 * all Text color. Entries that set the same attribute in different parts (stroke color, fill color, text color) also
 * get a top item for all of them (Color), with each one under it.
 */

/** Preset swatches of the color rows (ColorProperty). Black, white, gray, and yellow stay as they are. */
export const colorPresets: { hex: string; name: string }[] = [
	{ hex: "#000000", name: "Black" },
	{ hex: "#ffffff", name: "White" },
	{ hex: "#c8102e", name: "Red" },
	{ hex: "#fff700", name: "Yellow" },
	{ hex: "#f6a400", name: "Orange" },
	{ hex: "#22b84a", name: "Green" },
	{ hex: "#ff5ba8", name: "Pink" },
	{ hex: "#a44ee0", name: "Purple" },
	{ hex: "#b4b4b4", name: "Gray" },
]

export type PropertyDefinition = {
	/** the key the editor lists the property by */
	key: string
	name: string
	/** what an empty value means (an unchecked color box): the theme color, or no fill */
	emptyName?: string
	/** names for option keys, for options drawn as icons in the pane */
	valueNames?: Record<string, string>
	/** what it sets, the same for the entries of one top item (for example "color"), and that item's name */
	attribute?: string
	groupName?: string
}

/** In list order. Ids that are not here are listed after these, by name, as "<section>: <caption>". */
const color = { attribute: "color", groupName: "Color" }
const opacity = { attribute: "opacity", groupName: "Opacity" }
const arrowhead = { attribute: "arrowhead", groupName: "Arrowheads" }
const pole = { attribute: "pole", groupName: "Endpoint markers" }
const catalog: { ids: string[]; definition: PropertyDefinition }[] = [
	{
		ids: ["stroke:color"],
		definition: { key: "stroke:color", name: "Stroke color", emptyName: "Default", ...color },
	},
	{ ids: ["stroke:width"], definition: { key: "stroke:width", name: "Stroke width" } },
	{ ids: ["stroke:style"], definition: { key: "stroke:style", name: "Stroke style" } },
	{ ids: ["stroke:opacity"], definition: { key: "stroke:opacity", name: "Stroke opacity", ...opacity } },
	{ ids: ["fill:color"], definition: { key: "fill:color", name: "Fill color", emptyName: "No fill", ...color } },
	{ ids: ["fill:opacity"], definition: { key: "fill:opacity", name: "Fill opacity", ...opacity } },
	{
		ids: ["text:color", "wire:label_color", "label:color"],
		definition: { key: "text:color", name: "Text color", emptyName: "Default", ...color },
	},
	{ ids: ["text:fontfamily"], definition: { key: "text:fontfamily", name: "Font" } },
	{ ids: ["text:fontsize"], definition: { key: "text:fontsize", name: "Font size" } },
	{
		ids: ["text:align"],
		definition: {
			key: "text:align",
			name: "Text alignment",
			valueNames: { LEFT: "Left", CENTER: "Center", RIGHT: "Right", JUSTIFY: "Justified" },
		},
	},
	{
		ids: ["text:justify"],
		definition: {
			key: "text:justify",
			name: "Text vertical alignment",
			valueNames: { START: "Top", CENTER: "Middle", END: "Bottom" },
		},
	},
	{ ids: ["text:innersep"], definition: { key: "text:innersep", name: "Text inner sep" } },
	{ ids: ["wire:vertical_label"], definition: { key: "wire:vertical_label", name: "Label orientation" } },
	{ ids: ["curve:start"], definition: { key: "curve:start", name: "Arrowhead, curve start", ...arrowhead } },
	{ ids: ["curve:end"], definition: { key: "curve:end", name: "Arrowhead, curve end", ...arrowhead } },
	{ ids: ["arrows:first"], definition: { key: "arrows:first", name: "Arrowhead, left or lower end", ...arrowhead } },
	{
		ids: ["arrows:second"],
		definition: { key: "arrows:second", name: "Arrowhead, right or upper end", ...arrowhead },
	},
	{
		ids: ["options:poles_start"],
		definition: { key: "options:poles_start", name: "Endpoint marker, start", ...pole },
	},
	{ ids: ["options:poles_end"], definition: { key: "options:poles_end", name: "Endpoint marker, end", ...pole } },
	{ ids: ["manipulation:scale"], definition: { key: "manipulation:scale", name: "Symbol scale" } },
	{ ids: ["annotation:enabled"], definition: { key: "annotation:enabled", name: "Auto number" } },
	{ ids: ["options:junction-corners"], definition: { key: "options:junction-corners", name: "Junction signs" } },
	{ ids: ["options:gate-inputs"], definition: { key: "options:gate-inputs", name: "Gate inputs" } },
	{ ids: ["options:power-pins"], definition: { key: "options:power-pins", name: "Power pins" } },
	{ ids: ["family:variable"], definition: { key: "family:variable", name: "Variable" } },
	{ ids: ["family:flipflop-type"], definition: { key: "family:flipflop-type", name: "Flip-flop type" } },
	{ ids: ["family:latch-type"], definition: { key: "family:latch-type", name: "Latch type" } },
	{ ids: ["family:diode-type"], definition: { key: "family:diode-type", name: "Diode type" } },
	{ ids: ["family:junction-type"], definition: { key: "family:junction-type", name: "Junction type" } },
	{ ids: ["family:switch-state"], definition: { key: "family:switch-state", name: "Switch state" } },
	{ ids: ["annotation:single"], definition: { key: "annotation:single", name: "Label" } },
	{ ids: ["annotation:label1"], definition: { key: "annotation:label1", name: "Label 1" } },
	{ ids: ["annotation:label2"], definition: { key: "annotation:label2", name: "Label 2" } },
	{ ids: ["annotation:label"], definition: { key: "annotation:label", name: "Annotation" } },
	{ ids: ["annotation:value"], definition: { key: "annotation:value", name: "Value" } },
]

const byId = new Map<string, { order: number; definition: PropertyDefinition }>()
catalog.forEach((entry, order) => {
	for (const id of entry.ids) {
		byId.set(id, { order, definition: entry.definition })
	}
})

/**
 * Properties the editor leaves out: the text of a component and of its labels (content rather than a setting) and
 * symbol-specific option lists whose available choices differ between symbols.
 */
export function isExcludedId(id: string): boolean {
	if (id === "annotation:label" || id === "annotation:value") return false
	return (
		!id ||
		id == "text:area" ||
		id == "wire:label" ||
		id.endsWith(":label") ||
		id.endsWith(":header") ||
		id.endsWith("_header") ||
		id.startsWith("info:") ||
		id.startsWith("options:enum_")
	)
}

/** Stands for the segment labels of a wire in contentIdFor (they have no property of their own). */
export const wireLabelsId = "wire:segment labels"

/**
 * The text a property is a setting of: a text color, font size, or alignment counts only for a shape that has text, a
 * label setting only for a component with that label, and the label color of a wire only for a wire with a label.
 * Null when the property counts for every component that has it.
 */
export function contentIdFor(id: string): string | null {
	if (id == "wire:label_color" || id == "wire:vertical_label") {
		return wireLabelsId
	}
	if (id.startsWith("text:") && id != "text:placeholder") {
		return "text:area"
	}
	for (const family of ["label", "voltage", "current"]) {
		if (id.startsWith(family + ":")) {
			return family + ":label"
		}
	}
	return null
}

/** The entry of a property id; `header` and `caption` (the section and the row it shows under in the pane) name others. */
export function definitionFor(id: string, header: string, caption: string): PropertyDefinition {
	const known = byId.get(id)
	if (known) {
		return known.definition
	}
	const label = stripTags(caption).trim() || id
	const section = stripTags(header).trim()
	// the same caption in several sections (Distance of the voltage and of the current label) can share a top item
	return {
		key: id,
		name: section ? section + ": " + label : label,
		attribute: "caption:" + label.toLowerCase(),
		groupName: label,
	}
}

/** The key of a top item, from the attribute its entries set. */
export function groupKey(attribute: string): string {
	return "group:" + attribute
}

/**
 * The items of the property list with their top items: the entries whose `keyOf` matches (two or more of them) get a
 * top item where the first of them would be, made by `group`, with each of them after it as its sub-items; the other
 * items keep their order. `keyOf` returns null for an item that never shares a top item.
 */
export function withGroups<T>(
	items: T[],
	keyOf: (item: T) => string | null,
	group: (members: T[]) => T
): { item: T; sub: boolean }[] {
	const members = new Map<string, T[]>()
	for (const item of items) {
		const key = keyOf(item)
		if (key != null) {
			members.set(key, [...(members.get(key) ?? []), item])
		}
	}
	const list: { item: T; sub: boolean }[] = []
	for (const item of items) {
		const key = keyOf(item)
		const shared = key != null ? members.get(key) : null
		if (!shared || shared.length < 2) {
			list.push({ item, sub: false })
		} else if (shared[0] === item) {
			list.push({ item: group(shared), sub: false }, ...shared.map((member) => ({ item: member, sub: true })))
		}
	}
	return list
}

/** Sort key of an entry: the catalog order, then by name. */
export function compareDefinitions(a: PropertyDefinition, b: PropertyDefinition): number {
	const orderA = byId.get(a.key)?.order ?? catalog.length
	const orderB = byId.get(b.key)?.order ?? catalog.length
	return orderA - orderB || a.name.localeCompare(b.name)
}

function stripTags(text: string): string {
	return (text ?? "").replace(/<[^>]*>/g, "")
}

/** A number as the editor shows it: at most three decimals, without trailing zeros. */
export function formatNumber(value: number): string {
	if (!Number.isFinite(value)) {
		return "—"
	}
	return String(Math.round(value * 1000) / 1000)
}

/** The name of a color: the preset name, else its hex code; `emptyName` for no color (null). */
export function colorName(hex: string | null, emptyName = "Default"): string {
	if (hex == null) {
		return emptyName
	}
	const lower = hex.toLowerCase()
	return colorPresets.find((preset) => preset.hex == lower)?.name ?? lower
}

export type TypeCount = { type: string; count: number }

/** How many times each type occurs, most first, then by name. */
export function countTypes(types: string[]): TypeCount[] {
	const counts = new Map<string, number>()
	for (const type of types) {
		counts.set(type, (counts.get(type) ?? 0) + 1)
	}
	return [...counts.entries()]
		.map(([type, count]) => ({ type, count }))
		.sort((a, b) => b.count - a.count || a.type.localeCompare(b.type))
}

/** "Wire 8 · Rectangle 4" */
export function typeSummary(counts: TypeCount[]): string {
	return counts.map(({ type, count }) => type + " " + count).join(" · ")
}

export function countText(count: number, noun: string): string {
	return count + " " + noun + (count == 1 ? "" : "s")
}

/**
 * The types a change applies to: the checked types that the property has in scope, or every type it has when none of
 * them is checked.
 */
export function activeTypes(checked: Set<string>, available: string[]): Set<string> {
	const present = available.filter((type) => checked.has(type))
	return new Set(present.length ? present : available)
}

/** Items in groups of equal value, in the order each value first occurs. */
export function groupByValue<T>(items: T[], same: (a: T, b: T) => boolean): T[][] {
	const groups: T[][] = []
	for (const item of items) {
		const group = groups.find((members) => same(members[0], item))
		if (group) {
			group.push(item)
		} else {
			groups.push([item])
		}
	}
	return groups
}
