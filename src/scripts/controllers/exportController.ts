import { Modal, Tooltip } from "bootstrap"
import {
	SelectionController,
	SelectionMode,
	MainController,
	SaveController,
	defaultStroke,
	defaultFill,
	TextProperty,
} from "../internal"
import { buildDrawingFile, embedDrawing, svgFileText } from "../utils/drawingFile"
import FileSaver from "file-saver"
import * as prettier from "prettier"
import * as SVG from "@svgdotjs/svg.js"
const parserXML = require("@prettier/plugin-xml").default

/**
 * The color `value` (for example `var(--bs-emphasis-color)`) has on the canvas now, as rgb(). A drawing turned into
 * an image does not see the page's CSS variables, so the export writes this color instead.
 */
function canvasColor(value: string): string {
	const canvas = document.getElementById("canvas")
	if (!canvas) {
		return value
	}
	const probe = document.createElementNS("http://www.w3.org/2000/svg", "g")
	probe.style.color = value
	canvas.appendChild(probe)
	const color = getComputedStyle(probe).color
	probe.remove()
	return color
}

/**
 * Contains export functions and controls the "exportModal" (~dialog).
 * @class
 */
export class ExportController {
	private static _instance: ExportController
	public static get instance(): ExportController {
		if (!ExportController._instance) {
			ExportController._instance = new ExportController()
		}
		return ExportController._instance
	}

	private modalElement: HTMLDivElement
	private modal: Modal
	private heading: HTMLHeadingElement
	private exportedContent: HTMLTextAreaElement
	private fileBasename: HTMLInputElement
	private fileExtension: HTMLInputElement
	private fileExtensionDropdown: HTMLUListElement
	private copyButton: HTMLDivElement
	private saveButton: HTMLButtonElement
	private pngOptions: HTMLDivElement
	private pngBackground: HTMLInputElement
	private saveInfo: HTMLDivElement

	private copyTooltip: Tooltip

	private defaultDisplay: string
	/** Removes the Copy, Save, and close listeners of the export the dialog shows, if it is open. */
	private detachDialog: (() => void) | null = null

	private usedIDs: Map<string, number>
	public createExportID(prefix = "N"): string {
		let currentID: number
		if (this.usedIDs.has(prefix)) {
			currentID = this.usedIDs.get(prefix)
			currentID++
		} else {
			currentID = 1
		}
		while (this.isIDUsed(prefix + currentID)) currentID++
		this.usedIDs.set(prefix, currentID)
		return prefix + currentID
	}

	private isIDUsed(id: string): boolean {
		for (const component of MainController.instance.circuitComponents) {
			// check if another component with the same name already exists
			if ("name" in component) {
				let name = component.name as TextProperty
				if (name.value == id) {
					return true
				}
			}
		}
		return false
	}

	/**
	 * Init the ExportController
	 */
	private constructor() {
		this.modalElement = document.getElementById("exportModal") as HTMLDivElement
		this.modal = new Modal(this.modalElement)
		this.heading = document.getElementById("exportModalLabel") as HTMLHeadingElement
		this.exportedContent = document.getElementById("exportedContent") as HTMLTextAreaElement
		this.fileBasename = document.getElementById("exportModalFileBasename") as HTMLInputElement
		this.fileExtension = document.getElementById("exportModalFileExtension") as HTMLInputElement
		this.fileExtensionDropdown = document.getElementById("exportModalFileExtensionDropdown") as HTMLUListElement
		this.copyButton = document.getElementById("copyExportedContent") as HTMLDivElement
		this.saveButton = document.getElementById("exportModalSave") as HTMLButtonElement
		this.pngOptions = document.getElementById("exportModalPngOptions") as HTMLDivElement
		this.pngBackground = document.getElementById("exportModalPngBackground") as HTMLInputElement
		this.saveInfo = document.getElementById("exportModalSaveInfo") as HTMLDivElement

		this.defaultDisplay = this.exportedContent.parentElement.style.display

		let copyButtonDefaultTooltipText = "Copy to clipboard!"
		this.copyButton.addEventListener("hidden.bs.tooltip", (evt) => {
			this.copyButton.setAttribute("data-bs-title", copyButtonDefaultTooltipText)
			this.copyTooltip.dispose()
			this.copyTooltip = new Tooltip(this.copyButton)
		})
		this.copyButton.setAttribute("data-bs-toggle", "tooltip")
		this.copyButton.setAttribute("data-bs-title", copyButtonDefaultTooltipText)
		this.copyTooltip = new Tooltip(this.copyButton)

		this.usedIDs = new Map<string, number>()
	}

	/**
	 * Save (Ctrl/⌘+S): the dialog with the file name, then an .svg file of the drawing with the drawing itself
	 * embedded, which Load reads back. It replaces the .json save file of earlier versions.
	 */
	saveDrawing() {
		this.heading.textContent = "Save"
		this.showContent("save")
		this.export([".svg"], () => {
			const filename = this.exportFilename()
			this.modal.hide()
			const { markup } = this.buildExportSvgMarkup(false, true)
			FileSaver.saveAs(new Blob([svgFileText(markup)], { type: "image/svg+xml;charset=utf-8" }), filename + ".svg")
		})
	}

	/** Show the text box with the Copy button (text exports), the PNG options, or the note of Save instead. */
	private showContent(kind: "text" | "png" | "save") {
		this.exportedContent.parentElement.style.display = kind == "text" ? this.defaultDisplay : "none"
		this.pngOptions.hidden = kind != "png"
		this.saveInfo.hidden = kind != "save"
	}

	/**
	 * The drawing as standalone SVG markup, and its box. Strokes and fills that follow the theme get fixed colors:
	 * black and white (the light theme, for documents), or with `screenColors` the colors they have on the canvas
	 * now. Colors set on a component stay as they are. `withDrawing`: the drawing itself goes into <metadata>
	 * (utils/drawingFile.ts), so Load reads the file back. The selection is the same afterwards.
	 */
	private buildExportSvgMarkup(screenColors = false, withDrawing = false): { markup: string; bbox: SVG.Box } {
		// read before the light-theme pass and the selection changes below
		const drawingFile =
			withDrawing ?
				buildDrawingFile(
					JSON.parse(JSON.stringify(SaveController.instance.saveData())),
					MainController.instance.designName.value ?? "",
					MainController.instance.darkMode ? "dark" : "light"
				)
			:	null
		const selected = SelectionController.instance.currentlySelectedComponents.filter((component) => component.isSelected)
		SelectionController.instance.selectAll()
		SelectionController.instance.deactivateSelection()

		const ink = screenColors ? canvasColor(defaultStroke) : "#000"
		const paper = screenColors ? canvasColor(defaultFill) : "#fff"
		let colorTheme = MainController.instance.darkMode
		if (!screenColors) {
			MainController.instance.darkMode = false
			MainController.instance.updateTheme()
		}

		let svgObj = new SVG.Svg()
		svgObj.node.style.fontSize = "10pt"
		svgObj.node.style.overflow = "visible"

		let defsMap: Map<string, SVG.Element> = new Map<string, SVG.Element>()
		let components: SVG.Element[] = []
		for (const instance of MainController.instance.circuitComponents) {
			components.push(instance.toSVG(defsMap))
		}

		if (defsMap.size > 0) {
			const defs = new SVG.Defs()
			for (const element of defsMap) {
				defs.add(element[1])
			}
			svgObj.add(defs)
		}

		for (const component of components) {
			svgObj.add(component)
		}

		for (const removeElement of svgObj.find(
			':is([fill-opacity="0"],[fill="none"],[fill="transparent"]):is([stroke-opacity="0"],[stroke="none"],[stroke-width="0"],[stroke="transparent"])'
		)) {
			removeElement.remove()
		}
		for (const removeClass of svgObj.find(".draggable")) {
			removeClass.removeClass("draggable")
		}

		let bbox = svgObj.bbox()
		if (bbox) {
			bbox.x -= 2
			bbox.y -= 2
			bbox.width += 4
			bbox.height += 4
			svgObj.viewbox(bbox)
			svgObj.attr({
				width: bbox.width,
				height: bbox.height,
			})
		}
		svgObj.node.setAttribute("xmlns", "http://www.w3.org/2000/svg")
		svgObj.node.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink")

		let tempDiv = document.createElement("div")
		tempDiv.appendChild(svgObj.node)
		tempDiv.innerHTML = tempDiv.innerHTML.replaceAll(defaultStroke, ink).replaceAll(defaultFill, paper)
		// HTML serialization writes a non-breaking space as &nbsp;, which XML does not define
		let markup = tempDiv.innerHTML.replaceAll("<br>", "<br/>").replaceAll("&nbsp;", "&#160;")
		tempDiv.remove()
		if (drawingFile) {
			markup = embedDrawing(markup, drawingFile)
		}

		SelectionController.instance.activateSelection()
		MainController.instance.darkMode = colorTheme
		MainController.instance.updateTheme()
		// selectAll and deactivateSelection above leave every component listed as selected and none marked
		SelectionController.instance.selectComponents(selected, SelectionMode.RESET)

		return { markup, bbox: bbox ?? new SVG.Box(0, 0, 1, 1) }
	}

	/**
	 * Shows the exportModal with the SVG code. The code carries the drawing too, so a file saved from it loads back.
	 */
	exportSVG() {
		this.heading.textContent = "Export SVG"
		this.showContent("text")
		const { markup } = this.buildExportSvgMarkup(false, true)
		prettier
			.format(markup, {
				parser: "xml",
				plugins: [parserXML],
				tabWidth: 4,
				singleAttributePerLine: true,
				xmlWhitespaceSensitivity: "preserve",
			})
			.then((textContent) => {
				this.exportedContent.rows = textContent.split("\n").length
				this.exportedContent.value = textContent
				const extensions = [".svg", ".txt"]
				this.export(extensions)
			})
	}

	/**
	 * Shows the dialog for a PNG: the file name and the Background option, which is off (transparent) each time the
	 * dialog opens. Save closes the dialog and downloads the PNG.
	 */
	exportPNG() {
		this.heading.textContent = "Export PNG"
		this.showContent("png")
		this.pngBackground.checked = false
		this.export([".png"], () => {
			const background = this.pngBackground.checked
			this.modal.hide()
			this.savePNG(background)
		})
	}

	/**
	 * Rasterize the drawing at 1200 dpi in the colors it has on screen and download it as a PNG. The image is
	 * transparent, or with `background` filled with the canvas color of the current theme.
	 */
	private savePNG(background: boolean) {
		const canvasElement = document.getElementById("canvas")
		const backgroundColor = background && canvasElement ? getComputedStyle(canvasElement).backgroundColor : null
		const filename = this.exportFilename()
		const { markup, bbox } = this.buildExportSvgMarkup(true)
		const cssPixelsPerInch = 96
		const dpi = 1200
		let scale = dpi / cssPixelsPerInch
		const maxDimension = 16384
		const rasterWidth = Math.max(1, bbox.width * scale)
		const rasterHeight = Math.max(1, bbox.height * scale)
		if (rasterWidth > maxDimension || rasterHeight > maxDimension) {
			scale *= Math.min(maxDimension / rasterWidth, maxDimension / rasterHeight)
		}

		const svgText = markup.includes("<?xml") ? markup : `<?xml version="1.0" encoding="UTF-8"?>\n${markup}`
		const svgBlob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" })
		const url = URL.createObjectURL(svgBlob)
		const image = new Image()
		image.onload = () => {
			const canvas = document.createElement("canvas")
			canvas.width = Math.max(1, Math.round(bbox.width * scale))
			canvas.height = Math.max(1, Math.round(bbox.height * scale))
			const context = canvas.getContext("2d")
			context.imageSmoothingEnabled = true
			context.imageSmoothingQuality = "high"
			context.globalAlpha = 1
			if (backgroundColor) {
				context.fillStyle = backgroundColor
				context.fillRect(0, 0, canvas.width, canvas.height)
			}
			context.setTransform(scale, 0, 0, scale, 0, 0)
			context.drawImage(image, 0, 0, bbox.width, bbox.height)
			canvas.toBlob((pngBlob) => {
				URL.revokeObjectURL(url)
				if (!pngBlob) {
					return
				}
				FileSaver.saveAs(pngBlob, filename + ".png")
			}, "image/png")
		}
		image.onerror = () => {
			URL.revokeObjectURL(url)
		}
		image.src = url
	}

	/** The file name without extension: the name field, else the design name, with only letters and digits. */
	private exportFilename(): string {
		return (
			(this.fileBasename.value.trim() || MainController.instance.designName.value).replace(/[^a-z0-9]/gi, "_") ||
			"Circuit"
		)
	}

	/** Show the dialog. Save writes the text box to a file, or runs `save` when given. */
	private export(extensions: string[], save?: () => void) {
		// another export opened while the dialog is still open: drop the listeners of the one before
		this.detachDialog?.()
		// copy text and adjust tooltip for feedback
		const copyText = () => {
			navigator.clipboard.writeText(this.exportedContent.value).then(() => {
				this.copyButton.setAttribute("data-bs-title", "Copied!")
				this.copyTooltip.dispose()
				this.copyTooltip = new Tooltip(this.copyButton)
				this.copyTooltip.show()
			})
		}
		// create listeners
		const saveFile =
			save ??
			(() => {
				FileSaver.saveAs(
					new Blob([this.exportedContent.value], { type: "text/x-tex;charset=utf-8" }),
					this.exportFilename() + this.fileExtension.value
				)
			})
		const hideListener = () => {
			this.exportedContent.value = "" // free memory
			this.showContent("text")
			this.fileExtensionDropdown.replaceChildren()
			this.detachDialog?.()
		}
		this.detachDialog = () => {
			this.copyButton.removeEventListener("click", copyText)
			this.saveButton.removeEventListener("click", saveFile)
			// "once" is not always supported:
			this.modalElement.removeEventListener("hidden.bs.modal", hideListener)
			this.detachDialog = null
		}

		this.modalElement.addEventListener("hidden.bs.modal", hideListener, {
			passive: true,
			once: true,
		})

		// create extension select list
		this.fileExtension.value = extensions[0]
		this.fileExtensionDropdown.replaceChildren(
			...extensions.map((ext) => {
				const link = document.createElement("a")
				link.textContent = ext
				link.classList.add("dropdown-item")
				link.addEventListener("click", () => (this.fileExtension.value = ext), {
					passive: true,
				})
				const listElement = document.createElement("li")
				listElement.appendChild(link)
				return listElement
			})
		)

		// add listeners & show modal
		this.copyButton.addEventListener("click", copyText, { passive: true })
		this.saveButton.addEventListener("click", saveFile, { passive: true })

		this.modal.show()
	}
}
