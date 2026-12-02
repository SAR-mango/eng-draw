import * as SVG from "@svgdotjs/svg.js"
import { Button as _bootstrapButton, Collapse as _bootstrapCollapse, Offcanvas, Tooltip, Modal } from "bootstrap"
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
	PolygonComponent,
	GroupSaveObject,
	memorySizeOf,
	SaveFileFormat,
	emtpySaveState,
	currentSaveVersion,
	loadTextConverter,
	TextProperty,
	ShortComponent,
	OpenComponent,
	ScissorsComponent,
	ColorProperty,
	GroupComponent,
	invertPureMonochromeColor,
	ShareController,
	StartupShare,
	PropertyEditorController,
} from "../internal"
import { atLeastBreakpoint, uiScale } from "../utils/uiScale"
import { TabShare } from "../utils/shareDocument"

type TabState = {
	id: number
	open: string
	data: SaveFileFormat
	settings: CanvasSettings
	designName?: string
	/** the sharelink the tab was opened from or last copied */
	share?: TabShare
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

	public darkMode = true
	private darkModeLast = true
	private currentTheme = "dark"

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

		// dark mode init
		const htmlElement = document.documentElement
		const switchElement = document.getElementById("darkModeSwitch") as HTMLInputElement
		const defaultTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
		this.currentTheme = localStorage.getItem("circuitikz-designer-theme") || defaultTheme
		htmlElement.setAttribute("data-bs-theme", this.currentTheme)
		this.darkModeLast = false
		this.darkMode = this.currentTheme === "dark"
		switchElement.checked = this.darkMode

		let mathJaxPromise = this.loadMathJax()
		let canvasPromise = this.initCanvas()
		let symbolsDBPromise = this.initSymbolDB()
		let fontPromise = Promise.all([
			document.fonts.load("1em D-DIN"),
			document.fonts.load("1em Computer Modern Serif"),
			loadTextConverter(),
		])

		const fileExportName = document.getElementById("exportModalFileBasename") as HTMLInputElement
		this.designName = new TextProperty("Design Name", "")
		this.designName.addChangeListener(() => {
			document.title = this.designName.value + (this.designName.value ? " - " : "") + "eng-draw"
			fileExportName.placeholder =
				MainController.instance.designName.value.replace(/[^a-z0-9]/gi, "_") || "Circuit"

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
		for (const selector of ["header.navbar", "header.navbar .navbar-brand", "#propertiesContainer", "#canvasContainer"]) {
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

		canvasPromise.then(() => {
			EraseController.instance
			SelectionController.instance
			PropertyController.instance
			ComponentPlacer.instance
		})
		this.initPromise = Promise.all([canvasPromise, symbolsDBPromise, mathJaxPromise, fontPromise]).then(() => {
			document.getElementById("loadingSpinner")?.classList.add("d-none")
			this.initAddComponentOffcanvas()
			this.initShortcuts()

			// Prevent "normal" browser menu
			document
				.getElementById("canvas")
				.addEventListener("contextmenu", (evt) => evt.preventDefault(), { passive: false })

			// before the tab restore, which asks it where a sharelink in the address opens
			ShareController.instance
			PropertyEditorController.instance
			this.addSaveStateManagement()

			// prepare symbolDB for colorTheme
			for (const g of this.symbolsSVG.defs().node.querySelectorAll("symbol>g")) {
				this.preprocessSymbolColors(g)
			}

			const htmlElement = document.documentElement
			const switchElement = document.getElementById("darkModeSwitch") as HTMLInputElement
			switchElement.addEventListener("change", function () {
				if ((MainController.instance.darkMode = switchElement.checked)) {
					htmlElement.setAttribute("data-bs-theme", "dark")
					localStorage.setItem("circuitikz-designer-theme", "dark")
				} else {
					htmlElement.setAttribute("data-bs-theme", "light")
					localStorage.setItem("circuitikz-designer-theme", "light")
				}
				MainController.instance.invertMonochromeDrawingColors()
				MainController.instance.updateTheme()
			})
			MainController.instance.updateTheme()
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
			// A sharelink in the URL is read from the server first, because it decides which tab opens.
			const startupShare: Promise<StartupShare | null> =
				Number.isNaN(requestedID) ? ShareController.instance.startupShare() : Promise.resolve(null)

			startupShare.then((share) => {
				let tabsObjectStore = MainController.instance.db.transaction("tabs", "readwrite").objectStore("tabs")

				tabsObjectStore.getAll().onsuccess = function (event) {
					let allTabs: TabState[] = (event.target as IDBRequest).result

					let shareToLoad: StartupShare | null = null
					if (share) {
						const choice = ShareController.instance.chooseTab(allTabs, share)
						if (choice) {
							requestedID = choice.tabID
							shareToLoad = choice.load ? share : null
						}
					}

					if (Number.isNaN(requestedID)) {
						// no tabID is requested in the URL, so we need to find the first closed tab
						requestedID = allTabs.findIndex((tab) => tab.open == "false")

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
						ShareController.instance.tabOpened(requestedTab.share)
					} else {
						// requested tab not found, so we create a new one
						const newEntry: TabState = {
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
						ShareController.instance.tabOpened(undefined)
					}
					if (shareToLoad) {
						ShareController.instance.loadShare(shareToLoad)
					}
				}
			})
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

				// One row per tab, laid out like My sharelinks: the drawing's name with its components, size, and
				// state, then its buttons. This tab first, then the other open tabs, then the closed ones.
				const rank = (tab: TabState) => (tab.id == MainController.instance.tabID ? 0 : tab.open == "true" ? 1 : 2)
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
						stateLine.textContent = here ? "This tab" : open ? "Open in another browser tab" : "Closed"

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
							button("Highlight", "btn-primary", "Make that browser tab flash, so you can find it", () => {
								// send a message to the broadcast channel to show the tab
								MainController.instance.sendBroadcastMessage("show", tabData.id)
							})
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

					let darkMode = true
					const switchFavicon = () => {
						if (darkMode) {
							favicon.href = alternateLink
							document.title = "Click here!"
						} else {
							favicon.href = faviconLink
							document.title = oldTitle
						}
						darkMode = !darkMode
					}
					const interval = setInterval(switchFavicon, 1100)
					switchFavicon()

					// Stop flashing if tab becomes visible
					document.addEventListener("visibilitychange", () => {
						if (!document.hidden) {
							clearInterval(interval)
							darkMode = false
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
				// no tab yet: the page is still reading a sharelink before it chooses the tab
				return
			}
			if (closeTab) {
				data.open = "false"
			}
			data.data = Undo.getCurrentState()
			if (data.data.components.length > 0) {
				data.settings.gridVisible = CanvasController.instance.gridVisible
				data.settings.majorGridSizecm = CanvasController.instance.majorGridSizecm
				data.settings.majorGridSubdivisions = CanvasController.instance.majorGridSubdivisions
				data.settings.viewBox = CanvasController.instance.canvas.viewbox()
				data.settings.viewZoom = CanvasController.instance.currentZoom
				data.designName = MainController.instance.designName.value || undefined
				data.share = ShareController.instance.tabShare ?? undefined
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
		// stop reload behaviour
		hotkeys("ctrl+r,command+r", () => false)

		// rotate selection
		hotkeys("ctrl+r,command+r", () => {
			if (this.mode == Modes.COMPONENT) {
				ComponentPlacer.instance.placeRotate(-90)
			} else {
				if (SelectionController.instance.hasSelection()) {
					SelectionController.instance.rotateSelection(-90)
					Undo.addState()
				}
			}
			return false
		})
		hotkeys("ctrl+shift+r,command+shift+r", () => {
			if (this.mode == Modes.COMPONENT) {
				ComponentPlacer.instance.placeRotate(90)
			} else {
				if (SelectionController.instance.hasSelection()) {
					SelectionController.instance.rotateSelection(90)
					Undo.addState()
				}
			}
			return false
		})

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
		hotkeys("ctrl+y,command+y", () => {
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
		hotkeys("q", () => {
			document.getElementById("addComponentButton").dispatchEvent(new MouseEvent("click"))
			return false
		})
		hotkeys("esc", () => {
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
		hotkeys("l", (ev) => {
			if (ev.repeat) {
				return false
			}
			this.beginPlacementTool(
				"straightLine",
				this.modeSwitchButtons.modeStraightLine,
				() => new WireComponent(true)
			)
			return false
		})
		hotkeys("a", (ev) => {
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
		hotkeys("r", (ev) => {
			if (ev.repeat) {
				return false
			}
			this.beginPlacementTool(
				"rectText",
				this.modeSwitchButtons.modeText,
				() => new RectangleComponent(false)
			)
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

		// handle shortcuts for adding components
		// shortcutDict maps the Shortcut key to the title attribute of the html element where the callback can be found
		var shortcutDict: { shortcut: string; component: string }[] = [
			{ shortcut: "g", component: "Ground" },
			{ shortcut: "alt+g,option+g", component: "Ground (tailless)" },
			{ shortcut: "alt+r,option+r", component: "Resistor (european)" },
			{ shortcut: "c", component: "Capacitor" },
			{ shortcut: "alt+c,option+c", component: "Curved (polarized) capacitor" },
			{ shortcut: "alt+l,option+l", component: "Inductor (cute)" },
			{ shortcut: "d", component: "Empty diode" },
			{ shortcut: "b", component: "NPN" },
			{ shortcut: "alt+b,option+b", component: "PNP" },
			{ shortcut: "n", component: "NMOS" },
			{ shortcut: "alt+n,option+n", component: "PMOS" },
			{ shortcut: "x", component: "Plain style crossing node" },
			{ shortcut: "alt+x,option+x", component: "Jumper-style crossing node" },
			{ shortcut: "alt+.,option+.", component: "Unconnected terminal" },
		]
		// when a valid shortcut button is pressed, simulate a click on the corresponding button for the component
		for (const { shortcut, component } of shortcutDict) {
			hotkeys(shortcut, () => {
				this.switchMode(Modes.DRAG_PAN) //switch to standard mode to avoid weird states
				var componentButton = document.querySelector('[title="' + component + '"]')
				var clickEvent = new MouseEvent("mouseup", { view: window, bubbles: true, cancelable: true })
				componentButton?.dispatchEvent(clickEvent)
			})
		}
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

	private beginPlacementTool(
		toolId: string,
		button: HTMLElement | null,
		createComponent: () => CircuitComponent
	) {
		if (
			this.mode == Modes.COMPONENT &&
			this.activePlacementTool === toolId &&
			ComponentPlacer.instance.component
		) {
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
	}

	/** The Connected terminal tool places the circ node from the symbol library (the same symbol as in the drawer). */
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

	private addShapeComponentsToOffcanvas(leftOffcanvasAccordion: HTMLDivElement, leftOffcanvasOC: Offcanvas) {
		// Add shapes accordion area
		let groupName = "Basic"
		const collapseGroupID = "collapseGroup-" + groupName.replace(/[^\d\w\-\_]+/gi, "-")

		const accordionGroup = leftOffcanvasAccordion.appendChild(document.createElement("div"))
		accordionGroup.classList.add("accordion-item")

		const accordionItemHeader = accordionGroup.appendChild(document.createElement("h2"))
		accordionItemHeader.classList.add("accordion-header")

		const accordionItemButton = accordionItemHeader.appendChild(document.createElement("button"))
		accordionItemButton.classList.add("accordion-button")
		accordionItemButton.innerText = groupName
		accordionItemButton.setAttribute("aria-controls", collapseGroupID)
		accordionItemButton.setAttribute("aria-expanded", "true")
		accordionItemButton.setAttribute("data-bs-target", "#" + collapseGroupID)
		accordionItemButton.setAttribute("data-bs-toggle", "collapse")
		accordionItemButton.type = "button"

		const accordionItemCollapse = accordionGroup.appendChild(document.createElement("div"))
		accordionItemCollapse.classList.add("accordion-collapse", "collapse", "show")
		accordionItemCollapse.id = collapseGroupID
		accordionItemCollapse.setAttribute("data-bs-parent", "#leftOffcanvasAccordion")

		const accordionItemBody = accordionItemCollapse.appendChild(document.createElement("div"))
		accordionItemBody.classList.add("accordion-body", "iconLibAccordionBody")

		//Add Short
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "short path")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Short"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()

				this.switchMode(Modes.DRAG_PAN)
				let newComponent = new ShortComponent()
				ComponentPlacer.instance.placeComponent(newComponent)

				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(-1, -14, 30, 15)
			svgIcon.line(0, -7, 29, -7).stroke({ color: defaultStroke, width: 2 })
		}

		//Add Open
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "open path")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Open"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()

				this.switchMode(Modes.DRAG_PAN)
				let newComponent = new OpenComponent()
				ComponentPlacer.instance.placeComponent(newComponent)

				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(-1, -14, 30, 15)
			svgIcon.circle(5).fill("none").stroke({ color: defaultStroke, width: 1 }).center(4, -7)
			svgIcon.circle(5).fill("none").stroke({ color: defaultStroke, width: 1 }).center(25, -7)
		}

		//Add Text
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "text node")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Text"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()

				this.switchMode(Modes.DRAG_PAN)
				let newComponent = new RectangleComponent(true)
				ComponentPlacer.instance.placeComponent(newComponent)

				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(-1, -14, 30, 15)
			svgIcon.text((add) => {
				add.tspan("Text").fill({ color: defaultStroke })
			})
		}

		//Add rectangle
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "rect rectangle node")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Rectangle/Text"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()

				this.switchMode(Modes.DRAG_PAN)
				let newComponent = new RectangleComponent(false)
				ComponentPlacer.instance.placeComponent(newComponent)

				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(0, 0, 17, 12)
			svgIcon.rect(15, 10).move(1, 1).fill("none").stroke({
				color: defaultStroke,
				width: 1,
			})
		}
		//Add Ellipse
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "ellipse circle node")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Ellipse"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()
				this.switchMode(Modes.COMPONENT)

				if (ComponentPlacer.instance.component) {
					ComponentPlacer.instance.placeCancel()
				}

				let newComponent = new EllipseComponent()
				ComponentPlacer.instance.placeComponent(newComponent)

				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(0, 0, 17, 12)
			svgIcon.ellipse(15, 10).move(1, 1).fill("none").stroke({
				color: defaultStroke,
				width: 1,
			})
		}

		//Add Polygon
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "polygon path")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Polygon"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()
				this.switchMode(Modes.COMPONENT)

				if (ComponentPlacer.instance.component) {
					ComponentPlacer.instance.placeCancel()
				}

				let newComponent = new PolygonComponent()
				ComponentPlacer.instance.placeComponent(newComponent)

				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(0, 0, 17, 12)
			svgIcon
				.polygon([
					[1, 1],
					[16, 1],
					[15, 11],
					[11, 9],
					[5, 11],
				])
				.fill("none")
				.stroke({
					color: defaultStroke,
					width: 1,
				})
		}

		//Add scissors
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "scissors icon")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Scissors"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()
				this.switchMode(Modes.DRAG_PAN)
				ComponentPlacer.instance.placeComponent(new ScissorsComponent())
				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(0, 0, 122.88, 105.78)
			svgIcon
				.path(
					"M95.36,19.84c11-5.17,20.18-5.08,27.52-.1l-65,37.45a12.92,12.92,0,0,1-7.22,3c-2.42.13-3.29-.56-5.39-.95a7.22,7.22,0,0,0-5.4,1l-1.71,1.56c-1.53,1.39-3.37,2.6-3.07,5,.2,1.58,1.55,2.91,3.69,4.06A15.4,15.4,0,0,1,42.56,76,17.92,17.92,0,0,1,44,82.5c-.39,7.55-3.92,14.07-12.41,19-9.68,6-17.86,5.27-25.18.86C2,98.93,0,94.82,0,90.16,0,83,3.41,77.26,8.73,72.78A73.68,73.68,0,0,1,20.66,65.1l14-10.95.25.85L95.36,19.84Zm0,66.1c11,5.17,20.18,5.08,27.52.1L69.16,55.09,55.53,62.78,95.36,85.94ZM42.29,46.56a7.4,7.4,0,0,1-2.41-1L38.17,44c-1.53-1.39-3.37-2.6-3.07-5,.2-1.59,1.55-2.92,3.69-4.06a15.44,15.44,0,0,0,3.77-5.2A17.86,17.86,0,0,0,44,23.29c-.39-7.55-3.92-14.08-12.41-19C21.93-1.63,13.75-.95,6.43,3.46,2,6.85,0,11,0,15.63,0,22.74,3.41,28.53,8.73,33a73,73,0,0,0,11.93,7.68L34.24,51.31l.6-.35.06-.18.12.08,7.27-4.3ZM32.85,30.43c3.91-2.55,4.31-6.85,2.87-10.95C34.57,16.19,32.1,13.35,28.4,11A21.36,21.36,0,0,0,15.88,7.77c-8.44.77-10,8.29-6.35,14.86a17.07,17.07,0,0,0,7.37,6.92A24.19,24.19,0,0,0,24.44,32a12.16,12.16,0,0,0,8.41-1.56ZM55.08,53.11a3.58,3.58,0,1,1-3.57-3.58,3.57,3.57,0,0,1,3.57,3.58ZM32.85,75.36c3.91,2.55,4.31,6.84,2.87,10.94-1.15,3.3-3.62,6.13-7.32,8.53A21.44,21.44,0,0,1,15.88,98c-8.44-.78-10-8.3-6.35-14.87a17,17,0,0,1,7.37-6.91,23.94,23.94,0,0,1,7.54-2.45,12.16,12.16,0,0,1,8.41,1.57Z"
				)
				.attr({ "fill-rule": "evenodd" })
				.fill(defaultStroke)
		}

		//Add straight line
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "straight line path")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Straight line"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()

				this.switchMode(Modes.DRAG_PAN)
				let newComponent = new WireComponent(true)
				ComponentPlacer.instance.placeComponent(newComponent)

				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(0, 0, 17, 12)
			svgIcon.line(2, 10, 15, 2).stroke({ color: defaultStroke, width: 1, opacity: 1 })
		}

		//Add straight arrow
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "straight arrow path")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Straight arrow"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()

				this.switchMode(Modes.DRAG_PAN)
				let newComponent = new WireComponent(true, true)
				ComponentPlacer.instance.placeComponent(newComponent)

				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(-1, -1, 12, 6)
			svgIcon
				.polygon([
					[6, 0],
					[10, 2],
					[6, 4],
					[6, 2.2],
					[0, 2.2],
					[0, 1.8],
					[6, 1.8],
				])
				.rotate(-30, 5, 2)
				.fill({ color: defaultStroke })
		}

		//Add arrow
		{
			const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
			addButton.classList.add("libComponent")
			addButton.setAttribute("searchData", "arrow path")
			addButton.ariaRoleDescription = "button"
			addButton.title = "Arrow"

			const listener = (ev: MouseEvent) => {
				ev.preventDefault()

				this.switchMode(Modes.DRAG_PAN)
				let newComponent = new WireComponent(false, true)
				ComponentPlacer.instance.placeComponent(newComponent)

				leftOffcanvasOC.hide()
			}

			addButton.addEventListener("mouseup", listener)
			addButton.addEventListener("touchstart", listener, { passive: false })

			let svgIcon = SVG.SVG().addTo(addButton)
			svgIcon.viewbox(-1, -2, 12, 8)
			svgIcon
				.polyline([
					[0, 5],
					[5, 5],
					[5, 0],
					[9.1, 0],
				])
				.stroke({ color: defaultStroke, width: 0.5 })
				.fill("none")
			svgIcon
				.polygon([
					[9, -1],
					[10.5, 0],
					[9, 1],
				])
				.fill({ color: defaultStroke })
		}
	}

	/**
	 * Init the left add offcanvas.
	 */
	private async initAddComponentOffcanvas() {
		const leftOffcanvas: HTMLDivElement = document.getElementById("leftOffcanvas") as HTMLDivElement
		const leftOffcanvasOC = new Offcanvas(leftOffcanvas)
		document.getElementById("componentFilterInput").addEventListener("input", this.filterComponents)
		document.getElementById("filterRegexButton").addEventListener("click", this.filterComponents)

		const addComponentButton: HTMLAnchorElement = document.getElementById("addComponentButton") as HTMLAnchorElement
		addComponentButton.addEventListener(
			"click",
			((ev: PointerEvent) => {
				this.switchMode(Modes.DRAG_PAN)
				leftOffcanvasOC.toggle()
				if (leftOffcanvas.classList.contains("showing") && ev.pointerType !== "touch") {
					let searchBar = document.getElementById("componentFilterInput")
					const refocus = () => {
						searchBar.focus()
						leftOffcanvas.removeEventListener("shown.bs.offcanvas", refocus)
					}
					refocus()
					leftOffcanvas.addEventListener("shown.bs.offcanvas", refocus)
				}
			}).bind(this),
			{ passive: true }
		)
		const leftOffcanvasAccordion: HTMLDivElement = document.getElementById(
			"leftOffcanvasAccordion"
		) as HTMLDivElement

		const groupedSymbols: Map<string, ComponentSymbol[]> = this.symbols.reduce(
			(
				groupedSymbols: Map<string, ComponentSymbol[]>,
				symbol: ComponentSymbol
			): Map<string, ComponentSymbol[]> => {
				const key = symbol.groupName || "Unsorted components"
				let group = groupedSymbols.get(key)
				if (group) group.push(symbol)
				else groupedSymbols.set(key, [symbol])
				return groupedSymbols
			},
			new Map()
		)

		this.addShapeComponentsToOffcanvas(leftOffcanvasAccordion, leftOffcanvasOC)

		for (const [groupName, symbols] of groupedSymbols.entries()) {
			const collapseGroupID = "collapseGroup-" + groupName.replace(/[^\d\w\-\_]+/gi, "-")

			const accordionGroup = leftOffcanvasAccordion.appendChild(document.createElement("div"))
			accordionGroup.classList.add("accordion-item")

			const accordionItemHeader = accordionGroup.appendChild(document.createElement("h2"))
			accordionItemHeader.classList.add("accordion-header")

			const accordionItemButton = accordionItemHeader.appendChild(document.createElement("button"))
			accordionItemButton.classList.add("accordion-button", "collapsed")
			accordionItemButton.innerText = groupName
			accordionItemButton.setAttribute("aria-controls", collapseGroupID)
			accordionItemButton.setAttribute("aria-expanded", "false")
			accordionItemButton.setAttribute("data-bs-target", "#" + collapseGroupID)
			accordionItemButton.setAttribute("data-bs-toggle", "collapse")
			accordionItemButton.type = "button"

			const accordionItemCollapse = accordionGroup.appendChild(document.createElement("div"))
			accordionItemCollapse.classList.add("accordion-collapse", "collapse")
			accordionItemCollapse.id = collapseGroupID
			accordionItemCollapse.setAttribute("data-bs-parent", "#leftOffcanvasAccordion")

			const accordionItemBody = accordionItemCollapse.appendChild(document.createElement("div"))
			accordionItemBody.classList.add("accordion-body", "iconLibAccordionBody")

			for (const symbol of symbols) {
				const addButton: HTMLDivElement = accordionItemBody.appendChild(document.createElement("div"))
				addButton.classList.add("libComponent")
				addButton.setAttribute(
					"searchData",
					[symbol.tikzName, symbol.isNodeSymbol ? "node" : "path"]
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
				addButton.title = symbol.displayName || symbol.tikzName

				const listener = (ev: MouseEvent) => {
					ev.preventDefault()
					this.switchMode(Modes.COMPONENT)

					if (ComponentPlacer.instance.component) {
						ComponentPlacer.instance.placeCancel()
					}

					let newComponent: CircuitComponent
					if (symbol.isNodeSymbol) {
						newComponent = new NodeSymbolComponent(symbol)
					} else {
						newComponent = new PathSymbolComponent(symbol)
					}
					ComponentPlacer.instance.placeComponent(newComponent)

					leftOffcanvasOC.hide()
				}

				addButton.addEventListener("mouseup", listener)
				addButton.addEventListener("touchstart", listener, { passive: false })

				let svgIcon = SVG.SVG().addTo(addButton)

				let viewBox = new SVG.Box(symbol._mapping.values().toArray()[0].viewBox)

				//oversize viewbox due to stroke widths
				viewBox.width += symbol.maxStroke
				viewBox.height += symbol.maxStroke
				viewBox.x -= symbol.maxStroke / 2
				viewBox.y -= symbol.maxStroke / 2

				// svg icon should have new size, at the interface scale
				svgIcon
					.viewbox(viewBox)
					.width(viewBox.width * uiScale)
					.height(viewBox.height * uiScale)

				let use = svgIcon.use(symbol.symbolElement.id())
				use.width(symbol.viewBox.width).height(symbol.viewBox.height) // use should have original size values
				use.stroke(defaultStroke).fill(defaultFill).node.style.color = defaultStroke
			}
		}
	}

	/**
	 * filter the components in the left OffCanvas to only show what matches the search string (in a new accordeon item)
	 */
	private filterComponents(evt: Event) {
		evt.preventDefault()
		evt.stopPropagation()

		const element = document.getElementById("componentFilterInput") as HTMLInputElement
		const feedbacktext = document.getElementById("invalid-feedback-text")
		const filterWithRegex = document.getElementById("filterRegexButton").classList.contains("active")

		let text = element.value
		let regex = null
		if (filterWithRegex) {
			regex = new RegExp(text, "i")
			element.classList.remove("is-invalid")
			feedbacktext.classList.add("d-none")
		} else {
			try {
				regex = new RegExp(".*" + text.split("").join(".*") + ".*", "i")
				element.classList.remove("is-invalid")
				feedbacktext.classList.add("d-none")
			} catch (e) {
				text = ""
				regex = new RegExp(text, "i")
				element.classList.add("is-invalid")
				feedbacktext.classList.remove("d-none")
			}
		}

		const accordion = document.getElementById("leftOffcanvasAccordion")

		const accordionItems = accordion.getElementsByClassName("accordion-item")
		Array.prototype.forEach.call(accordionItems, (accordionItem: HTMLDivElement, index: number) => {
			const libComponents = accordionItem.getElementsByClassName("libComponent")
			let showCount = 0
			Array.prototype.forEach.call(libComponents, (libComponent: HTMLDivElement) => {
				if (text) {
					if (!(regex.test(libComponent.title) || regex.test(libComponent.getAttribute("searchData")))) {
						libComponent.classList.add("d-none")
						return
					}
				}
				libComponent.classList.remove("d-none")
				showCount++
			})
			if (showCount === 0) {
				accordionItem.classList.add("d-none")
			} else {
				accordionItem.classList.remove("d-none")
			}

			if (text) {
				accordionItem.children[0]?.children[0]?.classList.remove("collapsed")
				accordionItem.children[1]?.classList.add("show")
			} else {
				accordionItem.children[0]?.children[0]?.classList.add("collapsed")
				accordionItem.children[1]?.classList.remove("show")
			}

			if (index === 0) {
				accordionItem.children[0]?.children[0]?.classList.remove("collapsed")
				accordionItem.children[1]?.classList.add("show")
			}
		})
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
	 * Copy sharelink and the property editor (#toolExtras) sit after Redo outside the row's layout, so they do not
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

	public updateTheme() {
		if (this.darkModeLast == this.darkMode) {
			return
		}

		for (const instance of this.circuitComponents) {
			instance.updateTheme()
		}

		this.darkModeLast = this.darkMode
	}

	/**
	 * Swap every pure white and pure black in the drawing. Called when the theme switch changes.
	 * Export does not call this: it only redraws theme-following marks.
	 */
	public invertMonochromeDrawingColors() {
		const sharelinkMatched = this.isInitDone && ShareController.instance.drawingMatches
		for (const component of this.circuitComponents) {
			this.invertComponentMonochrome(component)
		}
		Undo.invertMonochromeColors()
		Undo.syncCurrentState()
		CopyPaste.invertMonochromeColors()
		if (this.isInitDone) {
			ShareController.instance.recolored(sharelinkMatched)
			PropertyController.instance.update()
			this.saveCurrentState(false)
		}
	}

	private invertComponentMonochrome(component: CircuitComponent) {
		if (component instanceof GroupComponent) {
			for (const child of component.groupedComponents) {
				this.invertComponentMonochrome(child)
			}
		}
		for (const property of component.properties.sorted()) {
			if (!(property instanceof ColorProperty) || !property.value) {
				continue
			}
			const inverted = invertPureMonochromeColor(property.value)
			if (inverted) {
				property.updateValue(inverted, true, true)
			}
		}
	}

	/**
	 * add missing fill attributes to all symbol db entries where fill is undefined --> needs explicit setting, otherwise the color theme change does strange things.
	 * called once on initialization
	 * @param {Element} node
	 */
	private preprocessSymbolColors(node: Element) {
		//exchange all explicit blacks with defaultStroke and all explicit whites with defaultFill
		node.querySelectorAll("[fill]").forEach((elem) => {
			if (elem.getAttribute("fill") == "#000") {
				elem.setAttribute("fill", defaultStroke)
			} else if (elem.getAttribute("fill") == "#fff") {
				elem.setAttribute("fill", defaultFill)
			}
		})
		node.querySelectorAll("[stroke]").forEach((elem) => {
			if (elem.getAttribute("stroke") == "#000") {
				elem.setAttribute("stroke", defaultStroke)
			} else if (elem.getAttribute("stroke") == "#fff") {
				elem.setAttribute("stroke", defaultFill)
			}
		})

		node.querySelectorAll(".fillable").forEach((elem) => {
			if (elem.getAttribute("fill") == "none") {
				elem.setAttribute("fill", "currentFill")
			}
		})

		if (node.getAttribute("fill") == "#000") {
			node.setAttribute("fill", defaultStroke)
		} else if (node.getAttribute("fill") == "#fff") {
			node.setAttribute("fill", defaultFill)
		}

		if (node.getAttribute("stroke") == "#000") {
			node.setAttribute("stroke", defaultStroke)
		} else if (node.getAttribute("stroke") == "#fff") {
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
		}
	}
}
