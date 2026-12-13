import * as SVG from "@svgdotjs/svg.js"
import { symbolDesign, latestDesignVersion } from "../utils/symbolDesign"
import { gridStep } from "../utils/rfGeometry"
import { ensureInPx } from "../utils/impSVGNumber"
import { libraryStrokePx, librarySymbolScale } from "../utils/libraryScale"
import { CanvasController, familyForTikz, symbolInPicker } from "../internal"

/**
 * a point where one can snap to relative to the component position
 */
export type TikZAnchor = {
	name?: string
	x: SVG.Number
	y: SVG.Number
	point?: SVG.Point
	isDefault: boolean
}

export type SymbolOption = {
	name: string
	displayName?: string
	selected?: boolean
}

export type EnumOption = {
	options: SymbolOption[]
	selectNone: boolean
	displayName: string
}

export type Variant = {
	mid: SVG.Point
	viewBox: SVG.Box
	options: SymbolOption[]
	symbol: SVG.Symbol
	pins: TikZAnchor[]
	textPosition: TikZAnchor
	defaultAnchor: TikZAnchor
	maxStroke: number
	artworkScale: number
}

/**
 * Representation of a symbol and its metadata
 */
export class ComponentSymbol extends SVG.Symbol {
	_mapping: Map<string, Variant>

	possibleOptions: SymbolOption[]
	possibleEnumOptions: EnumOption[]

	source: "isVoltage" | "isCurrent" | false
	componentClass: string
	fillable: boolean

	/**
	 * what the component is called
	 */
	displayName: string
	/**
	 * the tikz id
	 */
	tikzName: string
	/**
	 * in which group the symbol is located
	 */
	groupName: string | null

	viewBox: SVG.Box | null
	isNodeSymbol: boolean
	symbolElement: SVG.Symbol

	/**
	 * which tikz options where used for this symbol
	 */
	_tikzOptions: SymbolOption[]

	maxStroke: number = 0

	/** Keep old pin locations available when a drawing mixes different generations of artwork. */
	public static fromLibrary(metadata: Element): ComponentSymbol {
		let symbol = new ComponentSymbol(metadata)
		const latest = latestDesignVersion(symbol.tikzName)
		for (let version = 2; version <= latest; version++) symbol = this.withDesign(metadata, symbol)
		return symbol
	}

	private static withDesign(metadata: Element, previous: ComponentSymbol): ComponentSymbol {
		const version = previous.version + 1
		const revised = metadata.cloneNode(true) as Element
		for (const variant of revised.getElementsByTagName("variant")) {
			const design = symbolDesign(previous.tikzName, !!variant.querySelector('option[name="schmitt"]'), version)
			if (!design) return previous
			const id = variant.getAttribute("for")
			const source = document.getElementById(id)
			const art = source.cloneNode(false) as SVGSymbolElement
			art.id = id + "-v" + version
			variant.setAttribute("for", art.id)
			art.innerHTML = design.svg
			variant.setAttribute("x", "0")
			variant.setAttribute("y", "0")
			variant.removeAttribute("viewBox")
			for (const old of variant.querySelectorAll("pin,textpos")) old.remove()
			for (const [name, x, y] of design.pins) {
				const pin = document.createElementNS(variant.namespaceURI, "pin")
				pin.setAttribute("name", name)
				pin.setAttribute("x", String(x * gridStep))
				pin.setAttribute("y", String(y * gridStep))
				variant.appendChild(pin)
			}
			source.after(art)
		}
		return new ComponentSymbol(revised, previous)
	}

	public get version(): number {
		return (this.legacy?.version ?? 0) + 1
	}
	public generations(): ComponentSymbol[] {
		return [this, ...(this.legacy?.generations() ?? [])]
	}
	public get placementScale() {
		return librarySymbolScale(this.tikzName, this.version)
	}

	constructor(
		componentMetadata: Element,
		readonly legacy?: ComponentSymbol
	) {
		const variants = componentMetadata.getElementsByTagName("variant")

		const firstSymbol = componentMetadata.ownerDocument.getElementById(variants[0].getAttribute("for"))
		super(firstSymbol)
		this.isNodeSymbol = componentMetadata.getAttribute("type") == "node"

		this.tikzName = componentMetadata?.getAttribute("tikz") ?? null
		this.displayName = componentMetadata?.getAttribute("display") ?? this.tikzName
		this.groupName = componentMetadata?.getAttribute("group") ?? null
		this.componentClass = componentMetadata?.getAttribute("class") ?? ""
		this.fillable = componentMetadata?.getAttribute("fillable") == "True" || false
		this.source = (componentMetadata?.getAttribute("source") as "isVoltage" | "isCurrent") ?? false

		const tikzOptions = componentMetadata.getElementsByTagName("options")[0]
		if (tikzOptions) {
			this.possibleEnumOptions = Array.from(tikzOptions.getElementsByTagName("enumopt")).map<EnumOption>(
				(enumOption) => {
					return {
						options: Array.from(enumOption.getElementsByTagName("option")).map(
							this.optionMetadataToSymbolOption
						),
						selectNone:
							enumOption.hasAttribute("selectNone") ?
								enumOption.getAttribute("selectNone") == "true"
							:	true,
						displayName: enumOption.getAttribute("name") ?? "Choose an option",
					}
				}
			)
			this.possibleOptions = Array.from(tikzOptions.getElementsByTagName("option"))
				.filter((option) => {
					return option.parentElement.tagName == "options"
				})
				.map<SymbolOption>((option) => this.optionMetadataToSymbolOption(option))
		} else {
			this.possibleOptions = []
			this.possibleEnumOptions = []
		}

		this.viewBox = new SVG.Box(variants[0].getAttribute("viewBox") ?? "0 0 0 0")
		this._mapping = new Map<string, Variant>()
		// Transistors in the menu are wire groups. Their old SVG variants are only used by legacy drawings.
		const scale = this.placementScale
		const menuArtwork =
			this.groupName !== "Transistors" &&
			this.tikzName !== "american potentiometer" &&
			scale !== 1 &&
			(symbolInPicker(this) || familyForTikz(this.tikzName))
		for (const variant of variants) {
			// get options
			var symbolOptions = this.getOptionsFromOptionNames(
				Array.from(variant.getElementsByTagName("option")).map((option) => option.getAttribute("name"))
			)

			const symbolID = variant.getAttribute("for")
			const symbol = new SVG.Symbol(componentMetadata.ownerDocument.getElementById(symbolID))
			// A <use> has its own viewport starting at zero. Shifted/scaled symbol geometry
			// must remain visible there; the enclosing preview SVG supplies the tight crop.
			symbol.attr("overflow", "visible")

			const artworkScale = Number(symbol.node.firstElementChild?.getAttribute("data-artwork-scale") ?? 1)
			let maxStroke = 0
			if (symbol.node.id) {
				symbol.node.querySelectorAll("[stroke-width]").forEach((item) => {
					// LaTeX glyphs store stroke-width in font units; the drawing stroke is on the parent group.
					if (item.hasAttribute("data-latex-glyph")) {
						return
					}
					// Inherit the width from the instance so old and new scales can share a definition.
					if (menuArtwork) {
						item.removeAttribute("stroke-width")
						maxStroke = libraryStrokePx(scale)
						return
					}
					const strokeWidth = Number.parseFloat(item.getAttribute("stroke-width"))
					maxStroke = strokeWidth > maxStroke ? strokeWidth : maxStroke
				})

				// tighter fit from the rendered symbol, ignoring LaTeX glyphs whose font-space
				// stroke-width would otherwise blow the box out (op amp vs buffer).
				const glyphs = Array.from(symbol.node.querySelectorAll("[data-latex-glyph]"))
				const glyphDisplay = glyphs.map((item) => item.getAttribute("display"))
				for (const item of glyphs) item.setAttribute("display", "none")
				let use = CanvasController.instance.canvas.use(symbol.node.id)
				let usenode = use.node as SVGGraphicsElement
				const domrect = usenode.getBBox({ stroke: true, markers: true })
				glyphs.forEach((item, index) => {
					if (glyphDisplay[index] == null) item.removeAttribute("display")
					else item.setAttribute("display", glyphDisplay[index])
				})

				let box = new SVG.Box(domrect.x, domrect.y, domrect.width, domrect.height)
				const authored = variant.getAttribute("viewBox")
				if (authored) {
					const original = new SVG.Box(authored)
					const inflated =
						box.x < original.x - 1 ||
						box.y < original.y - 1 ||
						box.x + box.w > original.x + original.w + 1 ||
						box.y + box.h > original.y + original.h + 1
					if (inflated) box = original
				}

				variant.setAttribute("viewBox", box.toString())
				use.remove()
			}

			let pinArray = Array.from(variant.getElementsByTagName("pin")) ?? []
			const pins = pinArray.map(this.parseAnchor, this)
			const defaultAnchor = pins.find((pin) => pin.isDefault) || {
				name: "center",
				x: new SVG.Number(),
				y: new SVG.Number(),
				isDefault: true,
				point: new SVG.Point(0, 0),
			}

			const textPositionElement = variant.getElementsByTagName("textpos")[0]
			let textAnchor: TikZAnchor
			if (textPositionElement) {
				textAnchor = this.parseAnchor(textPositionElement)
				textAnchor.name = "text"
			} else {
				textAnchor = defaultAnchor
			}

			var variantObject: Variant = {
				mid: new SVG.Point(
					ensureInPx(variant.getAttribute("x") ?? 0),
					ensureInPx(variant.getAttribute("y") ?? 0)
				),
				viewBox: new SVG.Box(variant.getAttribute("viewBox")),
				symbol: new SVG.Symbol(componentMetadata.ownerDocument.getElementById(symbolID)),
				pins: pins,
				textPosition: textAnchor,
				defaultAnchor: defaultAnchor,
				options: symbolOptions,
				maxStroke,
				artworkScale,
			}

			const clickElement = symbol
				.rect(variantObject.viewBox.width, variantObject.viewBox.height)
				.center(variantObject.viewBox.cx, variantObject.viewBox.cy)
			clickElement.fill("transparent").stroke("none").addClass("clickBackground")

			symbol.add(clickElement)

			this._mapping.set(this.optionsToStringArray(symbolOptions).join(", "), variantObject)
		}

		const first = this._mapping.values().toArray()[0]
		if (this.legacy) this.viewBox = first.viewBox
		this.symbolElement = first.symbol
		this.maxStroke = first.maxStroke
	}

	private optionMetadataToSymbolOption(option: Element): SymbolOption {
		return {
			name: option.getAttribute("name"),
			displayName: option.getAttribute("display") ?? undefined,
		}
	}

	public optionsToStringArray(options: SymbolOption[]) {
		return options
			.sort((a, b) => {
				if (a.name < b.name) {
					return -1
				} else if (a.name > b.name) {
					return 1
				}
				return 0
			})
			.map((option) => {
				return option.name
			})
	}

	public getVariant(options: SymbolOption[]): Variant {
		return this._mapping.get(this.optionsToStringArray(options).join(", "))
	}

	/**
	 * Parses an anchor (pin, anchor and textPosition). If `isDefault` is set, `this.defaultAnchor` will be set.
	 *
	 * @param {Element} anchorElement - the element to parse
	 * @returns {TikZAnchor} the parsed anchor
	 */
	private parseAnchor(anchorElement: Element): TikZAnchor {
		const anchor: TikZAnchor = {
			name: anchorElement.getAttribute("name") || anchorElement.getAttribute("anchorname") || undefined,
			x: new SVG.Number(anchorElement.getAttribute("x") ?? "0"),
			y: new SVG.Number(anchorElement.getAttribute("y") ?? "0"),
			isDefault:
				(anchorElement.getAttribute("isDefault") ?? anchorElement.getAttribute("isdefault"))?.toLowerCase() ===
				"true",
		}

		anchor.point = new SVG.Point(ensureInPx(anchor.x), ensureInPx(anchor.y))

		return anchor
	}

	public getOptionsFromOptionNames(options: string[]): SymbolOption[] {
		const result: SymbolOption[] = []

		function optionsEqual(opt1: SymbolOption, opt2: string): boolean {
			const optionReplaced = opt2.replaceAll(" ", "-")
			return (
				(opt1.displayName ? opt1.displayName.replaceAll(" ", "-") == optionReplaced : false) ||
				opt1.name.replaceAll(" ", "-") == optionReplaced
			)
		}

		for (const option of options) {
			let foundOption = this.possibleOptions.find((value) => optionsEqual(value, option))
			if (foundOption) {
				result.push(foundOption)
			} else {
				for (const enumOption of this.possibleEnumOptions) {
					foundOption = enumOption.options.find((value) => optionsEqual(value, option))
					if (foundOption) {
						result.push(foundOption)
						break
					}
				}
			}
		}

		return result
	}
	public getOptionsFromSymbolID(id: string): SymbolOption[] {
		const idSplit = id.split(this.tikzName.replaceAll(" ", "-"))[1]
		if (idSplit == "") {
			return []
		}
		const options: string[] = idSplit.split("_").slice(1)
		return this.getOptionsFromOptionNames(options)
	}
}
