import { PropertyIcon, propertyIcon } from "./propertyIcon"
import { ChoiceEntry, EditableProperty, Undo } from "../internal"

export type RadioButtonOption = ChoiceEntry & { icon?: PropertyIcon }

export class RadioButtonProperty<T extends RadioButtonOption> extends EditableProperty<T> {
	private buttons: HTMLInputElement[] = []
	private label: string
	public options: T[]

	constructor(label: string, options: T[], initialValue: T, tooltip = "", id: string = "") {
		super(initialValue, tooltip, id)
		this.options = options
		this.label = label
	}

	private captionElement: HTMLSpanElement

	/** The row caption in the pane. */
	public get caption(): string {
		return this.label
	}

	public setLabel(label: string) {
		this.label = label
		if (this.captionElement) {
			this.captionElement.innerText = label
		}
	}

	public eq(first: T, second: T): boolean {
		if (second == null || first == null) {
			return false
		}
		return first.key === second.key
	}
	protected buildHTML(): HTMLElement {
		let row = this.getRow()

		let col = document.createElement("div") as HTMLDivElement
		col.classList.add("col-12", "input-group", "my-0")
		{
			// Icon groups (Align, Justify) keep a one-third caption so their stacked rows line up. Word options
			// size like the other rows: the caption takes its natural width and the words use the button text size.
			const icons = this.options.some((option) => option.icon)
			let labelElement = document.createElement("span") as HTMLSpanElement
			labelElement.classList.add("input-group-text")
			if (icons) {
				labelElement.classList.add("col-4")
			}
			labelElement.innerText = this.label
			this.captionElement = labelElement
			col.appendChild(labelElement)

			const btnLabelClasses = [
				"btn",
				"btn-outline-secondary",
				"d-flex",
				"align-items-center",
				"justify-content-center",
				"px-1",
				"flex-grow-1",
			]

			for (const option of this.options) {
				const id = this.id + "-" + option.key

				let input = document.createElement("input") as HTMLInputElement
				input.classList.add("btn-check")
				input.type = "radio"
				input.name = this.id
				input.value = option.key
				input.checked = this.value != null ? this.value.key === option.key : false
				input.id = id
				input.addEventListener("change", (ev) => {
					this.updateValue(option as T)
					Undo.addState()
				})
				col.appendChild(input)
				this.buttons.push(input)

				let labelElement = document.createElement("label") as HTMLLabelElement
				labelElement.classList.add(...btnLabelClasses)
				if (option.icon) {
					labelElement.append(propertyIcon(option.icon))
					labelElement.setAttribute("aria-label", option.name)
				} else labelElement.textContent = option.name
				labelElement.setAttribute("for", id)
				col.appendChild(labelElement)
			}
		}
		row.appendChild(col)
		return row
	}

	protected disable(disabled?: boolean): void {
		for (const element of this.buttons) {
			element.disabled = disabled ?? true
		}
	}

	public updateHTML(): void {
		for (const button of this.buttons) {
			button.checked = this.value != null ? button.value === this.value.key : false
		}
	}

	public getMultiEditVersion(properties: RadioButtonProperty<T>[]): RadioButtonProperty<T> {
		let allEqual = this.equivalent(properties)

		const result = new RadioButtonProperty<T>(
			this.label,
			this.options as T[],
			allEqual ? (properties[0].value as T) : null,
			this.tooltip,
			this.id
		)
		result.addChangeListener((ev) => {
			for (const property of properties) {
				property.updateValue(ev.value as T, true, true)
			}
		})
		result.getHTMLElement()
		return result
	}
}
