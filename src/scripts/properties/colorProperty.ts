import * as SVG from "@svgdotjs/svg.js"
import { EditableProperty } from "./editableProperty"
import { Undo } from "../internal"
import { colorPresets } from "../utils/propertyCatalog"

/** Preset swatches (kept in utils/propertyCatalog.ts, which names colors in the property editor). */
export { colorPresets }

export class ColorProperty extends EditableProperty<SVG.Color | null> {
	private label: string
	private input: HTMLInputElement
	private nullable: boolean
	private enabler: HTMLInputElement
	private presetButtons: HTMLButtonElement[] = []
	private pickerButton: HTMLLabelElement

	public constructor(label: string, initialValue?: SVG.Color | null, nullable = true, tooltip = "", id: string = "") {
		super(initialValue, tooltip, id)
		this.label = label
		this.nullable = nullable
	}

	/** The row caption in the pane. */
	public get caption(): string {
		return this.label
	}

	public setLabel(label: string) {
		this.label = label
		const caption = this.element?.querySelector(".input-group > label.input-group-text")
		if (caption) {
			caption.innerHTML = label
		}
	}

	/** Whether the color can be empty (its checkbox unchecked): the theme color, or no fill. */
	public get isNullable(): boolean {
		return this.nullable
	}

	public eq(first: SVG.Color | null, second: SVG.Color | null): boolean {
		if ((first == null && second == null) || first === second) {
			return true
		}

		if (first == null || second == null) {
			return false
		}

		let f = first.rgb()
		let s = second.rgb()
		return f.r == s.r && f.g == s.g && f.b == s.b
	}
	public buildHTML(): HTMLElement {
		let row = this.getRow()
		let col = document.createElement("div") as HTMLDivElement
		col.classList.add("col-12", "my-0")
		{
			let line = document.createElement("div") as HTMLDivElement
			line.classList.add("color-line")
			let group = document.createElement("div") as HTMLDivElement
			group.classList.add("input-group")
			let labelElement = document.createElement("label") as HTMLLabelElement
			labelElement.classList.add("input-group-text")
			labelElement.innerHTML = this.label || "Choose color"
			group.appendChild(labelElement)

			if (this.nullable) {
				let enablerDiv = document.createElement("div") as HTMLDivElement
				enablerDiv.classList.add("input-group-text")
				this.enabler = document.createElement("input") as HTMLInputElement
				this.enabler.classList.add("form-check-input", "mt-0")
				this.enabler.type = "checkbox"
				this.enabler.checked = this.value !== null

				this.enabler.addEventListener("change", (ev) => {
					this.updateValue(this.enabler.checked ? new SVG.Color(this.input.value, "rgb") : null)
					this.updatePresetSelection()
					Undo.addState()
				})
				enablerDiv.appendChild(this.enabler)
				group.appendChild(enablerDiv)
			}

			let presets = document.createElement("div") as HTMLDivElement
			presets.classList.add("color-presets")
			this.presetButtons = []
			for (const preset of colorPresets) {
				const button = document.createElement("button") as HTMLButtonElement
				button.type = "button"
				button.classList.add("color-preset")
				button.style.setProperty("--swatch", preset.hex)
				button.title = preset.name
				button.setAttribute("aria-label", preset.name)
				button.addEventListener("click", () => {
					if (this.nullable && this.enabler) {
						this.enabler.checked = true
					}
					this.input.value = preset.hex
					this.updateValue(new SVG.Color(preset.hex))
					this.updatePresetSelection()
					Undo.addState()
				})
				this.presetButtons.push(button)
				presets.appendChild(button)
			}

			this.pickerButton = document.createElement("label") as HTMLLabelElement
			this.pickerButton.classList.add("color-preset", "color-preset-picker")
			this.pickerButton.title = "Custom color"

			this.input = document.createElement("input") as HTMLInputElement
			this.input.classList.add("color-picker-native")
			this.input.type = "color"
			this.input.value = this.value ? this.value.toHex() : "#ffffff"
			this.input.setAttribute("aria-label", "Custom color")
			this.input.addEventListener("input", () => {
				if (this.nullable && this.enabler) {
					this.enabler.checked = true
				}
				this.updateValue(new SVG.Color(this.input.value, "rgb"))
				this.updatePresetSelection()
			})
			this.input.addEventListener("change", () => {
				Undo.addState()
			})
			this.pickerButton.appendChild(this.input)
			presets.appendChild(this.pickerButton)

			line.appendChild(group)
			line.appendChild(presets)
			col.appendChild(line)
			this.updatePresetSelection()
		}
		row.appendChild(col)
		return row
	}

	protected disable(disabled = true): void {
		this.input.disabled = disabled
		if (this.enabler) {
			this.enabler.disabled = disabled
		}
		for (const button of this.presetButtons) {
			button.disabled = disabled
		}
		if (this.pickerButton) {
			this.pickerButton.classList.toggle("is-disabled", disabled)
		}
	}

	public updateHTML(): void {
		if (this.value) {
			this.input.value = this.value.toHex()
		}
		if (this.enabler) {
			this.enabler.checked = this.value != null
		}
		this.updatePresetSelection()
	}

	private updatePresetSelection(): void {
		const current =
			this.value && (this.enabler ? this.enabler.checked : true) ? this.value.toHex().toLowerCase() : ""
		let matched = false
		for (let index = 0; index < this.presetButtons.length; index++) {
			const selected = colorPresets[index].hex === current
			this.presetButtons[index].classList.toggle("active", selected)
			this.presetButtons[index].setAttribute("aria-pressed", String(selected))
			if (selected) {
				matched = true
			}
		}
		this.pickerButton?.classList.toggle("active", current !== "" && !matched)
	}

	public getMultiEditVersion(properties: ColorProperty[]): ColorProperty {
		let allEqual = this.equivalent(properties)

		const result = new ColorProperty(
			this.label,
			allEqual ? properties[0].value : null,
			this.nullable,
			this.tooltip,
			this.id
		)

		// result.enabler.indeterminate = !allEqual

		result.addChangeListener((ev) => {
			for (const property of properties) {
				property.updateValue(ev.value, true, true)
			}
		})
		result.getHTMLElement()
		return result
	}
}
