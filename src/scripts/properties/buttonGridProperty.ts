import { EditableProperty } from "../internal"

export class ButtonGridProperty extends EditableProperty<never> {
	private buttonsPerRow: 1 | 2 | 3 | 4 | 6 | 12
	private labels: [string, string | [string, string]][]
	private callbacks: ((ev: Event) => void)[]
	private materialSymbols: boolean
	private tooltips: string[]
	private buttons: HTMLButtonElement[]
	private compactIcons = false

	public constructor(
		buttonsPerRow: 1 | 2 | 3 | 4 | 6 | 12,
		labels: [string, string | [string, string]][],
		callbacks: ((ev: Event) => void)[],
		materialSymbols = false,
		tooltips: string[] = [],
		id: string = ""
	) {
		super(undefined as never, "", id)
		if (labels.length !== callbacks.length) {
			throw new Error("every button has to have a callback and a label")
		}
		this.buttonsPerRow = buttonsPerRow
		this.labels = labels
		this.callbacks = callbacks
		this.materialSymbols = materialSymbols
		this.tooltips = tooltips
		this.buttons = []
	}

	public eq(first: never, second: never): boolean {
		return false
	}

	/** Keep the same action order and labels for single and multiple selections. */
	public static transforms(rotate: (angle: number) => void, flip: (vertical: boolean) => void, include45 = true) {
		const angles = include45 ? [-90, 90, -45, 45] : [-90, 90]
		return new ButtonGridProperty(
			include45 ? 6 : 4,
			[
				...angles.map((angle): [string, string] => [
					Math.abs(angle) + "°",
					angle < 0 ? "rotate_right" : "rotate_left",
				]),
				["", ["flip", "rotateText"]],
				["", "flip"],
			],
			[...angles.map((angle) => () => rotate(angle)), () => flip(true), () => flip(false)],
			false,
			[
				...angles.map(
					(angle) => "Rotate " + Math.abs(angle) + "° " + (angle < 0 ? "clockwise" : "counterclockwise")
				),
				"Flip vertically",
				"Flip horizontally",
			]
		).compact()
	}

	public static ordering(actions: (() => void)[]) {
		return new ButtonGridProperty(
			4,
			[
				["Front", ""],
				["Forward", ""],
				["Backward", ""],
				["Back", ""],
			],
			actions,
			false,
			["Bring to front", "Move forward one step", "Move backward one step", "Send to back"]
		).compact()
	}

	public compact(): this {
		this.compactIcons = true
		return this
	}

	public buildHTML(): HTMLElement {
		let row = this.getRow()
		if (this.compactIcons) row.classList.add("align-compact")
		for (let index = 0; index < this.labels.length; index++) {
			const label = this.labels[index]
			const callback = this.callbacks[index]

			let col = document.createElement("div") as HTMLDivElement
			col.classList.add("col-" + Math.round(12 / this.buttonsPerRow).toFixed(0))
			let button = document.createElement("button") as HTMLButtonElement
			button.classList.add(
				"w-100",
				"btn",
				"btn-primary",
				"d-flex",
				"align-items-center",
				"justify-content-center",
				"gap-1"
			)
			if (this.tooltips[index]) {
				button.setAttribute("aria-label", this.tooltips[index])
				button.setAttribute("data-bs-title", this.tooltips[index])
				button.setAttribute("data-bs-toggle", "tooltip")
			}
			if (this.materialSymbols) {
				button.classList.add("material-symbols-outlined")
			}
			let labelSymbol = typeof label[1] == "string" ? label[1] : label[1][0]
			let labelSymbolClasses: string[]
			if (typeof label[1] == "string") {
				labelSymbol = label[1]
				labelSymbolClasses = []
			} else {
				labelSymbol = label[1][0]
				labelSymbolClasses = label[1][1].split(",")
			}
			if (labelSymbol) {
				let spanMat = document.createElement("span") as HTMLSpanElement
				if (labelSymbolClasses.length > 0) {
					spanMat.classList.add("material-symbols-outlined", ...labelSymbolClasses)
				} else {
					spanMat.classList.add("material-symbols-outlined")
				}
				spanMat.innerHTML = labelSymbol
				button.appendChild(spanMat)
			}
			if (label[0]) {
				let spanMat = document.createElement("span") as HTMLSpanElement
				spanMat.innerHTML = label[0]
				button.appendChild(spanMat)
			}
			button.addEventListener("click", callback)
			this.buttons.push(button)
			col.appendChild(button)
			row.appendChild(col)
		}
		return row
	}

	protected disable(disabled = true): void {
		this.buttons.forEach((button) => (button.disabled = disabled))
	}
	public updateHTML(): void {}

	public getMultiEditVersion(properties: ButtonGridProperty[]): ButtonGridProperty {
		const result = new ButtonGridProperty(
			this.buttonsPerRow,
			this.labels,
			this.callbacks,
			this.materialSymbols,
			this.tooltips,
			this.id
		)
		result.addChangeListener((ev) => {
			for (const property of properties) {
				property.updateValue(ev.value, true, true)
			}
		})
		result.getHTMLElement()
		return result
	}
}
