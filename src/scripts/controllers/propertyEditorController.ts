import {
	BooleanProperty,
	ChoiceProperty,
	CircuitComponent,
	ColorProperty,
	CornerSignsProperty,
	EditableProperty,
	GroupComponent,
	MainController,
	PropertyCategories,
	PropertyController,
	RadioButtonProperty,
	SectionHeaderProperty,
	SelectionController,
	SliderProperty,
	TextAreaProperty,
	Undo,
	WireComponent,
} from "../internal"
import {
	PropertyDefinition,
	TypeCount,
	activeTypes,
	colorName,
	compareDefinitions,
	contentIdFor,
	countText,
	countTypes,
	definitionFor,
	formatNumber,
	groupByValue,
	groupKey,
	isExcludedId,
	typeSummary,
	wireLabelsId,
	withGroups,
} from "../utils/propertyCatalog"

/** One property of one component, within the scope of the editor; `definition`: the list item it belongs to. */
type Entry = {
	component: CircuitComponent
	type: string
	property: EditableProperty<any>
	definition: PropertyDefinition
}
/** Every entry of one property of the catalog (for example Stroke width) within the scope. */
type Found = { definition: PropertyDefinition; entries: Entry[] }

/** The kinds of property whose values the editor groups and sets. Ordinary text is left out; annotation text is not. */
function isValueProperty(property: EditableProperty<any>) {
	if (
		property instanceof TextAreaProperty &&
		(property.id === "annotation:label" || property.id === "annotation:value")
	) {
		return true
	}
	return (
		property instanceof ColorProperty ||
		property instanceof SliderProperty ||
		property instanceof ChoiceProperty ||
		property instanceof RadioButtonProperty ||
		property instanceof BooleanProperty ||
		property instanceof CornerSignsProperty
	)
}

/** Whether a setting counts for this component: a text or label setting only while that text or label exists. */
function applies(component: CircuitComponent, id: string): boolean {
	const content = contentIdFor(id)
	if (!content) {
		return true
	}
	if (content == wireLabelsId) {
		return component instanceof WireComponent && component.hasLabels
	}
	for (const list of component.properties.values()) {
		const property = list.find((candidate) => candidate.id == content)
		if (property) {
			return String(property.value ?? "").trim() !== ""
		}
	}
	return false
}

function element(tag: string, attributes: Record<string, any> = {}, children: (Node | string)[] = []) {
	const node = document.createElement(tag)
	for (const [name, value] of Object.entries(attributes)) {
		if (value == null || value === false) {
			continue
		}
		if (name.startsWith("on")) {
			node.addEventListener(name.slice(2).toLowerCase(), value)
		} else {
			node.setAttribute(name, value === true ? "" : String(value))
		}
	}
	node.append(...children.filter((child) => child !== ""))
	return node
}

/**
 * The property editor: the tune icon after Redo shows it in the right pane in place of the properties of the
 * selection, until the icon is clicked again or Close is pressed. It lists every property of the components in the
 * drawing, or in the selection when something is selected (the components inside groups count one by one). For the
 * chosen property it lists the component types that have it, to limit a change to some of them, and every value it
 * has in those types. Each value has its own control: a change there applies to every listed component with that
 * value, as one undo step. With several values, a last row sets all of them at once.
 */
export class PropertyEditorController {
	private static _instance: PropertyEditorController
	public static get instance(): PropertyEditorController {
		if (!PropertyEditorController._instance) {
			PropertyEditorController._instance = new PropertyEditorController()
		}
		return PropertyEditorController._instance
	}

	private button: HTMLElement
	private open = false
	/** the key of the chosen property, kept while the scope changes */
	private chosenKey: string | null = null
	/** the checked component types; none checked means every type */
	private checkedTypes = new Set<string>()
	/** a press in the editor: a new render waits until it is released, so the click still lands on its control */
	private pressing = false
	private renderWaiting = false
	private editorCount = 0

	private constructor() {
		this.button = document.getElementById("propertyEditorButton")
		this.button.addEventListener("click", () => this.toggle())
		// an edit here, an undo, a redo, or any other change of the drawing
		Undo.addChangeListener(() => this.requestRender())
		window.addEventListener(
			"pointerup",
			() => {
				if (!this.pressing) {
					return
				}
				// after the click that ends this press
				window.setTimeout(() => {
					this.pressing = false
					if (this.renderWaiting) {
						this.renderWaiting = false
						this.requestRender()
					}
				}, 0)
			},
			{ capture: true }
		)
	}

	public get isOpen(): boolean {
		return this.open
	}

	public toggle(open = !this.open) {
		this.open = open
		// no bar under the icon (the user asked 2026-11-17); the pane title says the editor is open
		this.button.setAttribute("aria-pressed", open ? "true" : "false")
		PropertyController.instance.update()
	}

	private requestRender() {
		if (!this.open) {
			return
		}
		if (this.pressing) {
			this.renderWaiting = true
			return
		}
		PropertyController.instance.update()
	}

	/** The components the editor lists: the selection, else the drawing; groups by their components. */
	private scope() {
		const selected = SelectionController.instance.currentlySelectedComponents
		const roots = selected.length ? selected : MainController.instance.circuitComponents
		// Annotation text is a rectangle. In the drawing-wide list its empty fill and zero stroke
		// showed up as extra fill rows, and "all" could paint or clear real shapes.
		const expand = (component: CircuitComponent): CircuitComponent[] => {
			if (!(component instanceof GroupComponent)) return component.isPlaced ? [component] : []
			const members = component.groupedComponents.flatMap(expand)
			return component.templateName && component.isPlaced ? [component, ...members] : members
		}
		const leaves = roots.flatMap(expand)
		return {
			selection: selected.length > 0,
			components: selected.length > 0 ? leaves : leaves.filter((component) => !component.annotationRole),
		}
	}

	/** Every listed property of the components, by catalog entry, in list order. */
	private collect(components: CircuitComponent[]): Found[] {
		const found = new Map<string, Found>()
		for (const component of components) {
			const owner = component.parentGroup?.templateName ? component.parentGroup : component
			const type = owner.typeName
			for (const category of Object.values(PropertyCategories)) {
				if (typeof category !== "number") {
					continue
				}
				if (category === PropertyCategories.text && component.parentGroup?.templateName) continue
				let header = ""
				for (const property of component.properties.get(category) ?? []) {
					if (property instanceof SectionHeaderProperty) {
						header = property.value ?? ""
						continue
					}
					if (
						!isValueProperty(property) ||
						property.hidden ||
						isExcludedId(property.id) ||
						!applies(component, property.id)
					) {
						continue
					}
					const definition = definitionFor(property.id, header, property.caption)
					if (!found.has(definition.key)) {
						found.set(definition.key, { definition, entries: [] })
					}
					found.get(definition.key).entries.push({ component: owner, type, property, definition })
				}
			}
		}
		return [...found.values()].sort((a, b) => compareDefinitions(a.definition, b.definition))
	}

	/** Called by PropertyController.update while the editor is open; draws it into the pane. */
	public render(container: HTMLElement) {
		const { selection, components } = this.scope()
		const all = this.collect(components)
		const root = element("div", {
			class: "property-editor",
			onPointerdown: () => {
				this.pressing = true
			},
		})
		container.append(root)

		// Labels and counts in the style of a form; the explanations are in tooltips.
		root.append(
			element("div", { class: "pe-head" }, [
				element("dl", { class: "pe-facts" }, [
					element("dt", {}, ["Scope"]),
					element(
						"dd",
						{
							class: "pe-scope",
							title:
								selection ?
									"Select nothing to list the whole drawing"
								:	"Select components to list only those",
						},
						[
							(selection ? "Selection" : "Drawing") +
								" · " +
								countText(components.filter((c) => !c.parentGroup?.templateName).length, "component"),
						]
					),
				]),
				element(
					"button",
					{ type: "button", class: "btn btn-primary btn-sm", onClick: () => this.toggle(false) },
					["Close"]
				),
			])
		)
		if (components.length == 0) {
			root.append(element("p", { class: "pe-empty" }, ["No components"]))
			return
		}
		if (all.length == 0) {
			root.append(element("p", { class: "pe-empty" }, ["No properties"]))
			return
		}

		// A top item for each attribute that several entries set (Color: stroke, fill, text color; Opacity: stroke,
		// fill opacity; ...), with those entries under it.
		const list = withGroups(
			all,
			(found) => this.attributeKey(found),
			(members): Found => ({
				definition: { key: groupKey(members[0].definition.attribute), name: members[0].definition.groupName },
				entries: members.flatMap((found) => found.entries),
			})
		)
		const chosen = list.find(({ item }) => item.definition.key == this.chosenKey)?.item ?? list[0].item
		this.chosenKey = chosen.definition.key
		const grouped = chosen.definition.key.startsWith("group:")

		// the property
		const select = element(
			"select",
			{
				class: "form-select",
				id: "propertyEditorProperty",
				onChange: (ev: Event) => {
					this.chosenKey = (ev.currentTarget as HTMLSelectElement).value
					PropertyController.instance.update()
				},
			},
			list.map(({ item, sub }) =>
				element(
					"option",
					{ value: item.definition.key, selected: item === chosen, class: sub ? "pe-sub" : null },
					[
						// an em space before a sub-item: select lists show no other indent
						(sub ? "\u2003" : "") + item.definition.name + " (" + this.componentCount(item.entries) + ")",
					]
				)
			)
		)
		root.append(
			element("label", { class: "form-label pe-label", for: "propertyEditorProperty" }, ["Property"]),
			select
		)

		// the component types that have it, and how many components of each
		const typeCounts = countTypes(
			[...new Set(chosen.entries.map((entry) => entry.component))].map((c) => c.typeName)
		)
		const types = activeTypes(
			this.checkedTypes,
			typeCounts.map(({ type }) => type)
		)
		const limited = typeCounts.some(({ type }) => this.checkedTypes.has(type))
		root.append(
			element("div", { class: "form-label pe-label", id: "propertyEditorTypesLabel" }, [
				"Component types",
				element(
					"span",
					{ class: "pe-label-note", title: "Check types to limit the values, and the changes, to them" },
					[limited ? types.size + " of " + typeCounts.length : "All"]
				),
			])
		)
		root.append(
			element(
				"div",
				{ "class": "pe-types", "role": "group", "aria-labelledby": "propertyEditorTypesLabel" },
				typeCounts.flatMap(({ type, count }, index) => {
					const id = "propertyEditorType" + index
					return [
						element("input", {
							type: "checkbox",
							class: "btn-check",
							id,
							autocomplete: "off",
							checked: this.checkedTypes.has(type),
							onChange: (ev: Event) => {
								if ((ev.currentTarget as HTMLInputElement).checked) {
									this.checkedTypes.add(type)
								} else {
									this.checkedTypes.delete(type)
								}
								PropertyController.instance.update()
							},
						}),
						element("label", { class: "btn btn-outline-secondary btn-sm", for: id }, [
							type + " ",
							element("span", { class: "pe-type-count" }, [String(count)]),
						]),
					]
				})
			)
		)

		// its values in those types
		const entries = chosen.entries.filter((entry) => types.has(entry.type))
		// An empty color means different things (the theme color for a stroke, no fill for a fill), so under Color
		// each property's empty value has a row of its own.
		const groups = groupByValue(
			entries,
			(a, b) =>
				a.property.constructor === b.property.constructor &&
				a.property.eq(a.property.value, b.property.value) &&
				(a.property.value != null || a.definition.key == b.definition.key)
		)
		if (chosen.entries[0].property instanceof SliderProperty) {
			groups.sort((a, b) => a[0].property.value.value - b[0].property.value.value)
		} else {
			groups.sort((a, b) => this.componentCount(b) - this.componentCount(a))
		}
		root.append(
			element("div", { class: "form-label pe-label" }, [
				"Values",
				element(
					"span",
					{ class: "pe-label-note", title: "Each change applies to every listed component with that value" },
					[String(groups.length)]
				),
			])
		)
		const values = element("div", { class: "pe-values" })
		root.append(values)
		for (const group of groups) {
			values.append(this.valueRow(group, grouped))
		}
		if (groups.length > 1) {
			values.append(this.allRow(entries, grouped))
		}
	}

	/**
	 * Entries share a top item when they set the same attribute with the same kind of control, and for choices the
	 * same options, so one control can set all of them. Null: an entry with an attribute of its own.
	 */
	private attributeKey(found: Found): string | null {
		const attribute = found.definition.attribute
		if (!attribute) {
			return null
		}
		const property = found.entries[0].property
		const options =
			property instanceof ChoiceProperty ? property.entries.map((entry) => entry.key)
			: property instanceof RadioButtonProperty ? property.options.map((option) => option.key)
			: []
		// by instanceof: the bundle's minifier may rename classes
		const kind =
			property instanceof ColorProperty ? "color"
			: property instanceof SliderProperty ? "number"
			: property instanceof ChoiceProperty ? "choice"
			: property instanceof RadioButtonProperty ? "radio"
			: property instanceof TextAreaProperty ? "text"
			: "switch"
		return [attribute, kind, ...options].join("\n")
	}

	private componentCount(entries: Entry[]) {
		return new Set(entries.map((entry) => entry.component)).size
	}

	/** "Wire 3 · Line 1", each name with its count kept on one line */
	private summary(counts: TypeCount[]): Node[] {
		return counts.flatMap(({ type, count }, index) => [
			...(index ? [document.createTextNode(" · ")] : []),
			element("span", { class: "pe-item" }, [typeSummary([{ type, count }])]),
		])
	}

	private typeLine(entries: Entry[]) {
		const components = [...new Set(entries.map((entry) => entry.component))]
		return this.summary(countTypes(components.map((c) => c.typeName)))
	}

	/** Under a top item: which entries have the value, by components, for example "Stroke color 10 · Text color 4". */
	private kindLine(entries: Entry[]) {
		const byKind = new Map<string, Set<CircuitComponent>>()
		for (const entry of entries) {
			if (!byKind.has(entry.definition.name)) {
				byKind.set(entry.definition.name, new Set())
			}
			byKind.get(entry.definition.name).add(entry.component)
		}
		return this.summary(
			[...byKind]
				.map(([type, components]) => ({ type, count: components.size }))
				.sort((a, b) => b.count - a.count || a.type.localeCompare(b.type))
		)
	}

	/** The value, the number of components that have it, their types, and under a top item the entries that have it. */
	private valueHead(label: Node[], entries: Entry[], grouped: boolean) {
		const count = this.componentCount(entries)
		return element("div", { class: "pe-value-head" }, [
			...label,
			element("span", { class: "pe-value-total", title: countText(count, "component") }, [String(count)]),
			element("span", { class: "pe-value-count" }, this.typeLine(entries)),
			grouped ? element("span", { class: "pe-value-count pe-value-kinds" }, this.kindLine(entries)) : "",
		])
	}

	private valueRow(entries: Entry[], grouped: boolean) {
		return element("div", { class: "pe-value" }, [
			this.valueHead(this.valueLabel(entries[0].definition, entries[0].property, grouped), entries, grouped),
			this.editor(entries, true).getHTMLElement(),
		])
	}

	private allRow(entries: Entry[], grouped: boolean) {
		return element("div", { class: "pe-value pe-value-all" }, [
			this.valueHead([element("span", { class: "pe-value-name" }, ["All values"])], entries, grouped),
			this.editor(entries, false).getHTMLElement(),
		])
	}

	/**
	 * The swatch or icon and the name of a value. `grouped` (under Color): an empty color is named with its property,
	 * for example "No fill (fill color)".
	 */
	private valueLabel(definition: PropertyDefinition, property: EditableProperty<any>, grouped = false): Node[] {
		const value = property.value
		if (property instanceof ColorProperty) {
			const hex = value ? value.toHex() : null
			const swatch = element("span", {
				"class": "pe-swatch" + (hex ? "" : " pe-swatch-empty"),
				"aria-hidden": "true",
			})
			if (hex) {
				swatch.style.backgroundColor = hex
			}
			const name =
				colorName(hex, definition.emptyName) +
				(!hex && grouped ? " (" + definition.name.toLowerCase() + ")" : "")
			return [swatch, element("span", { class: "pe-value-name" }, [name])]
		}
		if (property instanceof SliderProperty) {
			return [element("span", { class: "pe-value-name" }, [formatNumber(value.value) + (value.unit ?? "")])]
		}
		if (property instanceof RadioButtonProperty) {
			const name =
				definition.valueNames?.[value?.key] ?? (value?.isMaterialSymbol ? value.key.toLowerCase() : value?.name)
			const icon =
				value?.isMaterialSymbol ?
					[
						element("span", { "class": "material-symbols-outlined pe-icon", "aria-hidden": "true" }, [
							value.name,
						]),
					]
				:	[]
			return [...icon, element("span", { class: "pe-value-name" }, [name ?? "—"])]
		}
		if (property instanceof ChoiceProperty) {
			return [element("span", { class: "pe-value-name" }, [value?.name ?? "—"])]
		}
		if (property instanceof CornerSignsProperty) {
			const signs = Object.entries(property.value)
				.filter(([, sign]) => sign)
				.map(([corner, sign]) => corner.toUpperCase() + " " + sign)
			return [element("span", { class: "pe-value-name" }, [signs.join(", ") || "No signs"])]
		}
		if (property instanceof TextAreaProperty) {
			const text = String(value ?? "").trim()
			const shown =
				text ?
					text.length > 48 ?
						text.slice(0, 45) + "…"
					:	text
				:	"Empty"
			return [element("span", { class: "pe-value-name" }, [shown])]
		}
		return [
			element("span", { class: "pe-value-name" }, [
				value == null ? "Mixed"
				: value ? "On"
				: "Off",
			]),
		]
	}

	/**
	 * The control of a value row: the same control as in the pane, captioned "Set to", that sets every property of
	 * `entries`. `same`: they all have one value, which it starts from; else it starts empty (the All values row).
	 */
	private editor(entries: Entry[], same: boolean): EditableProperty<any> {
		const properties = entries.map((entry) => entry.property)
		const first = properties[0]
		let editor: EditableProperty<any>
		if (first instanceof ColorProperty) {
			const nullable = properties.every((property) => (property as ColorProperty).isNullable)
			editor = new ColorProperty("Set to", same ? first.value : null, nullable, "", first.id)
			editor.addChangeListener((ev) => {
				for (const property of properties) {
					property.updateValue(ev.value, true, true)
				}
			})
		} else if (first instanceof BooleanProperty) {
			editor = new BooleanProperty("Set to", same ? first.value : null, false, "", first.id)
			editor.addChangeListener((ev) => {
				for (const property of properties) {
					property.updateValue(ev.value, true, true)
				}
			})
		} else if (first instanceof RadioButtonProperty) {
			// its buttons take their element ids and group name from the id, so each row needs an id of its own
			editor = new RadioButtonProperty(
				"Set to",
				first.options,
				same ? first.value : null,
				"",
				first.id + "-editor" + this.editorCount++
			)
			editor.addChangeListener((ev) => {
				for (const property of properties) {
					property.updateValue(ev.value, true, true)
				}
			})
		} else if (first instanceof CornerSignsProperty) {
			editor = first.getMultiEditVersion(properties as CornerSignsProperty[])
		} else if (first instanceof TextAreaProperty) {
			editor = first.getMultiEditVersion(properties as TextAreaProperty[])
		} else {
			editor = first.getMultiEditVersion(properties)
			;(editor as SliderProperty | ChoiceProperty<any>).setLabel("Set to")
		}
		editor.addChangeListener(() => this.updateGroups(entries))
		return editor
	}

	/** A group's box follows the components in it. */
	private updateGroups(entries: Entry[]) {
		const groups = new Set<GroupComponent>()
		for (const entry of entries) {
			for (let group = entry.component.parentGroup; group; group = group.parentGroup) {
				groups.add(group)
			}
		}
		// inner groups first
		const depth = (group: GroupComponent) => {
			let count = 0
			for (let parent = group.parentGroup; parent; parent = parent.parentGroup) {
				count++
			}
			return count
		}
		for (const group of [...groups].sort((a, b) => depth(b) - depth(a))) {
			group.update()
		}
	}
}
