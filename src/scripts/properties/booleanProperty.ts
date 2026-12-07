import { EditableProperty, Undo } from "../internal"

export class BooleanProperty extends EditableProperty<boolean> {
	private checkBox: HTMLInputElement
	private labelElement: HTMLElement
	private label: string
	private nullable: boolean
	private plainCheckbox: boolean
	/** A small chip, grouped with other chips on one row instead of a full switch. */
	public compact = false
	private checkBoxState: number = 0 //0=unchecked, 1=indeterminate, 2=checked

	public constructor(
		label: string,
		initialValue?: boolean,
		nullable = false,
		tooltip = "",
		id: string = "",
		plainCheckbox = false
	) {
		super(initialValue, tooltip, id)
		this.label = label
		this.nullable = nullable
		this.plainCheckbox = plainCheckbox
		this.checkBoxState =
			this.value == undefined || this.value == null ? 1
			: this.value ? 2
			: 0 //0=unchecked, 1=indeterminate, 2=checked
	}
	public eq(first: boolean, second: boolean): boolean {
		if (!this.nullable) {
			if (first == null || second == null) {
				return false
			}
		}
		return first == second
	}

	/** The row caption in the pane. */
	public get caption(): string {
		return this.label
	}

	public setLabel(label: string) {
		this.label = label
		if (this.labelElement) {
			this.labelElement.innerHTML = label
		}
	}

	public buildHTML(): HTMLElement {
		if (this.compact) {
			const chip = document.createElement("label")
			chip.classList.add("property-chip")
			this.checkBox = this.makeCheckbox(true)
			chip.appendChild(this.checkBox)
			this.labelElement = document.createElement("span")
			this.labelElement.textContent = this.label
			chip.appendChild(this.labelElement)
			return chip
		}

		if (this.plainCheckbox) {
			const pair = document.createElement("label") as HTMLLabelElement
			pair.classList.add("arrow-checkbox")
			this.labelElement = document.createElement("span") as HTMLLabelElement
			this.labelElement.classList.add("arrow-checkbox-label")
			this.labelElement.innerHTML = this.label || "CheckBox"
			pair.appendChild(this.labelElement)
			this.checkBox = this.makeCheckbox(false)
			pair.appendChild(this.checkBox)
			return pair
		}

		const row = this.getRow()
		const label = document.createElement("label")
		label.classList.add("property-switch-row", "col-12", "form-switch")
		this.labelElement = document.createElement("span") as HTMLLabelElement
		this.labelElement.textContent = this.label || "CheckBox"
		label.appendChild(this.labelElement)
		this.checkBox = this.makeCheckbox(true)
		label.appendChild(this.checkBox)
		row.appendChild(label)

		return row
	}

	private makeCheckbox(asSwitch: boolean): HTMLInputElement {
		const checkBox = document.createElement("input") as HTMLInputElement
		checkBox.classList.add("form-check-input", "m-0")
		checkBox.setAttribute("type", "checkbox")
		if (asSwitch) {
			checkBox.setAttribute("role", "switch")
		}
		if (this.nullable) {
			this.checkBoxState =
				this.value == undefined || this.value == null ? 1
				: this.value ? 2
				: 0
			checkBox.addEventListener("change", (ev) => {
				ev.preventDefault()

				this.checkBoxState = (this.checkBoxState + 1) % 3

				if (this.checkBoxState === 0) {
					checkBox.checked = false
					checkBox.indeterminate = false
					checkBox.style.backgroundImage = ""
					checkBox.style.backgroundPositionX = ""
				} else if (this.checkBoxState === 1) {
					checkBox.checked = false
					checkBox.indeterminate = true
					checkBox.style.backgroundImage = ""
					checkBox.style.backgroundPositionX = "50%"
				} else if (this.checkBoxState === 2) {
					checkBox.checked = true
					checkBox.indeterminate = false
					checkBox.style.backgroundImage = ""
					checkBox.style.backgroundPositionX = ""
				}

				this.updateValue(checkBox.indeterminate ? null : checkBox.checked)
				Undo.addState()
			})
		} else {
			checkBox.addEventListener("change", (ev) => {
				this.updateValue(checkBox.checked)
				Undo.addState()
			})
		}

		if (this.value != null) {
			checkBox.checked = this.value
		} else {
			checkBox.indeterminate = true
			if (this.nullable) {
				checkBox.style.backgroundImage = ""
				checkBox.style.backgroundPositionX = "50%"
			}
		}
		return checkBox
	}

	protected disable(disabled = true): void {
		this.checkBox.disabled = disabled
	}

	public updateHTML(): void {
		if (this.checkBox) {
			if (this.value == null) {
				this.checkBoxState = 1
				this.checkBox.style.backgroundPositionX = "50%"
				this.checkBox.indeterminate = true
				this.checkBox.checked = false
			} else {
				this.checkBox.style.backgroundPositionX = ""
				this.checkBoxState = this.value ? 2 : 0
				this.checkBox.indeterminate = false
				this.checkBox.checked = this.value
			}
		}
	}

	public getMultiEditVersion(properties: BooleanProperty[]): BooleanProperty {
		let allEqual = this.equivalent(properties)
		// wires of different orientation label the same arrow box differently, for example Left and Lower
		const labels = [...new Set(properties.map((property) => property.label))].sort()

		const result = new BooleanProperty(
			labels.join("/"),
			allEqual ? this.value : null,
			this.nullable || !allEqual,
			this.tooltip,
			this.id,
			this.plainCheckbox
		)
		result.compact = this.compact
		result.addChangeListener((ev) => {
			for (const property of properties) {
				property.updateValue(ev.value, true, true)
			}
		})
		result.getHTMLElement()
		return result
	}
}
