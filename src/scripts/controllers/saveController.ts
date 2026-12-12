import { Modal } from "bootstrap"
import {
	type AnnotationMode,
	SelectionController,
	Undo,
	ExportController,
	ComponentSaveObject,
	CircuitComponent,
	SelectionMode,
	MainController,
	DrawingSettings,
	EnvironmentVariableController,
	invertMonochromeColorsInJson,
} from "../internal"
import { version } from "../../../package.json"
import { LoadError, drawingElement, drawingNamespace, ownDrawingText, readDrawingFile } from "../utils/drawingFile"

/** The text of the drawing element in SVG markup (utils/drawingFile.ts), or null when it has none. */
function embeddedDrawingText(markup: string): string | null {
	const parsed = new DOMParser().parseFromString(markup, "image/svg+xml")
	if (parsed.getElementsByTagName("parsererror").length == 0) {
		const element = parsed.getElementsByTagNameNS(drawingNamespace, drawingElement)[0]
		if (element) {
			return element.textContent
		}
	}
	// a picture the parser refuses can still hold the drawing as eng-draw wrote it
	return ownDrawingText(markup)
}

// bump this if something is removed or adjusted in how the save file is formatted. (No change necessary if something is added)
export let currentSaveVersion = "0.1"

export type SaveFileFormat = {
	annotationMode?: AnnotationMode
	version: string
	tikzSettings: DrawingSettings
	components: ComponentSaveObject[]
}

export let emtpySaveState: SaveFileFormat = {
	version: currentSaveVersion,
	tikzSettings: {} as DrawingSettings,
	components: [],
}

/**
 * Saving and loading drawings. Save writes an .svg file with the drawing embedded (ExportController.saveDrawing);
 * Load reads those files and the .json save files of earlier versions.
 */
export class SaveController {
	private static _instance: SaveController
	public static get instance(): SaveController {
		if (!SaveController._instance) {
			SaveController._instance = new SaveController()
		}
		return SaveController._instance
	}

	private loadModal: Modal
	private modalElement: HTMLDivElement

	private loadInput: HTMLInputElement
	private loadMessage: HTMLSpanElement

	private loadButton: HTMLButtonElement

	private loadArea: HTMLDivElement
	private loadAreaBackground: HTMLDivElement

	public currentlyLoadedSaveVersion: string = currentSaveVersion

	private constructor() {
		this.modalElement = document.getElementById("loadModal") as HTMLDivElement
		this.loadModal = new Modal(this.modalElement)
		this.loadInput = document.getElementById("file-input") as HTMLInputElement
		this.loadMessage = document.getElementById("load-message")
		this.loadButton = document.getElementById("loadJSONButton") as HTMLButtonElement
		this.loadArea = document.getElementById("dragdroparea") as HTMLDivElement
		this.loadAreaBackground = document.getElementById("dragdropbackground") as HTMLDivElement

		const opacity0 = () => {
			this.loadAreaBackground.style.opacity = "0"
		}

		this.loadArea.addEventListener("dragenter", (ev) => {
			this.loadAreaBackground.style.opacity = "0.3"
		})
		this.loadArea.addEventListener("dragleave", opacity0)
		this.loadArea.addEventListener("drop", opacity0)
	}

	/** The save data of the drawing: what an .svg file embeds (and what an .json save file held). */
	saveData(): SaveFileFormat {
		return {
			version: currentSaveVersion,
			tikzSettings: EnvironmentVariableController.instance.toJson(),
			annotationMode: MainController.instance.annotationMode,
			components: MainController.instance.circuitComponents
				.filter((component) => !component.annotationRole)
				.map((component) => component.toJson()),
		}
	}

	save() {
		ExportController.instance.saveDrawing()
	}

	load() {
		//open modal for file selection
		this.loadModal.show()

		const changeText = (() => {
			let file = this.loadInput.files[0]
			if (file) {
				this.loadMessage.textContent = this.loadInput.value.split("\\").pop()
			} else {
				this.loadMessage.textContent = "No file selected"
			}
		}).bind(this)

		const loadFile = (() => {
			let file = this.loadInput.files[0]

			if (file) {
				var reader = new FileReader()
				reader.readAsText(file, "UTF-8")
				reader.onload = (evt) => {
					let inputstring = evt.target.result instanceof ArrayBuffer ? "" : evt.target.result
					let loaded: ReturnType<typeof readDrawingFile>
					try {
						loaded = readDrawingFile(inputstring, embeddedDrawingText)
					} catch (error) {
						this.loadMessage.textContent =
							error instanceof LoadError ? error.message : "This file is not an eng-draw drawing."
						return
					}
					if (loaded.svg) {
						const { drawing, designName, theme } = loaded.file
						if (theme === "dark") {
							// normalize the colors of older dark-mode drawing files for the light canvas
							invertMonochromeColorsInJson(drawing)
						}
						MainController.instance.designName.updateValue(designName, true, true)
						this.loadFromJSON(drawing as SaveFileFormat, true)
						this.loadModal.hide()
						return
					}
					const input = (loaded as { saveData: unknown }).saveData as SaveFileFormat
					if (typeof input !== "object" || input === null) {
						this.loadMessage.textContent = "This file is not an eng-draw drawing."
						return
					}
					if (!("version" in input)) {
						alert(
							"This file uses the save format of CircuiTikZ Designer 0.6 or older. Save the drawing again (an .svg file) " +
								"to keep it in the current format (save data version " +
								currentSaveVersion +
								", from CircuiTikZ Designer " +
								version +
								"); files in the older format may stop loading."
						)
					}
					this.loadFromJSON(input, true)
					this.loadModal.hide()
				}
				reader.onerror = (evt) => {
					this.loadMessage.textContent = "error reading file"
				}
			}
		}).bind(this)

		this.loadInput.addEventListener("change", changeText)

		this.loadButton.addEventListener("click", loadFile)

		const hideListener = (() => {
			this.loadInput.removeEventListener("change", changeText)
			this.loadButton.removeEventListener("click", loadFile)
			// "once" is not always supported:
			this.modalElement.removeEventListener("hidden.bs.modal", hideListener)
		}).bind(this)

		this.modalElement.addEventListener("hidden.bs.modal", hideListener, {
			passive: true,
			once: true,
		})
	}

	/** Replace the drawing with the components of `saveFile`; the existing components are removed first. */
	loadFromJSON(saveFile: SaveFileFormat, selectComponents = false) {
		MainController.instance.cancelPreview()
		MainController.instance.annotationMode = saveFile.annotationMode
		SelectionController.instance.selectAll()
		SelectionController.instance.removeSelection()

		let components = []

		if (!("version" in saveFile)) {
			// old file format
			this.currentlyLoadedSaveVersion = ""
			//@ts-ignore
			for (const component of saveFile) {
				let c = SaveController.fromJson(component)
				if (c) {
					components.push(c)
				}
			}
		} else {
			this.currentlyLoadedSaveVersion = saveFile.version

			EnvironmentVariableController.instance.fromJson(saveFile.tikzSettings)

			for (const component of saveFile.components) {
				let c = SaveController.fromJson(component)
				if (c) {
					components.push(c)
				}
			}
		}

		if (selectComponents) {
			SelectionController.instance.deactivateSelection()
			SelectionController.instance.activateSelection()
			SelectionController.instance.selectComponents(components, SelectionMode.RESET)
		}
		Undo.addState()
		this.currentlyLoadedSaveVersion = currentSaveVersion
	}

	static fromJson(saveJson: ComponentSaveObject): CircuitComponent {
		return CircuitComponent.fromJson(saveJson)
	}
}
