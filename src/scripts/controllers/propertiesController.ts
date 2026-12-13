import { addWireJunctions } from "../components/wireJunctions"
import {
	AlignmentMode,
	ButtonGridProperty,
	CanvasController,
	CircuitComponent,
	DistributionMode,
	EditableProperty,
	GroupComponent,
	MainController,
	nearestGridSubdivision,
	drawingHasAnnotationTargets,
	PropertyEditorController,
	SectionHeaderProperty,
	SelectionController,
	Undo,
} from "../internal"

export type FormEntry = {
	originalObject: object
	propertyName: string
	inputType: string
	currentValue: any
}

export enum PropertyCategories {
	manipulation,
	ordering,
	options,
	fill,
	stroke,
	label,
	voltage,
	current,
	text,
	info,
}

export class PropertiesCollection extends Map<PropertyCategories, EditableProperty<any>[]> {
	public showLabelSettings(category: PropertyCategories, label: EditableProperty<string>) {
		for (const property of this.get(category) ?? []) {
			if (property !== label && !(property instanceof SectionHeaderProperty)) property.hidden = !label.value
		}
	}

	public add(category: PropertyCategories, property: EditableProperty<any>) {
		if (this.has(category)) {
			this.get(category).push(property)
		} else {
			this.set(category, [property])
		}
	}

	public sorted(): EditableProperty<any>[] {
		let properties: EditableProperty<any>[] = []

		let key = Object.keys(PropertyCategories)[0]
		PropertyCategories[key]
		for (const element in PropertyCategories) {
			if (isNaN(Number(element))) {
				//@ts-ignore
				let category: PropertyCategories = PropertyCategories[element]
				if (this.has(category)) {
					properties.push(...this.get(category))
				}
			}
		}
		return properties
	}
}

export class PropertyController {
	private static _instance: PropertyController
	public static get instance(): PropertyController {
		if (!PropertyController._instance) {
			PropertyController._instance = new PropertyController()
		}
		return PropertyController._instance
	}

	private viewProperties: HTMLDivElement
	private propertiesEntries: HTMLDivElement
	private propertiesTitle: HTMLElement

	private multies: EditableProperty<any>[] = []

	private constructor() {
		const autoJunctions = document.getElementById("autoJunctions") as HTMLInputElement
		autoJunctions.checked = localStorage.getItem("eng-draw-auto-junctions") === "on"
		autoJunctions.addEventListener("change", () => {
			localStorage.setItem("eng-draw-auto-junctions", autoJunctions.checked ? "on" : "off")
			autoJunctions.blur()
			if (autoJunctions.checked) {
				MainController.instance.cancelPreview()
				addWireJunctions()
				Undo.addState(true)
			}
		})
		this.propertiesTitle = document.getElementById("propertiesTitle") as HTMLElement
		this.viewProperties = document.getElementById("view-properties") as HTMLDivElement
		this.viewProperties.firstElementChild.prepend(MainController.instance.designName.getHTMLElement())
		this.propertiesEntries = document.getElementById("propertiesEntries") as HTMLDivElement
		;(document.getElementById("resetViewButton") as HTMLButtonElement).addEventListener("click", (ev) => {
			CanvasController.instance.resetView()
		})
		;(document.getElementById("fitViewButton") as HTMLButtonElement).addEventListener("click", (ev) => {
			CanvasController.instance.fitView()
		})
		Undo.addChangeListener(() => this.syncCircuitAnnotation())
	}

	/** Show Circuit annotation only while the drawing has a part it can number. */
	public syncCircuitAnnotation() {
		const section = document.getElementById("annotationSettings")
		if (!section) return
		const { annotationMode, circuitComponents } = MainController.instance
		const show = !!annotationMode || drawingHasAnnotationTargets(circuitComponents)
		const active =
			annotationMode === "rows" ? "annotateRows"
			: annotationMode === "columns" ? "annotateColumns"
			: "annotateOff"
		for (const id of ["annotateRows", "annotateColumns", "annotateOff"]) {
			const button = document.getElementById(id)
			button?.classList.toggle("active", id === active)
			button?.setAttribute("aria-pressed", String(id === active))
		}
		section.classList.toggle("d-none", !show)
	}

	update() {
		if (PropertyEditorController.instance.isOpen) {
			// the property editor takes the pane; it lists the selection, or the drawing when nothing is selected
			const pane = document.getElementById("propertiesContainer")
			const scrolled = pane?.scrollTop ?? 0
			this.clearForm()
			this.propertiesEntries.classList.remove("d-none")
			this.propertiesTitle.innerText = "Property editor"
			PropertyEditorController.instance.render(this.propertiesEntries)
			if (pane) {
				pane.scrollTop = scrolled
			}
			MainController.instance.updateTooltips()
			return
		}
		let components = SelectionController.instance.currentlySelectedComponents
		this.clearForm()

		if (components.length > 1) {
			this.setMultiForm(components)
		} else if (components.length === 1) {
			this.setForm(components[0])
		} else {
			this.setFormView()
		}

		MainController.instance.updateTooltips()
	}

	private setMultiForm(components: CircuitComponent[]) {
		this.propertiesEntries.classList.remove("d-none")
		this.propertiesTitle.innerText = "Selection"

		const rows: HTMLElement[] = []

		const groups = components.filter((component) => component instanceof GroupComponent) as GroupComponent[]
		const groupingLabels: [string, string][] = [["Group", ""]]
		const groupingCallbacks: ((ev: Event) => void)[] = [
			(ev) => GroupComponent.group(SelectionController.instance.currentlySelectedComponents),
		]
		if (groups.length > 0) {
			groupingLabels.push(["Ungroup", ""])
			groupingCallbacks.push((ev) => GroupComponent.ungroupAll(groups))
		}
		const grouping = new ButtonGridProperty(groups.length > 0 ? 2 : 1, groupingLabels, groupingCallbacks)
		if (components.filter((c) => !c.annotationHost).length >= 2) rows.push(grouping.buildHTML())

		rows.push(new SectionHeaderProperty("Align").buildHTML())
		const selection = SelectionController.instance
		const align = (horizontal: boolean, mode: AlignmentMode) => () => selection.alignSelection(mode, horizontal)
		rows.push(
			new ButtonGridProperty(
				6,
				[
					["", "align_horizontal_left"],
					["", "align_horizontal_center"],
					["", "align_horizontal_right"],
					["", "align_vertical_top"],
					["", "align_vertical_center"],
					["", "align_vertical_bottom"],
				],
				[
					align(true, AlignmentMode.START),
					align(true, AlignmentMode.CENTER),
					align(true, AlignmentMode.END),
					align(false, AlignmentMode.START),
					align(false, AlignmentMode.CENTER),
					align(false, AlignmentMode.END),
				],
				false,
				[
					"Align left",
					"Align centers horizontally",
					"Align right",
					"Align top",
					"Align centers vertically",
					"Align bottom",
				]
			)
				.compact()
				.buildHTML()
		)
		if (components.length >= 3) {
			rows.push(new SectionHeaderProperty("Distribute").buildHTML())
			rows.push(
				new ButtonGridProperty(
					2,
					[
						["Centers", "horizontal_distribute"],
						["Centers", "vertical_distribute"],
						["Gaps", "align_justify_space_even"],
						["Gaps", "align_space_even"],
					],
					[
						() => selection.distributeSelection(DistributionMode.CENTER, true),
						() => selection.distributeSelection(DistributionMode.CENTER, false),
						() => selection.distributeSelection(DistributionMode.SPACE, true),
						() => selection.distributeSelection(DistributionMode.SPACE, false),
					],
					false,
					[
						"Distribute centers horizontally",
						"Distribute centers vertically",
						"Equal horizontal gaps",
						"Equal vertical gaps",
					]
				).buildHTML()
			)
		}
		rows.push(new SectionHeaderProperty("Rotate and flip").buildHTML())
		let positioning = new ButtonGridProperty(
			2,
			[
				["Rotate 90° CW", "rotate_right"],
				["Rotate 90° CCW", "rotate_left"],
				["Rotate 45° CW", "rotate_right"],
				["Rotate 45° CCW", "rotate_left"],
				["Flip vertically", ["flip", "rotateText"]],
				["Flip horizontally", "flip"],
			],
			[
				(ev) => {
					SelectionController.instance.rotateSelection(-90)
					Undo.addState(true)
				},
				(ev) => {
					SelectionController.instance.rotateSelection(90)
					Undo.addState(true)
				},
				(ev) => {
					SelectionController.instance.rotateSelection(-45)
					Undo.addState(true)
				},
				(ev) => {
					SelectionController.instance.rotateSelection(45)
					Undo.addState(true)
				},
				(ev) => {
					SelectionController.instance.flipSelection(true)
					Undo.addState(true)
				},
				(ev) => {
					SelectionController.instance.flipSelection(false)
					Undo.addState(true)
				},
			],
			false,
			[
				"Rotate the components 90 degrees clockwise",
				"Rotate the components 90 degrees counter clockwise",
				"Rotate the components 45 degrees clockwise",
				"Rotate the components 45 degrees counter clockwise",
				"Flip the components around its x-axis",
				"Flip the components around its y-axis",
			]
		)
		rows.push(positioning.buildHTML())

		rows.push(new SectionHeaderProperty("Ordering").buildHTML())
		let ordering = new ButtonGridProperty(
			2,
			[
				["Foreground", ""],
				["Background", ""],
				["Forward", ""],
				["Backward", ""],
			],
			[
				(ev) =>
					CanvasController.instance.componentsToForeground(
						SelectionController.instance.currentlySelectedComponents
					),
				(ev) =>
					CanvasController.instance.componentsToBackground(
						SelectionController.instance.currentlySelectedComponents
					),
				(ev) =>
					CanvasController.instance.moveComponentsForward(
						SelectionController.instance.currentlySelectedComponents
					),
				(ev) =>
					CanvasController.instance.moveComponentsBackward(
						SelectionController.instance.currentlySelectedComponents
					),
			],
			false,
			[
				"Bring the components to the foreground",
				"Move the components to the background",
				"Move the components one step towards the foreground",
				"Move the components one step towards the background",
			]
		)
		rows.push(ordering.buildHTML())

		this.propertiesEntries.append(...rows)
		this.appendEntries(this.collectOverlapping(components).map((property) => property.getHTMLElement()))
	}

	private setForm(component: CircuitComponent) {
		this.propertiesEntries.classList.remove("d-none")
		this.propertiesTitle.innerText = component.displayName
		this.appendEntries(component.properties.sorted().map((property) => property.getHTMLElement()))
		if (component instanceof GroupComponent) {
			this.appendEntries(this.collectOverlapping([component]).map((property) => property.getHTMLElement()))
		}
	}

	private collectOverlapping(roots: CircuitComponent[]): EditableProperty<any>[] {
		const leaves = GroupComponent.leaves(roots)
		// Template wires share their stroke controls. Their reference and value belong to the assembly.
		const parts = [...new Set(leaves.map((c) => (c.parentGroup?.templateName ? c.parentGroup : c)))]
		const overlappingProperties: PropertiesCollection = new PropertiesCollection()
		this.multies = []
		for (const element in PropertyCategories) {
			if (!isNaN(Number(element))) {
				continue
			}
			//@ts-ignore
			let category: PropertyCategories = PropertyCategories[element]
			if (category === PropertyCategories.info && roots.length === 1 && roots[0].templateName) continue
			const components = category === PropertyCategories.info ? parts : leaves
			const categoryMap: Map<string, EditableProperty<any>[]> = new Map()
			for (const component of components) {
				// An assembled symbol has one label, not a shared text field for every internal wire.
				if (category === PropertyCategories.text && component.parentGroup?.templateName) continue
				const properties = component.properties.get(category)
				if (properties == undefined) {
					continue
				}
				for (const property of properties) {
					if (property.id == "") {
						continue
					}
					if (categoryMap.has(property.id)) {
						categoryMap.get(property.id).push(property)
					} else {
						categoryMap.set(property.id, [property])
					}
				}
			}
			const relevantProperties: EditableProperty<any>[] = []
			for (const id of categoryMap.keys()) {
				const properties = categoryMap.get(id)
				if (properties.length < components.length) {
					categoryMap.set(id, [])
				} else {
					const multi = properties[0].getMultiEditVersion(properties)
					multi.hidden = properties.every((property) => property.hidden)
					this.multies.push(multi)
					relevantProperties.push(multi)
				}
			}
			overlappingProperties.set(category, relevantProperties)
		}
		return overlappingProperties.sorted()
	}

	/**
	 * Append property elements to the pane. Adjacent arrow checkboxes share one line, in both the
	 * single and the multiple-selection form.
	 */
	private appendEntries(elements: HTMLElement[]) {
		let line: HTMLDivElement = null
		for (const element of elements) {
			const chip = element.classList.contains("property-chip")
			const arrow = element.classList.contains("arrow-checkbox")
			if (!chip && !arrow) {
				line = null
				this.propertiesEntries.append(element)
				continue
			}
			const lineClass = chip ? "property-chip-line" : "arrow-checkbox-line"
			if (!line || !line.classList.contains(lineClass)) {
				line = document.createElement("div")
				line.classList.add(lineClass)
				this.propertiesEntries.append(line)
			}
			line.append(element)
		}
	}

	private subdivisionsToggleBound = false

	private setFormView() {
		this.viewProperties.classList.remove("d-none")
		this.propertiesTitle.innerText = "General settings"
		this.syncCircuitAnnotation()
		this.bindSubdivisionToggle()
		this.changeGrid(1, CanvasController.instance.majorGridSubdivisions)
	}

	public setSliderValues(_majorSizecm: number, majorSubdivisions: number) {
		this.bindSubdivisionToggle()
		this.changeGrid(1, majorSubdivisions)
	}

	private bindSubdivisionToggle() {
		if (this.subdivisionsToggleBound) {
			return
		}
		const group = document.querySelector("#minorSlider .subdivision-toggle")
		if (!group) {
			return
		}
		this.subdivisionsToggleBound = true
		group.addEventListener("click", (event) => {
			const button = (event.target as HTMLElement).closest("button[data-subdivisions]") as HTMLButtonElement
			if (!button) {
				return
			}
			const subdivisions = Number(button.dataset.subdivisions)
			this.changeGrid(1, subdivisions)
		})
	}

	private showSubdivisionToggle(subdivisions: number) {
		const snapped = nearestGridSubdivision(subdivisions)
		for (const button of document.querySelectorAll("#minorSlider button[data-subdivisions]")) {
			const selected = Number((button as HTMLButtonElement).dataset.subdivisions) === snapped
			button.classList.toggle("active", selected)
			button.setAttribute("aria-pressed", selected ? "true" : "false")
		}
	}

	private changeGrid(_majorSizecm: number, majorSubdivisions: number) {
		const subdivisions = nearestGridSubdivision(majorSubdivisions)
		CanvasController.instance.changeGrid(1, subdivisions)
		this.showSubdivisionToggle(subdivisions)
	}

	private clearForm() {
		// Commit the active field while its editor is still attached.
		const active = document.activeElement
		if (active instanceof HTMLTextAreaElement && this.propertiesEntries.contains(active)) active.blur()
		for (const element of this.multies) {
			element.remove()
		}
		this.propertiesTitle.innerText = "Properties"
		this.viewProperties.classList.add("d-none")
		this.propertiesEntries.classList.add("d-none")
		this.propertiesEntries.innerText = ""

		while (this.propertiesEntries.lastElementChild) {
			this.propertiesEntries.removeChild(this.propertiesEntries.lastElementChild)
		}
	}
}
