import { EditableProperty, Undo } from "../internal"

export type JunctionCorner = "nw" | "ne" | "sw" | "se"
export type JunctionCornerSign = "" | "+" | "-"
export type JunctionCornerSigns = Record<JunctionCorner, JunctionCornerSign>

export const junctionTikzNames = ["summing junction", "multiplying junction"] as const

export function isJunctionSymbol(tikzName: string): boolean {
	return tikzName === "summing junction" || tikzName === "multiplying junction"
}

export function emptyJunctionCorners(): JunctionCornerSigns {
	return { nw: "", ne: "", sw: "", se: "" }
}

const corners: { id: JunctionCorner; label: string }[] = [
	{ id: "nw", label: "Upper left" },
	{ id: "ne", label: "Upper right" },
	{ id: "sw", label: "Lower left" },
	{ id: "se", label: "Lower right" },
]

/**
 * A 2x2 pad around a junction preview. Each corner cycles plus, minus, or empty so the signs sit
 * at the same places as a typical summing/multiplying-junction annotation.
 */
export class CornerSignsProperty extends EditableProperty<JunctionCornerSigns> {
	private buttons = new Map<string, HTMLButtonElement>()
	private preview: HTMLDivElement | null = null
	private centerKind: "plus" | "times"

	public constructor(
		initialValue: JunctionCornerSigns,
		centerKind: "plus" | "times",
		id = "options:junction-corners"
	) {
		super({ ...initialValue }, "", id)
		this.centerKind = centerKind
	}

	public get caption(): string {
		return "Signs"
	}

	public eq(first: JunctionCornerSigns, second: JunctionCornerSigns): boolean {
		if (!first || !second) {
			return false
		}
		return corners.every((corner) => first[corner.id] === second[corner.id])
	}

	protected buildHTML(): HTMLElement {
		const row = this.getRow()
		const col = document.createElement("div")
		col.classList.add("col-12")
		const pad = document.createElement("div")
		pad.classList.add("corner-signs-pad")
		pad.setAttribute("role", "group")
		pad.setAttribute("aria-label", "Corner signs")
		for (const corner of corners) {
			pad.appendChild(this.makeCell(corner.id, corner.label))
		}
		pad.appendChild(this.makePreview())
		col.appendChild(pad)
		row.appendChild(col)
		return row
	}

	private makeCell(id: JunctionCorner, label: string): HTMLDivElement {
		const cell = document.createElement("div")
		cell.classList.add("corner-signs-cell")
		cell.dataset.corner = id
		for (const sign of ["+", "-"] as const) {
			const button = document.createElement("button")
			button.type = "button"
			button.classList.add("corner-signs-btn")
			button.innerHTML =
				sign === "+" ?
					`<svg viewBox="-8 -8 16 16" aria-hidden="true"><path d="M0-4.2v8.4M-4.2 0h8.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`
				:	`<svg viewBox="-8 -8 16 16" aria-hidden="true"><path d="M-4.2 0h8.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`
			button.setAttribute("aria-label", `${label} ${sign === "+" ? "plus" : "minus"}`)
			button.setAttribute("aria-pressed", "false")
			button.addEventListener("click", () => {
				const next = { ...this.value, [id]: this.value[id] === sign ? "" : sign }
				this.updateValue(next, true)
				Undo.addState()
			})
			this.buttons.set(id + sign, button)
			cell.appendChild(button)
		}
		return cell
	}

	public setCenterKind(kind: "plus" | "times") {
		if (this.centerKind === kind) return
		this.centerKind = kind
		this.renderPreview()
	}

	private makePreview(): HTMLDivElement {
		this.preview = document.createElement("div")
		this.preview.classList.add("corner-signs-preview")
		this.renderPreview()
		return this.preview
	}

	private renderPreview() {
		if (!this.preview) return
		this.preview.innerHTML =
			this.centerKind === "times" ?
				`<svg viewBox="-10 -10 20 20" aria-hidden="true"><circle r="8" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M-3.5-3.5 3.5 3.5M3.5-3.5-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`
			:	`<svg viewBox="-10 -10 20 20" aria-hidden="true"><circle r="8" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M0-4v8M-4 0h8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`
	}

	public updateHTML(): void {
		for (const corner of corners) {
			const sign = this.value?.[corner.id] ?? ""
			this.buttons.get(corner.id + "+")?.setAttribute("aria-pressed", sign === "+" ? "true" : "false")
			this.buttons.get(corner.id + "-")?.setAttribute("aria-pressed", sign === "-" ? "true" : "false")
			this.buttons.get(corner.id + "+")?.classList.toggle("active", sign === "+")
			this.buttons.get(corner.id + "-")?.classList.toggle("active", sign === "-")
		}
	}

	protected disable(disabled = true): void {
		this.buttons.forEach((button) => {
			button.disabled = disabled
		})
	}

	public getMultiEditVersion(properties: CornerSignsProperty[]): CornerSignsProperty {
		const merged = emptyJunctionCorners()
		for (const corner of corners) {
			const first = properties[0].value[corner.id]
			merged[corner.id] = properties.every((property) => property.value[corner.id] === first) ? first : ""
		}
		const result = new CornerSignsProperty(merged, this.centerKind, this.id)
		result.addChangeListener((ev) => {
			for (const corner of corners) {
				if (ev.value[corner.id] === ev.previousValue[corner.id]) {
					continue
				}
				for (const property of properties) {
					property.updateValue({ ...property.value, [corner.id]: ev.value[corner.id] }, true, true)
				}
			}
		})
		result.getHTMLElement()
		return result
	}
}
