import * as SVG from "@svgdotjs/svg.js"
import { Dropdown, Tooltip } from "bootstrap"
import "../utils/impSVGNumber"
import { waitForElementLoaded } from "../utils/domWatcher"
import { setUpAboutCard } from "../utils/aboutCard"
import hotkeys from "hotkeys-js"

import {
	CanvasController,
	ExportController,
	SelectionController,
	SaveController,
	Undo,
	invertMonochromeColorsInJson,
	CopyPaste,
	PropertyController,
	CircuitComponent,
	ComponentPlacer,
	NodeSymbolComponent,
	PathSymbolComponent,
	WireComponent,
	ComponentSymbol,
	ComponentSaveObject,
	EraseController,
	RectangleComponent,
	EllipseComponent,
	defaultStroke,
	defaultFill,
	GroupSaveObject,
	GroupComponent,
	WireDirection,
	WireSaveObject,
	memorySizeOf,
	SaveFileFormat,
	emtpySaveState,
	loadTextConverter,
	TextProperty,
	PropertyEditorController,
	annotateDrawing,
	clearAnnotations,
} from "../internal"
import { symbolTemplate } from "../utils/symbolTemplates"
import { libraryGlyphPt, libraryStrokePx, librarySymbolScale } from "../utils/libraryScale"
import { placeMathJax } from "../utils/textHelper"
import { ieeeGateLayout } from "../utils/ieeeGateGeometry"
import {
	pickerDisplayName,
	pickerGroupId,
	pickerGroupName,
	pickerGroupOrder,
	pickerSearchData,
	pickerSymbolOrder,
	symbolInPicker,
} from "../utils/symbolCatalog"
import { atLeastBreakpoint, uiScale } from "../utils/uiScale"

type TabState = {
	id: number
	open: string
	data: SaveFileFormat
	settings: CanvasSettings
	designName?: string
	appearanceVersion?: 1
}

export type MessageData = {
	type: string
	from: number
	payload?: any
}

export type CanvasSettings = {
	gridVisible?: boolean
	majorGridSizecm?: number
	majorGridSubdivisions?: number
	viewBox?: SVG.Box
	viewZoom?: number
}

export enum Modes {
	DRAG_PAN,
	COMPONENT,
	ERASE,
}

// TODO Test
// TODO redo comments

export class MainController {
	private static _instance: MainController
	public static get instance(): MainController {
		if (!MainController._instance) {
			MainController._instance = new MainController()
		}
		return MainController._instance
	}

	// controllers
	canvasController: CanvasController

	symbolsSVG: SVG.Svg
	symbols: ComponentSymbol[]

	private tabID = -1

	/** The id of the stored tab this page shows; -1 until it is chosen. */
	public get currentTabID() {
		return this.tabID
	}

	mode = Modes.DRAG_PAN

	private modeSwitchButtons = {
		modeStraightLine: null as HTMLElement,
		modeDrawLine: null as HTMLElement,
		modeText: null as HTMLElement,
		modeStraightArrow: null as HTMLElement,
		modeEllipse: null as HTMLElement,
		modeConnectedTerminal: null as HTMLElement,
		modeJunction: null as HTMLElement,
		modeEraser: null as HTMLElement,
	}

	private activePlacementTool: string | null = null

	initPromise: Promise<any>
	isInitDone: boolean = false

	circuitComponents: CircuitComponent[] = []
	// instances: ComponentInstance[] = [];
	// lines: Line[] = [];

	isMac = false
	selectionController: SelectionController

	broadcastChannel: BroadcastChannel

	public designName: TextProperty

	private db: IDBDatabase

	/**
	 * Init the app.
	 */
	private constructor() {
		MainController._instance = this
		this.isMac = window.navigator.userAgent.toUpperCase().indexOf("MAC") >= 0
		this.broadcastChannel = new BroadcastChannel("circuitikz-designer")

		document.documentElement.setAttribute("data-bs-theme", "light")

		let mathJaxPromise = this.loadMathJax()
		let canvasPromise = this.initCanvas()
		let symbolsDBPromise = this.initSymbolDB()
		let fontPromise = loadTextConverter()

		const fileExportName = document.getElementById("exportModalFileBasename") as HTMLInputElement
		this.designName = new TextProperty("Drawing name", "")
		this.designName.addChangeListener(() => {
			document.title = this.designName.value + (this.designName.value ? " - " : "") + "eng-draw"
			fileExportName.placeholder =
				MainController.instance.designName.value.replace(/[^a-z0-9]/gi, "_") || "Drawing"

			let tabsObjectStore = MainController.instance.db.transaction("tabs", "readwrite").objectStore("tabs")
			tabsObjectStore.get(this.tabID).onsuccess = function (event) {
				const data = (event.target as IDBRequest).result as TabState
				data.designName = MainController.instance.designName.value
				tabsObjectStore.put(data)
				MainController.instance.sendBroadcastMessage("update")
			}
		})

		this.initModeButtons()
		setUpAboutCard()
		this.layoutHeader()
		window.addEventListener("resize", () => this.layoutHeader())
		const headerLayoutObserver = new ResizeObserver(() => this.layoutHeader())
		for (const selector of [
			"header.navbar",
			"header.navbar .navbar-brand",
			"#propertiesContainer",
			"#canvasContainer",
		]) {
			const element = document.querySelector(selector)
			if (element) {
				headerLayoutObserver.observe(element)
			}
		}
		document.fonts.ready.then(() => this.layoutHeader())

		this.updateTooltips()

		// init exporting (Export SVG code has only its shortcut, Ctrl/⌘+Shift+E: Save writes an .svg file)
		ExportController.instance

		const exportPNGButton: HTMLButtonElement = document.getElementById("exportPNGButton") as HTMLButtonElement
		exportPNGButton.addEventListener("click", ExportController.instance.exportPNG.bind(ExportController.instance), {
			passive: true,
		})

		// init save and load
		SaveController.instance
		const saveButton: HTMLButtonElement = document.getElementById("saveButton") as HTMLButtonElement
		saveButton.addEventListener("click", SaveController.instance.save.bind(SaveController.instance), {
			passive: true,
		})

		const loadButton: HTMLButtonElement = document.getElementById("loadButton") as HTMLButtonElement
		loadButton.addEventListener("click", SaveController.instance.load.bind(SaveController.instance), {
			passive: true,
		})

		const annotationModes = ["annotateRows", "annotateColumns", "annotateOff"]
		const setAnnotationMode = (id: string) => {
			for (const buttonId of annotationModes) {
				const button = document.getElementById(buttonId)
				const on = buttonId === id
				button?.classList.toggle("active", on)
				button?.setAttribute("aria-pressed", on ? "true" : "false")
			}
		}
		document.getElementById("annotateRows")?.addEventListener("click", () => {
			annotateDrawing("rows")
			setAnnotationMode("annotateRows")
		})
		document.getElementById("annotateColumns")?.addEventListener("click", () => {
			annotateDrawing("columns")
			setAnnotationMode("annotateColumns")
		})
		document.getElementById("annotateOff")?.addEventListener("click", () => {
			clearAnnotations(MainController.instance.circuitComponents)
			setAnnotationMode("annotateOff")
		})

		canvasPromise.then(() => {
			EraseController.instance
			SelectionController.instance
			PropertyController.instance
			ComponentPlacer.instance
		})
		this.initPromise = Promise.all([canvasPromise, symbolsDBPromise, mathJaxPromise, fontPromise]).then(() => {
			document.getElementById("loadingSpinner")?.classList.add("d-none")
			this.initShortcuts()

			// Prevent "normal" browser menu
			document.getElementById("canvas").addEventListener(
				"contextmenu",
				(evt) => {
					evt.preventDefault()
					if (this.mode == Modes.COMPONENT) this.switchMode(Modes.DRAG_PAN)
				},
				{ passive: false }
			)

			PropertyEditorController.instance
			this.addSaveStateManagement()

			// prepare symbolDB for colorTheme and per-instance currentColor
			for (const symbol of this.symbolsSVG.defs().node.querySelectorAll("symbol")) {
				this.preprocessSymbolColors(symbol)
			}
			this.installLibraryGlyphs()
			this.initComponentMenu()

			PropertyController.instance.update()
			this.isInitDone = true
		})
	}

	private allTooltips: Tooltip[] = []
	public updateTooltips() {
		var isMobile = window.matchMedia(`only screen and (max-width: ${760 * uiScale}px)`).matches
		//enable tooltips globally
		const tooltipTriggerList = document.querySelectorAll(
			'[data-bs-toggle="tooltip"],[data-bs-toggle-second="tooltip"]'
		)
		for (const tooltip of this.allTooltips) {
			tooltip.dispose()
		}
		if (isMobile) {
			this.allTooltips = [...tooltipTriggerList].map(
				(tooltipTriggerEl) =>
					new Tooltip(tooltipTriggerEl, {
						fallbackPlacements: [], //always show them exactly where defined
						trigger: "manual",
					})
			)
		} else {
			this.allTooltips = [...tooltipTriggerList].map(
				(tooltipTriggerEl) =>
					new Tooltip(tooltipTriggerEl, {
						fallbackPlacements: [], //always show them exactly where defined
						delay: { show: 1000, hide: 0 },
					})
			)
		}
	}

	private async loadMathJax() {
		var promise = new Promise((resolve) => {
			if (!("MathJax" in window)) {
				;(window as any).MathJax = {
					tex: {
						inlineMath: { "[+]": [["$", "$"]] },
					},
				}
			}
			var script = document.createElement("script")
			script.src = "https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js"
			document.head.appendChild(script)

			script.addEventListener(
				"load",
				function () {
					resolve("")
				},
				false
			)
		})
		return promise
	}

	/**
	 * handle tabs and save state management
	 */
	private addSaveStateManagement() {
		// remove old localStorage data
		localStorage.removeItem("currentProgress")
		localStorage.removeItem("circuit2tikz-designer-grid")
		localStorage.removeItem("circuitikz-designer-grid")
		localStorage.removeItem("circuitikz-designer-saveState")
		sessionStorage.removeItem("circuitikz-designer-tabID")

		const defaultSettings: CanvasSettings = {}

		const IDBrequest = indexedDB.open("circuitikz-designer-db", 1)
		IDBrequest.onerror = function (event) {
			console.error("IndexedDB error")
			console.error(event)
		}
		IDBrequest.onupgradeneeded = function (event) {
			MainController.instance.db = (event.target as IDBOpenDBRequest).result
			if (!MainController.instance.db.objectStoreNames.contains("tabs")) {
				const objectStore = MainController.instance.db.createObjectStore("tabs", { keyPath: "id" })
				objectStore.createIndex("open", "open", { unique: false })
			}
		}
		IDBrequest.onsuccess = function (event) {
			MainController.instance.db = (event.target as IDBOpenDBRequest).result

			window.addEventListener("visibilitychange", (ev) => {
				if (document.visibilityState == "hidden") {
					MainController.instance.saveCurrentState(false)
				}
			})

			window.addEventListener("beforeunload", (ev) => {
				MainController.instance.saveCurrentState()
			})

			// the URL of the current page
			var url = new URL(window.location.href)
			// check if a tabID is requested in the URL, otherwise use the first closed tab
			var requestedID = parseInt(url.searchParams.get("tabID"))
			let tabsObjectStore = MainController.instance.db.transaction("tabs", "readwrite").objectStore("tabs")

			tabsObjectStore.getAll().onsuccess = function (event) {
				let allTabs: TabState[] = (event.target as IDBRequest).result
				const legacyDark =
					(localStorage.getItem("circuitikz-designer-theme") ??
						(window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark"
				for (const tab of allTabs) {
					if (tab.appearanceVersion !== 1) {
						if (legacyDark) invertMonochromeColorsInJson(tab.data)
						tab.appearanceVersion = 1
						tabsObjectStore.put(tab)
					}
				}

				if (Number.isNaN(requestedID)) {
					// no tabID is requested in the URL, so we need to find the first closed tab
					requestedID = allTabs.find((tab) => tab.open == "false")?.id ?? -1

					if (requestedID < 0) {
						// no closed tab found, use the next available ID
						requestedID = 0
						while (allTabs.find((tab) => tab.id == requestedID)) {
							requestedID++
						}
					}
				}

				let requestedTab = allTabs.find((tab) => tab.id == requestedID)
				if (requestedTab) {
					// if the requested tab is closed, open it
					requestedTab.open = "true"
					MainController.instance.tabID = requestedTab.id
					MainController.instance.designName.updateValue(requestedTab.designName ?? "", true, true)
					CanvasController.instance.setSettings(requestedTab.settings)
					SaveController.instance.loadFromJSON(requestedTab.data)
					tabsObjectStore.put(requestedTab).onsuccess = (event) => {
						MainController.instance.sendBroadcastMessage("update")
					}
				} else {
					// requested tab not found, so we create a new one
					const newEntry: TabState = {
						appearanceVersion: 1,
						id: requestedID,
						open: "true",
						data: emtpySaveState,
						settings: defaultSettings,
					}
					MainController.instance.tabID = requestedID
					tabsObjectStore.add(newEntry).onsuccess = (event) => {
						// as soon as the tab is created and saved in the db, we can notify the other tabs
						MainController.instance.sendBroadcastMessage("update")
					}
				}
			}
		}

		//settings modal
		const settingsModalEl = document.getElementById("tabManagementModal") as HTMLDivElement
		const settingsTableBody = document.getElementById("tabManagementTableBody") as HTMLTableSectionElement

		settingsModalEl.addEventListener("show.bs.modal", (event) => {
			this.saveCurrentState(false)
			let tabsObjectStoreRead = MainController.instance.db.transaction("tabs").objectStore("tabs")

			tabsObjectStoreRead.getAll().onsuccess = function (event) {
				const currentData = (event.target as IDBRequest).result as TabState[]
				let totalSize = 0

				// One row per tab, laid out like the drawing list: the drawing's name with its components, size, and
				// state, then its buttons. This tab first, then the other open tabs, then the closed ones.
				const rank = (tab: TabState) =>
					tab.id == MainController.instance.tabID ? 0
					: tab.open == "true" ? 1
					: 2
				const rows = [...currentData]
					.sort((a, b) => rank(a) - rank(b) || a.id - b.id)
					.map((tabData) => {
						const size = memorySizeOf(tabData.data)
						totalSize += size
						const components = countComponents(tabData.data.components)
						const name = (tabData.designName ?? "").trim() || "Untitled drawing"
						const here = tabData.id == MainController.instance.tabID
						const open = tabData.open != "false"

						const row = document.createElement("tr")
						row.dataset.tabId = String(tabData.id)
						const drawing = row.appendChild(document.createElement("td"))
						drawing.className = "drawing"
						drawing.title = name
						const nameLine = drawing.appendChild(document.createElement("div"))
						nameLine.className = "name"
						nameLine.textContent = name
						const countLine = drawing.appendChild(document.createElement("div"))
						countLine.className = "count"
						countLine.textContent =
							components + " component" + (components == 1 ? "" : "s") + " · " + sizeString(size)
						const stateLine = drawing.appendChild(document.createElement("div"))
						stateLine.className = here ? "here" : "state"
						stateLine.textContent =
							here ? "This tab"
							: open ? "Open in another browser tab"
							: "Closed"

						const actions = row.appendChild(document.createElement("td"))
						actions.className = "actions"
						const button = (label: string, classes: string, title: string, onClick: () => void) => {
							const element = actions.appendChild(document.createElement("button"))
							element.type = "button"
							element.className = "btn btn-sm " + classes
							element.textContent = label
							element.title = title
							element.addEventListener("click", onClick)
						}
						if (!open) {
							button("Open", "btn-primary", "Open this drawing in a new browser tab", () => {
								// set the data in the object store to open
								let allOpen = true
								for (let index = 0; index < tabData.id; index++) {
									// current data will not be stale since the tab management gets updated immediately when something changes
									let current = currentData.find((tab) => tab.id == index)
									if (current) {
										allOpen = allOpen && current.open == "true"
									} else {
										allOpen = false
									}
								}
								if (allOpen) {
									// if possible, don't use the tabID parameter
									window.open(".", "_blank")
								} else {
									window.open(".?tabID=" + tabData.id, "_blank")
								}
							})
							button("Delete", "btn-outline-danger", "Delete this closed tab and its drawing", () => {
								let tabsObjectStore = MainController.instance.db
									.transaction("tabs", "readwrite")
									.objectStore("tabs")
								tabsObjectStore.delete(tabData.id).onsuccess = function () {
									settingsModalEl.dispatchEvent(new Event("show.bs.modal"))
									MainController.instance.sendBroadcastMessage("update")
								}
							})
						} else if (!here) {
							button(
								"Highlight",
								"btn-primary",
								"Make that browser tab flash, so you can find it",
								() => {
									// send a message to the broadcast channel to show the tab
									MainController.instance.sendBroadcastMessage("show", tabData.id)
								}
							)
						}
						return row
					})
				settingsTableBody.replaceChildren(...rows)

				// a new browser tab opens the first closed tab, or a new one
				const newTabButton = document.getElementById("tabManagementNewTab") as HTMLButtonElement
				newTabButton.onclick = () => {
					// set the data in the object store to open
					let requestedID = 0
					let allOpen = true
					while (true) {
						// continue until no tab is found
						let tab = currentData.find((tab) => tab.id == requestedID)

						if (tab) {
							requestedID++
							allOpen = allOpen && tab.open == "true"
						} else {
							break
						}
					}
					if (allOpen) {
						// if possible, don't use the tabID parameter
						window.open(".", "_blank")
					} else {
						window.open(".?tabID=" + requestedID, "_blank")
					}
				}

				document.getElementById("storageUsed").innerHTML = sizeString(totalSize)
			}
		})

		document.getElementById("probeRefresh").addEventListener("click", () => {
			// set all open states in indexedDB to false, then send a probe message to all tabs
			let tabsObjectStore = MainController.instance.db.transaction("tabs", "readwrite").objectStore("tabs")
			tabsObjectStore.getAll().onsuccess = function (event) {
				let allTabs: TabState[] = (event.target as IDBRequest).result

				let requests: IDBRequest[] = []
				for (const tab of allTabs) {
					if (tab.id == MainController.instance.tabID) {
						// skip this tab
						continue
					}
					if (tab.open == "true") {
						// set the tab to closed in the db, but keep the data (even if the tab is empty)
						tab.open = "false"
						requests.push(tabsObjectStore.put(tab))
					} else {
						// if the tab is already closed and has no data, delete the entry (keeps the db clean)
						if (tab.data.components.length == 0) {
							requests.push(tabsObjectStore.delete(tab.id))
						}
					}
				}
				Promise.all(
					requests.map(
						(r) =>
							new Promise((res, rej) => {
								r.onsuccess = () => res(true)
								r.onerror = () => rej()
							})
					)
				).then(() => {
					// after all tabs are closed (in the db, not the tab in the browser), send a probe message to all tabs
					// this will cause all open tabs to set their state to open=true again
					settingsModalEl.dispatchEvent(new Event("show.bs.modal"))
					setTimeout(() => {
						MainController.instance.sendBroadcastMessage("probe")
					}, 10)
				})
			}
		})

		const favicon = document.getElementById("favicon") as HTMLLinkElement
		const faviconLink = favicon.href
		const faviconAlternate = document.getElementById("faviconAlternate") as HTMLLinkElement
		const alternateLink = faviconAlternate.href
		faviconAlternate.href = " "
		faviconAlternate.disabled = true

		this.broadcastChannel.onmessage = (event) => {
			const msg = event.data as MessageData

			if (msg.type == "show") {
				const tabID = parseInt(msg.payload) // get the tabID
				if (tabID == MainController.instance.tabID) {
					const oldTitle = document.title

					let alternateFavicon = true
					const switchFavicon = () => {
						if (alternateFavicon) {
							favicon.href = alternateLink
							document.title = "Click here!"
						} else {
							favicon.href = faviconLink
							document.title = oldTitle
						}
						alternateFavicon = !alternateFavicon
					}
					const interval = setInterval(switchFavicon, 1100)
					switchFavicon()

					// Stop flashing if tab becomes visible
					document.addEventListener("visibilitychange", () => {
						if (!document.hidden) {
							clearInterval(interval)
							alternateFavicon = false
							switchFavicon()
						}
					})
				}
			} else if (msg.type == "update") {
				if (settingsModalEl.classList.contains("show")) {
					settingsModalEl.dispatchEvent(new Event("show.bs.modal"))
				}
			} else if (msg.type == "clipboard") {
				CopyPaste.setClipboard(msg.payload)
			} else if (msg.type == "probe") {
				// also respond with the orginal sender as the payload
				this.sendBroadcastMessage("probe-response", msg.from)
			} else if (msg.type == "probe-response") {
				if (msg.payload != this.tabID) {
					// only handle response if the orignal probe message came from this tab
					return
				}

				// set the indexedDB entry with tabID msg.tabID to open=true
				let tabsObjectStore = MainController.instance.db.transaction("tabs", "readwrite").objectStore("tabs")
				tabsObjectStore.get(msg.from).onsuccess = function (event) {
					const data = (event.target as IDBRequest).result as TabState
					if (data) {
						data.open = "true"
						tabsObjectStore.put(data).onsuccess = function () {
							MainController.instance.sendBroadcastMessage("update")
						}
					}
				}
				if (settingsModalEl.classList.contains("show")) {
					settingsModalEl.dispatchEvent(new Event("show.bs.modal"))
				}
			}
			return false
		}

		function sizeString(size: number) {
			if (size < 1024) {
				return size + " B"
			} else if (size < 1024 * 1024) {
				return (size / 1024).toFixed(2) + " KB"
			} else if (size < 1024 * 1024 * 1024) {
				return (size / (1024 * 1024)).toFixed(2) + " MB"
			} else {
				return (size / (1024 * 1024 * 1024)).toFixed(2) + " GB"
			}
		}

		function countComponents(data: ComponentSaveObject[]) {
			let count = 0
			for (const component of data) {
				if (component.type == "group") {
					count += countComponents((component as GroupSaveObject).components)
				}
				count++
			}
			return count
		}
	}

	public sendBroadcastMessage(type: string, payload?: any) {
		const broadcastMessage: MessageData = {
			type: type,
			from: this.tabID,
		}
		if (payload != undefined) {
			broadcastMessage.payload = payload
		}
		this.broadcastChannel.postMessage(broadcastMessage)
	}

	public saveCurrentState(closeTab = true) {
		Undo.addState()
		let tabsObjectStore = MainController.instance.db.transaction("tabs", "readwrite").objectStore("tabs")
		tabsObjectStore.get(this.tabID).onsuccess = function (event) {
			const data = (event.target as IDBRequest).result as TabState
			if (!data) {
				// no tab yet: the database is still choosing the tab
				return
			}
			if (closeTab) {
				data.open = "false"
			}
			data.data = Undo.getCurrentState()
			data.appearanceVersion = 1
			if (data.data.components.length > 0) {
				data.settings.gridVisible = CanvasController.instance.gridVisible
				data.settings.majorGridSizecm = CanvasController.instance.majorGridSizecm
				data.settings.majorGridSubdivisions = CanvasController.instance.majorGridSubdivisions
				data.settings.viewBox = CanvasController.instance.canvas.viewbox()
				data.settings.viewZoom = CanvasController.instance.currentZoom
				data.designName = MainController.instance.designName.value || undefined
				tabsObjectStore.put(data).onsuccess = function () {
					MainController.instance.sendBroadcastMessage("update")
				}
			} else {
				if (closeTab) {
					// if no data is present, delete the entry (keeps the db clean)
					tabsObjectStore.delete(MainController.instance.tabID).onsuccess = function () {
						MainController.instance.sendBroadcastMessage("update")
					}
				}
			}
		}
	}

	/**
	 * initialises keyboard shortcuts
	 */
	private initShortcuts() {
		//flip selection
		hotkeys("shift+x", () => {
			if (this.mode == Modes.COMPONENT) {
				ComponentPlacer.instance.placeFlip(true)
			} else {
				if (SelectionController.instance.hasSelection()) {
					SelectionController.instance.flipSelection(true)
					Undo.addState()
				}
			}
			return false
		})
		hotkeys("shift+y", () => {
			if (this.mode == Modes.COMPONENT) {
				ComponentPlacer.instance.placeFlip(false)
			} else {
				if (SelectionController.instance.hasSelection()) {
					SelectionController.instance.flipSelection(false)
					Undo.addState()
				}
			}
			return false
		})

		// select everything
		hotkeys("ctrl+a,command+a", () => {
			SelectionController.instance.selectAll()
			return false
		})

		//undo/redo
		hotkeys("ctrl+z,command+z", () => {
			Undo.undo()
			return false
		})
		hotkeys("ctrl+y,ctrl+shift+z,command+shift+z", () => {
			Undo.redo()
			return false
		})
		document.getElementById("undoButton").addEventListener("click", () => Undo.undo())
		document.getElementById("redoButton").addEventListener("click", () => Undo.redo())

		//copy/paste
		hotkeys("ctrl+c,command+c", () => {
			CopyPaste.copy()
			return false
		})
		hotkeys("ctrl+v,command+v", () => {
			CopyPaste.paste()
			return false
		})
		hotkeys("m", (ev) => {
			const tag = (ev.target as HTMLElement)?.tagName
			if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
				return
			}
			if (this.mode == Modes.COMPONENT) {
				return false
			}
			if (SelectionController.instance.hasSelection()) {
				SelectionController.instance.startMoveMode()
			}
			return false
		})
		hotkeys("ctrl+x,command+x", () => {
			CopyPaste.cut()
			return false
		})

		//save/load
		hotkeys("ctrl+s,command+s", () => {
			SaveController.instance.save()
			return false
		})
		hotkeys("ctrl+o,command+o", () => {
			SaveController.instance.load()
			return false
		})
		hotkeys("ctrl+shift+e,command+shift+e", () => {
			ExportController.instance.exportSVG()
			return false
		})
		hotkeys("ctrl+shift+p,command+shift+p", () => {
			ExportController.instance.exportPNG()
			return false
		})

		// mode change
		hotkeys("a,q", () => {
			document.getElementById("addComponentButton").dispatchEvent(new MouseEvent("click"))
			return false
		})
		hotkeys("esc", () => {
			Dropdown.getInstance(document.getElementById("addComponentButton"))?.hide()
			if (SelectionController.instance.isInMoveMode()) {
				// a paste that has not been placed is cancelled; a move started with M is placed where it is
				SelectionController.instance.escapeMoveMode()
				return false
			}
			this.switchMode(Modes.DRAG_PAN)
			return false
		})
		hotkeys("w", (ev) => {
			if (ev.repeat) {
				return false
			}
			this.beginPlacementTool("wire", this.modeSwitchButtons.modeDrawLine, () => new WireComponent())
			return false
		})
		hotkeys("shift+a", (ev) => {
			if (ev.repeat) {
				return false
			}
			this.beginPlacementTool(
				"straightArrow",
				this.modeSwitchButtons.modeStraightArrow,
				() => new WireComponent(true, true)
			)
			return false
		})
		hotkeys("r,shift+r", (ev) => {
			if (ev.repeat) {
				return false
			}
			const tag = (ev.target as HTMLElement)?.tagName
			if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
				return
			}
			if (ev.metaKey || ev.ctrlKey) {
				return
			}
			const angle = ev.shiftKey ? -90 : 90
			if (this.mode === Modes.COMPONENT) ComponentPlacer.instance.placeRotate(angle)
			else if (SelectionController.instance.hasSelection()) {
				SelectionController.instance.rotateSelection(angle)
				Undo.addState()
			}
			return false
		})
		hotkeys("t", (ev) => {
			if (ev.repeat) {
				return false
			}
			this.beginPlacementTool("text", null, () => new RectangleComponent(true))
			return false
		})
		hotkeys(".", (ev) => {
			if (ev.repeat) {
				return false
			}
			this.beginConnectedTerminalTool()
			return false
		})
		hotkeys("del, backspace", () => {
			if (!SelectionController.instance.hasSelection()) {
				this.switchMode(Modes.ERASE)
			} else {
				SelectionController.instance.removeSelection()
				Undo.addState()
			}
			return false
		})
	}

	/**
	 * Init the canvas controller
	 */
	private async initCanvas() {
		let canvasElement: SVGSVGElement = await waitForElementLoaded("canvas")
		if (canvasElement) this.canvasController = new CanvasController(new SVG.Svg(canvasElement))
	}

	/**
	 * Fetch & parse the symbol(s) svg.
	 */
	private async initSymbolDB() {
		// Fetch symbol DB
		const symbolDBlink: HTMLLinkElement = await waitForElementLoaded("symbolDBlink")
		const response = await fetch(symbolDBlink.href, {
			method: "GET",
			// must match symbolDBlink cors options in order to actually use the preloaded file
			mode: "cors",
			credentials: "same-origin",
		})
		const textContent = await response.text()

		// Parse & add to DOM
		const symbolsDocument: XMLDocument = new DOMParser().parseFromString(textContent, "image/svg+xml")
		const symbolsSVGSVGElement: SVGSVGElement = document.adoptNode(
			symbolsDocument.firstElementChild as SVGSVGElement
		)
		symbolsSVGSVGElement.style.display = "none"
		symbolsSVGSVGElement.setAttribute("id", "symbolDB")
		document.body.appendChild(symbolsSVGSVGElement)

		// Extract symbols
		this.symbolsSVG = new SVG.Svg(symbolsSVGSVGElement)
		const componentsMetadata = Array.from(this.symbolsSVG.node.getElementsByTagName("component"))

		this.symbols = componentsMetadata.flatMap((componentMetadata) => {
			return new ComponentSymbol(componentMetadata)
		})
	}

	/**
	 * Init the mode change buttons.
	 */
	private clearToolButtonSelection() {
		for (const button of Object.values(this.modeSwitchButtons)) {
			button?.classList.remove("selected")
		}
	}

	private beginPlacementTool(toolId: string, button: HTMLElement | null, createComponent: () => CircuitComponent) {
		if (this.mode == Modes.COMPONENT && this.activePlacementTool === toolId && ComponentPlacer.instance.component) {
			ComponentPlacer.instance.placeStepAtCurrentPointer()
			return
		}
		this.switchMode(Modes.DRAG_PAN)
		this.activePlacementTool = toolId
		this.clearToolButtonSelection()
		button?.classList.add("selected")
		ComponentPlacer.instance.placeComponent(createComponent())
	}

	private startToolbarPlacement(button: HTMLElement, toolId: string, createComponent: () => CircuitComponent) {
		this.beginPlacementTool(toolId, button, createComponent)
	}

	private initModeButtons() {
		this.modeSwitchButtons.modeStraightLine = document.getElementById("modeStraightLine")
		this.modeSwitchButtons.modeDrawLine = document.getElementById("modeDrawLine")
		this.modeSwitchButtons.modeText = document.getElementById("modeText")
		this.modeSwitchButtons.modeStraightArrow = document.getElementById("modeStraightArrow")
		this.modeSwitchButtons.modeEraser = document.getElementById("modeEraser")

		this.modeSwitchButtons.modeStraightLine.addEventListener(
			"click",
			() =>
				this.startToolbarPlacement(
					this.modeSwitchButtons.modeStraightLine,
					"straightLine",
					() => new WireComponent(true)
				),
			{ passive: false }
		)
		this.modeSwitchButtons.modeDrawLine.addEventListener(
			"click",
			() => this.startToolbarPlacement(this.modeSwitchButtons.modeDrawLine, "wire", () => new WireComponent()),
			{ passive: false }
		)
		this.modeSwitchButtons.modeText.addEventListener(
			"click",
			() =>
				this.startToolbarPlacement(
					this.modeSwitchButtons.modeText,
					"rectText",
					() => new RectangleComponent(false)
				),
			{ passive: false }
		)
		this.modeSwitchButtons.modeStraightArrow.addEventListener(
			"click",
			() =>
				this.startToolbarPlacement(
					this.modeSwitchButtons.modeStraightArrow,
					"straightArrow",
					() => new WireComponent(true, true)
				),
			{ passive: false }
		)
		this.modeSwitchButtons.modeEllipse = document.getElementById("modeEllipse")
		this.modeSwitchButtons.modeEllipse.addEventListener(
			"click",
			() =>
				this.startToolbarPlacement(this.modeSwitchButtons.modeEllipse, "ellipse", () => new EllipseComponent()),
			{ passive: false }
		)
		this.modeSwitchButtons.modeConnectedTerminal = document.getElementById("modeConnectedTerminal")
		this.modeSwitchButtons.modeConnectedTerminal.addEventListener(
			"click",
			() => this.beginConnectedTerminalTool(),
			{ passive: false }
		)
		this.modeSwitchButtons.modeJunction = document.getElementById("modeJunction")
		this.modeSwitchButtons.modeJunction.addEventListener("click", () => this.beginJunctionTool(), {
			passive: false,
		})
	}

	/** The Connected terminal tool places the circ node from the symbol library (the same symbol as on the toolbar). */
	private beginConnectedTerminalTool() {
		const symbol = this.symbols?.find((item) => item.isNodeSymbol && item.tikzName == "circ")
		if (!symbol) {
			return
		}
		this.beginPlacementTool(
			"connectedTerminal",
			this.modeSwitchButtons.modeConnectedTerminal,
			() => new NodeSymbolComponent(symbol)
		)
	}

	/** The Junction tool places a summing junction; Type in properties switches it to multiplication. */
	private beginJunctionTool() {
		const symbol = this.symbols?.find((item) => item.isNodeSymbol && item.tikzName == "summing junction")
		if (!symbol) {
			return
		}
		this.beginPlacementTool("junction", this.modeSwitchButtons.modeJunction, () => new NodeSymbolComponent(symbol))
	}

	private createTemplateComponent(symbol: ComponentSymbol): CircuitComponent | null {
		if (symbol.groupName === "Grounds and supply voltages") return null
		const template = symbolTemplate(symbol.tikzName)
		if (!template) return null
		const scale = librarySymbolScale(symbol.tikzName)
		const components: WireSaveObject[] = template.components.map((wire) => ({
			...wire,
			points: wire.points.map(({ x, y }) => new SVG.Point(x * scale, y * scale)),
			directions: wire.directions.map((direction) => direction as WireDirection),
			stroke:
				wire.stroke ? { width: new SVG.Number(wire.stroke.width.value, wire.stroke.width.unit) } : undefined,
		}))
		const component = GroupComponent.fromJsonForPlacement({ type: "group", components })
		component.displayName = symbol.displayName
		return component
	}

	/** Render the same wire geometry and stealth arrows used by placed symbols. */
	private renderTemplateIcon(svgIcon: SVG.Svg, symbol: ComponentSymbol): boolean {
		if (symbol.groupName === "Grounds and supply voltages") return false
		const template = symbolTemplate(symbol.tikzName)
		if (!template) return false
		const scale = librarySymbolScale(symbol.tikzName)
		for (const wire of template.components) {
			const widthPt = wire.stroke?.width.value ?? 0.4
			const widthPx = (widthPt * 96) / 72
			const points = wire.points.map(({ x, y }) => [x * scale, y * scale] as [number, number])
			svgIcon
				.polyline(points)
				.fill("none")
				.stroke({ color: defaultStroke, width: widthPx, linecap: "round", linejoin: "round" })
			for (const start of [true, false]) {
				if (!(start ? wire.startArrow : wire.endArrow)) continue
				const tip =
					start ?
						{ x: wire.points[0].x * scale, y: wire.points[0].y * scale }
					:	{ x: wire.points.at(-1).x * scale, y: wire.points.at(-1).y * scale }
				const from =
					start ?
						{ x: wire.points[1].x * scale, y: wire.points[1].y * scale }
					:	{ x: wire.points.at(-2).x * scale, y: wire.points.at(-2).y * scale }
				const angle = (Math.atan2(tip.y - from.y, tip.x - from.x) * 180) / Math.PI
				const arrowScale = widthPt * 4.5 + 2.8
				svgIcon
					.path("M0 0 1 .5 0 1 .3 .5Z")
					.fill(defaultStroke)
					.stroke("none")
					.attr(
						"transform",
						`translate(${tip.x} ${tip.y}) rotate(${angle}) scale(${arrowScale}) translate(-1 -.5)`
					)
			}
		}
		const points = template.components.flatMap((wire) =>
			wire.points.map((point) => ({ x: point.x * scale, y: point.y * scale }))
		)
		const left = Math.min(...points.map((point) => point.x)) - 2
		const top = Math.min(...points.map((point) => point.y)) - 2
		const width = Math.max(...points.map((point) => point.x)) - left + 2
		const height = Math.max(...points.map((point) => point.y)) - top + 2
		// Ground/supply icons keep their natural size; transistors share a consistent box.
		if (["sground", "vcc"].includes(symbol.tikzName)) {
			svgIcon.viewbox(left, top, width, height).size(width, height)
		} else {
			const g = 96 / 2.54 / 4
			const pad = 2 * scale
			const half = g * scale
			const size = 2 * half + 2 * pad
			svgIcon.viewbox(-half - pad, -half - pad, size, size).size(size, size)
		}
		return true
	}

	/** Draw previews in the symbol's actual coordinates, including upright source terminals. */
	private renderLibraryIcon(svgIcon: SVG.Svg, symbol: ComponentSymbol) {
		const scale = librarySymbolScale(symbol.tikzName)
		const width = libraryStrokePx(scale)
		const gate = ieeeGateLayout(symbol.tikzName, 2)
		if (gate) {
			svgIcon.node.innerHTML = gate.svg
			svgIcon.stroke({ width })
			svgIcon.node.style.color = defaultStroke
			svgIcon.viewbox(gate.viewBox.x, gate.viewBox.y, gate.viewBox.w, gate.viewBox.h)
			const iconScale = uiScale * scale
			svgIcon.size(gate.viewBox.w * iconScale, gate.viewBox.h * iconScale)
			return
		}
		const variant = symbol._mapping.values().next().value
		let box = new SVG.Box(variant.viewBox)
		const art = svgIcon.group().stroke({ width: libraryStrokePx(scale, variant.artworkScale) })
		art.use(variant.symbol.id()).stroke(defaultStroke).fill("none").node.style.color = defaultStroke
		if (symbol.groupName === "Grounds and supply voltages") {
			const step = 96 / 2.54 / 4
			const tail = ["vcc", "supply-up-flat"].includes(symbol.tikzName) ? step : -step
			const center = variant.mid
			art.line(center.x, center.y, center.x, center.y + tail)
				.stroke({ color: defaultStroke, width, linecap: "round" })
				.attr("data-preview-tail", true)
			const top = Math.min(box.y, center.y + tail),
				bottom = Math.max(box.y2, center.y + tail)
			box = new SVG.Box(box.x, top, box.width, bottom - top)
		}
		if (["bareantenna", "bareTXantenna", "bareRXantenna"].includes(symbol.tikzName)) {
			const step = 96 / 2.54 / 4
			const center = variant.mid
			art.line(center.x, center.y, center.x, center.y + step)
				.stroke({ color: defaultStroke, width, linecap: "round" })
				.attr("data-preview-tail", true)
			const top = Math.min(box.y, center.y),
				bottom = Math.max(box.y2, center.y + step)
			box = new SVG.Box(box.x, top, box.width, bottom - top)
		}

		if (!symbol.isNodeSymbol && symbol.groupName !== "Sources and generators") {
			const start = variant.pins.find((pin) => pin.name === "START")?.point.add(variant.mid)
			const end = variant.pins.find((pin) => pin.name === "END")?.point.add(variant.mid)
			if (start && end) {
				const stroke = { color: defaultStroke, width, linecap: "round" }
				const contact = variant.symbol.node.querySelector("[data-contact-dot]")
				const inset = contact ? Number(contact.getAttribute("r")) || 0 : 0
				art.line(start.x - 6, start.y, start.x - inset, start.y)
					.stroke(stroke)
					.attr("data-preview-lead", true)
					.back()
				art.line(end.x + inset, end.y, end.x + 6, end.y)
					.stroke(stroke)
					.attr("data-preview-lead", true)
					.back()
				const left = Math.min(box.x, start.x - 6),
					right = Math.max(box.x2, end.x + 6)
				box = new SVG.Box(left, box.y, right - left, box.height)
			}
		}
		// Capacitor plates are tall and close; match resistor/inductor preview width so the icon does not fill the cell.
		if (symbol.tikzName === "capacitor" || symbol.tikzName === "variable capacitor") {
			const step = 96 / 2.54 / 4
			const half = 0.75 * step + 6
			const midX = box.x + box.width / 2
			if (box.width < 2 * half) {
				box = new SVG.Box(midX - half, box.y, 2 * half, box.height)
			}
		}
		// Open terminal is a 0.0399 cm ring; pad to one grid step so the picker stroke stays 0.4 pt, not a filled blob.
		if (symbol.tikzName === "ocirc") {
			const step = 96 / 2.54 / 4
			const cx = box.x + box.width / 2
			const cy = box.y + box.height / 2
			if (box.width < 2 * step || box.height < 2 * step) {
				box = new SVG.Box(cx - step, cy - step, 2 * step, 2 * step)
			}
		}

		if (symbol.groupName === "Sources and generators") {
			const center = variant.mid
			const stroke = { color: defaultStroke, width, linecap: "round" }
			if (symbol.tikzName.includes("sinusoidal")) {
				// Keep the sine glyph horizontal while showing the source terminals vertically.
				art.line(center.x, box.y - 5, center.x, box.y).stroke(stroke)
				art.line(center.x, box.y2, center.x, box.y2 + 5).stroke(stroke)
				box = new SVG.Box(box.x, box.y - 5, box.width, box.height + 10)
			} else {
				const start = variant.pins.find((pin) => pin.name === "START").point.add(center)
				const end = variant.pins.find((pin) => pin.name === "END").point.add(center)
				art.line(start.x - 5, start.y, start.x, start.y).stroke(stroke)
				art.line(end.x, end.y, end.x + 5, end.y).stroke(stroke)
				const left = Math.min(box.x, start.x - 5)
				const right = Math.max(box.x2, end.x + 5)
				box = new SVG.Box(left, box.y, right - left, box.height)
				const angle = symbol.source === "isCurrent" ? -90 : 90
				if (symbol.source === "isVoltage") {
					art.clear()
					art.svg(variant.symbol.node.innerHTML)
					art.line(start.x - 5, start.y, start.x, start.y).stroke(stroke)
					art.line(end.x, end.y, end.x + 5, end.y).stroke(stroke)
				}
				art.rotate(angle, center.x, center.y)
				if (symbol.source === "isVoltage") {
					for (const mark of Array.from(art.node.querySelectorAll("[data-polarity]"))) {
						const cx = Number(mark.getAttribute("data-cx"))
						const cy = Number(mark.getAttribute("data-cy"))
						mark.setAttribute("transform", `translate(${cx} ${cy}) rotate(${-angle})`)
					}
				}
				const corners = [
					[box.x, box.y],
					[box.x2, box.y],
					[box.x2, box.y2],
					[box.x, box.y2],
				].map(([x, y]) => new SVG.Point(x, y).rotate(angle, center))
				const xs = corners.map((p) => p.x),
					ys = corners.map((p) => p.y)
				box = new SVG.Box(
					Math.min(...xs),
					Math.min(...ys),
					Math.max(...xs) - Math.min(...xs),
					Math.max(...ys) - Math.min(...ys)
				)
			}
			svgIcon.attr("data-source-preview", "vertical")
		}
		const padding = Math.max(1, symbol.maxStroke)
		box = new SVG.Box(box.x - padding, box.y - padding, box.width + 2 * padding, box.height + 2 * padding)
		const iconScale = uiScale * scale
		svgIcon.viewbox(box).size(box.width * iconScale, box.height * iconScale)
	}

	/**
	 * Build the toolbar transistor menu: category items with flyout symbol grids.
	 */
	private async initComponentMenu() {
		const addComponentButton = document.getElementById("addComponentButton") as HTMLAnchorElement
		const menuList = document.getElementById("componentMenuList") as HTMLUListElement
		const dropdown = new Dropdown(addComponentButton, {
			autoClose: "outside",
			popperConfig: { strategy: "fixed" },
		})
		document.body.appendChild(menuList)
		const placeMenu = () => {
			const r = addComponentButton.getBoundingClientRect()
			menuList.style.position = "fixed"
			menuList.style.left = `${Math.round(r.left)}px`
			menuList.style.top = `${Math.round(r.bottom)}px`
			menuList.style.transform = "none"
			menuList.style.margin = "0"
		}
		addComponentButton.addEventListener("show.bs.dropdown", () => {
			Tooltip.getInstance(document.getElementById("componentMenu"))?.hide()
			this.switchMode(Modes.DRAG_PAN)
			for (const item of menuList.querySelectorAll(".component-menu-item.show-submenu")) {
				item.classList.remove("show-submenu")
			}
		})
		addComponentButton.addEventListener("shown.bs.dropdown", placeMenu)

		const groupedSymbols = new Map<string, ComponentSymbol[]>()
		for (const name of pickerGroupOrder) groupedSymbols.set(name, [])
		for (const symbol of this.symbols.filter(symbolInPicker)) {
			const key = pickerGroupName(symbol)
			let group = groupedSymbols.get(key)
			if (!group) {
				group = []
				groupedSymbols.set(key, group)
			}
			group.push(symbol)
		}

		const hideMenu = () => dropdown.hide()

		for (const groupName of pickerGroupOrder) {
			const symbols = groupedSymbols.get(groupName)
			if (!symbols?.length) continue
			symbols.sort((a, b) => pickerSymbolOrder(a.tikzName) - pickerSymbolOrder(b.tikzName))

			const item = menuList.appendChild(document.createElement("li"))
			item.classList.add("component-menu-item")
			item.setAttribute("data-component-group", groupName)

			const groupButton = item.appendChild(document.createElement("button"))
			groupButton.type = "button"
			groupButton.classList.add("dropdown-item")
			groupButton.textContent = groupName
			const submenuId = "submenu-" + pickerGroupId(groupName)
			groupButton.setAttribute("aria-haspopup", "true")
			groupButton.setAttribute("aria-expanded", "false")
			groupButton.setAttribute("aria-controls", submenuId)

			const submenu = item.appendChild(document.createElement("div"))
			submenu.classList.add("component-submenu")
			submenu.id = submenuId
			submenu.setAttribute("role", "group")
			submenu.setAttribute("aria-label", groupName)

			const openSubmenu = () => {
				for (const other of menuList.querySelectorAll(".component-menu-item")) {
					const on = other === item
					other.classList.toggle("show-submenu", on)
					other.querySelector("button")?.setAttribute("aria-expanded", String(on))
				}
			}
			groupButton.addEventListener("mouseenter", openSubmenu)
			groupButton.addEventListener("click", (ev) => {
				ev.preventDefault()
				ev.stopPropagation()
				openSubmenu()
			})
			item.addEventListener("mouseenter", openSubmenu)

			for (const symbol of symbols) {
				const addButton = submenu.appendChild(document.createElement("div"))
				addButton.classList.add("libComponent")
				addButton.setAttribute(
					"searchData",
					[symbol.tikzName, symbol.isNodeSymbol ? "node" : "path"]
						.concat(pickerSearchData(symbol))
						.concat(
							symbol.possibleOptions
								.map((option) => option.displayName ?? option.name)
								.concat(
									symbol.possibleEnumOptions.flatMap((enumOption) =>
										enumOption.options.map((option) => option.displayName ?? option.name)
									)
								)
						)
						.join(" ")
				)
				addButton.ariaRoleDescription = "button"
				addButton.title = pickerDisplayName(symbol) || symbol.tikzName

				const listener = (ev: MouseEvent) => {
					ev.preventDefault()
					this.switchMode(Modes.COMPONENT)

					if (ComponentPlacer.instance.component) {
						ComponentPlacer.instance.placeCancel()
					}

					const newComponent =
						this.createTemplateComponent(symbol) ??
						(symbol.isNodeSymbol ? new NodeSymbolComponent(symbol) : new PathSymbolComponent(symbol))
					ComponentPlacer.instance.placeComponent(newComponent)
					hideMenu()
				}

				addButton.addEventListener("mouseup", listener)
				addButton.addEventListener("touchstart", listener, { passive: false })

				const svgIcon = SVG.SVG().addTo(addButton)
				if (this.renderTemplateIcon(svgIcon, symbol)) {
					if (symbol.tikzName === "npn") {
						const toolbarIcon = document.querySelector("#addComponentButton svg")
						if (toolbarIcon) {
							toolbarIcon.setAttribute("viewBox", svgIcon.node.getAttribute("viewBox"))
							toolbarIcon.innerHTML = svgIcon.node.innerHTML
						}
					}
					svgIcon.size(Number(svgIcon.width()) * uiScale, Number(svgIcon.height()) * uiScale)
					continue
				}

				this.renderLibraryIcon(svgIcon, symbol)
			}
		}
	}

	/**
	 * Switches the mode. This deactivates the old controller and activates the new one.
	 */
	public switchMode(newMode: Modes) {
		if (newMode == this.mode) return
		let oldMode = this.mode
		this.mode = newMode

		switch (oldMode) {
			case Modes.DRAG_PAN:
				CanvasController.instance.deactivatePanning()
				SelectionController.instance.deactivateSelection()
				break
			case Modes.ERASE:
				this.modeSwitchButtons.modeEraser?.classList.remove("selected")
				EraseController.instance.deactivate()
				break
			case Modes.COMPONENT:
				this.clearToolButtonSelection()
				this.activePlacementTool = null
				ComponentPlacer.instance.placeCancel()
				CanvasController.instance.deactivatePanning()
				break
			default:
				break
		}

		switch (newMode) {
			case Modes.DRAG_PAN:
				CanvasController.instance.activatePanning()
				SelectionController.instance.activateSelection()
				break
			case Modes.ERASE:
				this.modeSwitchButtons.modeEraser?.classList.add("selected")
				EraseController.instance.activate()
				break
			case Modes.COMPONENT:
				CanvasController.instance.activatePanning()
				break
			default:
				break
		}
	}

	/** Fits the right menu and centers the drawing tools; also after the menu gains or loses an icon. */
	public layoutHeader() {
		this.fitHeaderMenu()
		this.placeDrawingTools()
	}

	/**
	 * The right menu's width and its line at the pane edge come from the same CSS rules as the right pane
	 * ($pane-columns in styles.scss), so they do not depend on the icons. This only checks whether the icons fit
	 * at full size. If they do not, the menu gets .menu-snug (less spacing, icons at full size), and if they still do
	 * not, also .menu-tight (smaller icons), so Help stays on screen.
	 * Below the md breakpoint the menu is an off-canvas drawer and is never tightened.
	 */
	private fitHeaderMenu() {
		const menu = document.getElementById("ctNavbar")
		const nav = menu?.querySelector(".navbar-nav") as HTMLElement | null
		if (!menu || !nav) {
			return
		}
		menu.classList.remove("menu-snug", "menu-tight")
		if (!atLeastBreakpoint("md")) {
			return
		}
		for (const level of ["menu-snug", "menu-tight"]) {
			if (nav.scrollWidth <= nav.clientWidth + 0.5) {
				break
			}
			menu.classList.add(level)
		}
	}

	/**
	 * Center the drawing tools halfway between the right end of eng-draw and the start of the right pane.
	 * Below the md breakpoint the pane is under the drawing, so the right side of that span is the menu button.
	 * If the row is wider than that span, it gets .tools-tight, then .tools-tighter, then .tools-tightest (less
	 * spacing, then smaller icons), so it does not cover eng-draw or the menu. The row stays centered on the same point.
	 * The property editor (#toolExtras) sit after Redo outside the row's layout, so they do not
	 * move that center; the fit check gives the right half of the row room for them. Only when even .tools-tightest
	 * leaves less than one rem on the right is the row moved left, so the row and those icons are centered together.
	 */
	private placeDrawingTools() {
		const header = document.querySelector("header.navbar") as HTMLElement | null
		const brand = document.querySelector("header.navbar .navbar-brand") as HTMLElement | null
		const tools = document.getElementById("controlsContainer")
		if (!header || !brand || !tools) {
			return
		}
		const headerBox = header.getBoundingClientRect()
		if (headerBox.width <= 0) {
			return
		}
		const brandEnd = brand.getBoundingClientRect().right - headerBox.left
		let spanEnd = headerBox.width
		if (atLeastBreakpoint("md")) {
			const pane = document.getElementById("propertiesContainer")
			if (pane) {
				const paneLeft = pane.getBoundingClientRect().left - headerBox.left
				if (paneLeft > brandEnd) {
					spanEnd = paneLeft
				}
			}
		} else {
			const toggler = header.querySelector(".navbar-toggler") as HTMLElement | null
			if (toggler) {
				const togglerLeft = toggler.getBoundingClientRect().left - headerBox.left
				if (togglerLeft > brandEnd) {
					spanEnd = togglerLeft
				}
			}
		}
		tools.style.left = (brandEnd + spanEnd) / 2 + "px"

		// keep one rem clear on each side of the row
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
		const room = spanEnd - brandEnd - 2 * rem
		const share = document.getElementById("toolExtras")
		const rowWidth = () => {
			const row = tools.getBoundingClientRect()
			const past = share ? Math.max(0, share.getBoundingClientRect().right - row.right) : 0
			// centered row: those icons are on the right only, so the row needs their width on both sides
			return row.width + 2 * past
		}
		tools.classList.remove("tools-tight", "tools-tighter", "tools-tightest")
		for (const level of ["tools-tight", "tools-tighter", "tools-tightest"]) {
			if (rowWidth() <= room) {
				break
			}
			tools.classList.add(level)
		}
		// Still too wide (the narrowest windows): center the row and the icons after it together instead.
		if (share) {
			const rowLeft = tools.getBoundingClientRect().left - headerBox.left
			const shareRight = share.getBoundingClientRect().right - headerBox.left
			const clearLeft = rowLeft - brandEnd
			const clearRight = spanEnd - shareRight
			if (clearRight < rem && clearRight < clearLeft) {
				tools.style.left = (brandEnd + spanEnd) / 2 - (clearLeft - clearRight) / 2 + "px"
			}
		}
	}

	/** Use the same MathJax rendering as labels, before previews copy the symbol artwork. */
	private installLibraryGlyphs() {
		const letters = new Map<string, Element>()
		for (const symbol of this.symbols) {
			const polarity = symbol.source === "isVoltage" || symbol.tikzName === "op amp"
			if (!polarity && symbol.groupName !== "Flipflops") continue
			for (const { symbol: art, artworkScale } of symbol._mapping.values()) {
				const fontPt = libraryGlyphPt(symbol.tikzName, artworkScale)
				if (polarity) {
					for (const mark of art.node.querySelectorAll("[data-polarity]")) {
						mark.replaceChildren()
						placeMathJax(mark, mark.getAttribute("data-polarity") === "plus" ? "+" : "-", 0, 0, fontPt)
					}
					continue
				}

				// Sequential symbols store the position on each outline. Q and its bar share one position.
				for (const path of art.node.querySelectorAll("path[data-ff-label]")) {
					if (path.getAttribute("data-latex-glyph") === "overline") {
						path.remove()
						continue
					}
					const label = path.getAttribute("data-ff-label")
					let letter = letters.get(label)
					if (!letter) {
						letter = document.createElementNS("http://www.w3.org/2000/svg", "g")
						letter.setAttribute("data-ff-label", label)
						const tex = label === "Qn" ? "\\overline{\\mathrm{Q}}" : `\\mathrm{${label}}`
						placeMathJax(letter, tex, 0, 0, fontPt)
						letters.set(label, letter)
					}
					const positioned = letter.cloneNode(true) as Element
					positioned.setAttribute("transform", path.getAttribute("transform"))
					path.replaceWith(positioned)
				}
			}
		}

		const radius = 0.75 * (96 / 2.54 / 4)
		const place = (parent: Element, tex: string, x: number, y: number, tikz: string) => {
			placeMathJax(parent, tex, x, y, libraryGlyphPt(tikz))
		}
		for (const [id, tikz, letter] of [
			["path_ammeter", "ammeter", "\\mathrm{A}"],
			["path_voltmeter", "voltmeter", "\\mathrm{V}"],
		] as const) {
			const mark = this.symbolsSVG.node.querySelector(`#${id} [data-upright-mark]`)
			if (!mark) continue
			mark.querySelectorAll("path").forEach((path) => path.remove())
			place(mark, letter, 0, 0, tikz)
			if (tikz === "voltmeter" && mark.parentElement) {
				// Above the lead, inside the circle: minus toward the left terminal, plus toward the right.
				const rise = radius * 0.48
				place(mark.parentElement, "-", -radius * 0.4, -rise, tikz)
				place(mark.parentElement, "+", radius * 0.4, -rise, tikz)
			}
		}
	}

	private preprocessSymbolColors(node: Element) {
		// Black ink follows the theme. White body and knockout fills stay unfilled so the grid shows through.
		const isWhite = (value: string | null) => value == "#fff" || value == "#ffffff" || value == "white"
		node.querySelectorAll("[fill]").forEach((elem) => {
			if (elem.getAttribute("fill") == "#000") {
				elem.setAttribute("fill", "currentColor")
			} else if (isWhite(elem.getAttribute("fill"))) {
				// The open terminal's disk matches the paper so a wire underneath it disappears.
				elem.setAttribute("fill", elem.getAttribute("data-wire-cover") == "true" ? defaultFill : "none")
			}
		})
		node.querySelectorAll("[stroke]").forEach((elem) => {
			if (elem.getAttribute("stroke") == "#000") {
				elem.setAttribute("stroke", "currentColor")
			} else if (isWhite(elem.getAttribute("stroke"))) {
				elem.setAttribute("stroke", defaultFill)
			}
		})

		if (node.getAttribute("fill") == "#000") {
			node.setAttribute("fill", "currentColor")
		} else if (isWhite(node.getAttribute("fill"))) {
			node.setAttribute("fill", "none")
		}

		if (node.getAttribute("stroke") == "#000") {
			node.setAttribute("stroke", "currentColor")
		} else if (isWhite(node.getAttribute("stroke"))) {
			node.setAttribute("stroke", defaultFill)
		}

		this.addFill(node)
	}

	private addFill(node: Element) {
		let hasFill = node.getAttribute("fill") !== null
		if (hasFill) {
			return
		}
		for (const element of node.children) {
			if (element.nodeName === "g") {
				this.addFill(element)
			} else {
				if (!element.getAttribute("fill")) {
					element.setAttribute("fill", "currentColor")
				}
			}
		}
	}

	/**
	 * Adds a new instance to {@link circuitComponents} and adds its snapping points.
	 */
	public addComponent(circuitComponent: CircuitComponent) {
		this.circuitComponents.push(circuitComponent)
	}

	/**
	 * Removes an instance from {@link instances} and also removes its snapping points.
	 */
	public removeComponent(circuitComponent: CircuitComponent) {
		const idx = this.circuitComponents.indexOf(circuitComponent)
		if (idx > -1) {
			this.circuitComponents.splice(idx, 1)
			circuitComponent.remove()
			PropertyController.instance.syncCircuitAnnotation()
		}
	}
}
