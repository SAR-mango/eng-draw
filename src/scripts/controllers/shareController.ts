import * as SVG from "@svgdotjs/svg.js"
import { Modal, Tooltip } from "bootstrap"
import {
	CanvasController,
	MainController,
	SaveController,
	SaveFileFormat,
	Undo,
	invertMonochromeColorsInJson,
} from "../internal"
import {
	ShareDocument,
	ShareTabState,
	TabShare,
	buildShareDocument,
	chooseShareTab,
	drawingFingerprint,
	drawingOf,
	parseShareDocument,
	shareIdFromSearch,
} from "../utils/shareDocument"
import {
	MySharelink,
	cleanDesignName,
	componentsText,
	countText,
	deleteQuestion,
	drawingName,
	designNameLength,
	lastSaved,
	savedWhen,
	shareUrl as sharelinkAddress,
} from "../utils/sharelinkList"

/**
 * /api/status. A reverse proxy may name the signed-in visitor, and `user` (the user name, which owns the sharelinks they
 * save) and `email` name them; a local server has no sign-in. `admin`: the owner of the app, who sees all sharelinks.
 */
type SharingStatus = { sharing: boolean; message: string; user: string | null; email: string | null; admin: boolean }

/** The sharelink in the page address, read from the server at startup. `document` is missing when that failed. */
export type StartupShare = {
	id: string
	created?: string
	/** when a changed drawing was last saved over it, absent until then */
	updated?: string
	document?: ShareDocument
	/** why the sharelink could not be read */
	error?: string
}

/** Copy sharelink after the drawing changed: save over this tab's sharelink, make a new one, or stop. */
type SaveChoice = "over" | "new" | "cancel"

/** readStored: what the server says about a stored sharelink (see there). */
type StoredShare = { exists: boolean; designName: string | null; updated: string | null | undefined; yours: boolean | null }

/** The fingerprint of a tab whose sharelink was saved over elsewhere: no drawing has it, so the dot stays off. */
const staleFingerprint = "saved-over"

const noServerMessage = "Sharing is not available because this server does not store sharelinks."
const unreachableMessage = "The server could not be reached."
/** sessionStorage: the tab this browser tab shows for the sharelink in its address, read on a reload */
const shareTabKey = "circuitikz-designer-share-tab"
/** a note for a request that takes longer than this, in ms */
const slowRequest = 400

class ShareRequestError extends Error {
	constructor(
		message: string,
		public status: number,
		/** the answer came from the sharelink routes of server/serve.py */
		public fromServer = false
	) {
		super(message)
	}
}

/** A request to the sharelink routes of server/serve.py, relative to the page. `json` is sent as the body. */
async function api(path: string, json?: unknown, method = json === undefined ? "GET" : "POST"): Promise<any> {
	const init: RequestInit =
		json === undefined ?
			{ method }
		:	{ method, body: JSON.stringify(json), headers: { "Content-Type": "application/json" } }
	let response: Response
	try {
		response = await fetch(new URL(path, document.baseURI), init)
	} catch {
		throw new ShareRequestError(unreachableMessage, 0)
	}
	const text = await response.text()
	let data: any = null
	try {
		data = text ? JSON.parse(text) : null
	} catch {
		data = null
	}
	if (!response.ok || data === null) {
		// a server without the sharelink routes answers with its own error page
		throw new ShareRequestError(data?.error || noServerMessage, response.status, data !== null)
	}
	return data
}

async function copyText(text: string) {
	try {
		await navigator.clipboard.writeText(text)
		return true
	} catch {
		return false
	}
}

function shareUrl(id: string) {
	return sharelinkAddress(id, location)
}

/** An element with attributes and children; `on…` attributes are event listeners. */
function element(tag: string, attributes: Record<string, any> = {}, children: (Node | string)[] = []) {
	const node = document.createElement(tag)
	for (const [name, value] of Object.entries(attributes)) {
		if (value == null) {
			continue
		}
		if (name.startsWith("on")) {
			node.addEventListener(name.slice(2).toLowerCase(), value)
		} else {
			node.setAttribute(name, String(value))
		}
	}
	node.append(...children.filter((child) => child !== ""))
	return node
}

/**
 * Copy sharelink (the link icon after Redo) saves the drawing on the server and copies a permanent link to it.
 * Opening that link shows the same drawing, design name, grid, and view in a tab of its own.
 * While the drawing on screen matches the sharelink the tab was opened from or last copied, the icon has a small dot.
 * When the drawing has changed since and the sharelink is yours, a click asks whether to save the changes to that
 * sharelink (the same link then opens the new drawing) or to make a new one; for someone else's sharelink it makes a
 * new one, so theirs keeps their drawing.
 *
 * My sharelinks (an icon in the right menu, shown when you are signed in) lists the sharelinks that person
 * saved, newest first, to open, copy, or delete. For the owner of the app the list ends with a link to the All
 * sharelinks page (sharelinks.html). A sharelink that was deleted no longer counts as the tab's sharelink.
 */
export class ShareController {
	private static _instance: ShareController
	public static get instance(): ShareController {
		if (!ShareController._instance) {
			ShareController._instance = new ShareController()
		}
		return ShareController._instance
	}

	private button: HTMLElement
	private note: HTMLElement
	private noteTimer = 0
	private status: Promise<SharingStatus>
	private share: TabShare | null = null
	/** the sharelink the server returned in this page load, so it need not be asked whether it still exists */
	private confirmedID: string | null = null
	private matching = false
	private busy = false

	private choiceModal: HTMLElement
	private choiceText: HTMLElement
	private choiceLink: HTMLAnchorElement

	private mySharesItem: HTMLElement
	private mySharesModal: HTMLElement
	private mySharesWho: HTMLElement
	private mySharesBody: HTMLElement
	private mySharesMessage: HTMLElement
	private mySharesAdmin: HTMLElement
	/** counts list reads, so an older read that answers late does not replace a newer one */
	private mySharesRead = 0

	private constructor() {
		this.button = document.getElementById("shareButton")
		this.note = document.getElementById("shareNote")
		this.button.addEventListener("click", () => this.copySharelink())
		Undo.addChangeListener(() => this.update())
		MainController.instance.designName.addChangeListener(() => this.update())

		this.choiceModal = document.getElementById("shareChoiceModal")
		this.choiceText = document.getElementById("shareChoiceText")
		this.choiceLink = document.getElementById("shareChoiceLink") as HTMLAnchorElement

		this.mySharesItem = document.getElementById("mySharesItem")
		this.mySharesModal = document.getElementById("mySharesModal")
		this.mySharesWho = document.getElementById("mySharesWho")
		this.mySharesBody = document.getElementById("mySharesBody")
		this.mySharesMessage = document.getElementById("mySharesMessage")
		this.mySharesAdmin = document.getElementById("mySharesAdmin")
		document.getElementById("mySharesButton").addEventListener("click", () => {
			Modal.getOrCreateInstance(this.mySharesModal).show()
		})
		this.mySharesModal.addEventListener("show.bs.modal", () => {
			this.mySharesMessage.hidden = true
			this.renderMyShares()
		})
		this.refreshStatus()

		document.addEventListener(
			"pointerdown",
			(ev) => {
				if (!this.note.hidden && !this.note.contains(ev.target as Node)) {
					this.hideNote()
				}
			},
			{ capture: true, passive: true }
		)
		document.addEventListener("keydown", (ev) => {
			if (ev.key == "Escape") {
				this.hideNote()
			}
		})
		window.addEventListener("resize", () => {
			if (!this.note.hidden) {
				this.placeNote()
			}
		})
	}

	/** The sharelink of this tab, saved with the tab. */
	public get tabShare(): TabShare | null {
		return this.share
	}

	/** The drawing on screen matches the sharelink of this tab. */
	public get drawingMatches(): boolean {
		return this.matching
	}

	private async readStatus(): Promise<SharingStatus> {
		const text = (value: unknown) => (typeof value === "string" && value ? value : null)
		try {
			const status = await api("api/status")
			return {
				sharing: status.sharing === true,
				message: String(status.message || ""),
				user: text(status.user),
				email: text(status.email),
				admin: status.admin === true,
			}
		} catch (error) {
			return { sharing: false, message: error.message, user: null, email: null, admin: false }
		}
	}

	/** Asks the server for the status again; My sharelinks shows while sharing works and a sign-in names who is signed in. */
	private refreshStatus() {
		this.status = this.readStatus()
		this.status.then((status) => {
			const show = status.sharing && Boolean(status.user)
			if (this.mySharesItem.hidden == show) {
				this.mySharesItem.hidden = !show
				// one more icon in the right menu, which may then need its tighter spacing
				MainController.instance.layoutHeader()
			}
		})
		return this.status
	}

	private static navigationType() {
		const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined
		return entry?.type ?? "navigate"
	}

	/** Reads the sharelink in the page address from the server. Null when the address has none. */
	public startupShare(): Promise<StartupShare | null> {
		const { requested, id } = shareIdFromSearch(location.search)
		if (!requested) {
			return Promise.resolve(null)
		}
		if (!id) {
			this.showNote("This sharelink address is not valid.", "error")
			return Promise.resolve(null)
		}
		const slow = window.setTimeout(() => this.showNote("Opening the sharelink…", "info", { sticky: true }), slowRequest)
		return api("api/shares/" + id)
			.then((saved): StartupShare => {
				this.confirmedID = id
				return {
					id,
					created: String(saved.created),
					updated: typeof saved.updated === "string" ? saved.updated : undefined,
					document: parseShareDocument(saved.share),
				}
			})
			.catch((error): StartupShare => {
				let message = error.message
				if (error instanceof ShareRequestError && error.status != 404) {
					message = "The sharelink could not be opened. " + message
				}
				return { id, error: message }
			})
			.finally(() => {
				window.clearTimeout(slow)
				this.hideNote()
			})
	}

	/** The tab a sharelink from the page address opens in, or null for the tab the page opens without one. */
	public chooseTab(tabs: ShareTabState[], startup: StartupShare) {
		const type = ShareController.navigationType()
		// A duplicated browser tab copies sessionStorage and counts as back_forward, so only a reload uses the hint.
		const remembered = type == "reload" ? sessionStorage.getItem(shareTabKey) : null
		const choice = chooseShareTab(
			tabs,
			startup.id,
			type == "reload" || type == "back_forward",
			Boolean(startup.document),
			remembered === null ? null : Number(remembered)
		)
		if (!choice && startup.error) {
			this.showNote(startup.error, "error")
		}
		return choice
	}

	/** A tab was restored or created; `share` is the sharelink saved with it. */
	public tabOpened(share: TabShare | undefined) {
		this.share = share ?? null
		this.update()
		this.rememberTab()
		if (this.share && this.share.id != this.confirmedID) {
			// it may have been deleted or renamed since the tab saved it
			this.checkStored(this.share.id)
		}
	}

	/**
	 * Whether the server still has a sharelink; its design name, when a changed drawing was last saved over it (null:
	 * never), and whether the reader may save over it (`yours`). Those are null (`updated` undefined) when the server
	 * cannot tell. Only the answer of the sharelink routes that it does not exist counts as gone: when the server
	 * cannot tell (not reachable, no database), the sharelink is kept.
	 */
	private async readStored(id: string): Promise<StoredShare> {
		try {
			const saved = await api("api/shares/" + id)
			const name = saved?.share?.designName
			return {
				exists: true,
				designName: typeof name === "string" ? name : "",
				updated: typeof saved?.updated === "string" ? saved.updated : null,
				yours: saved?.yours === true,
			}
		} catch (error) {
			const gone = error instanceof ShareRequestError && error.fromServer && error.status == 404
			return { exists: !gone, designName: null, updated: undefined, yours: null }
		}
	}

	/**
	 * Brings this tab in line with its stored sharelink: a deleted one is dropped (the dot goes and the next Copy
	 * saves a new one); one saved over elsewhere (another tab or window) no longer matches the drawing on screen; a
	 * renamed one gives its new name to the drawing on screen while that drawing matches it. `keepAddress`: see
	 * forgetShare.
	 */
	private async checkStored(id: string, keepAddress = false): Promise<StoredShare> {
		const stored = await this.readStored(id)
		if (this.share?.id != id) {
			return stored
		}
		if (!stored.exists) {
			this.forgetShare(keepAddress)
			return stored
		}
		if (stored.updated !== undefined && stored.updated != (this.share.updated ?? null)) {
			// the sharelink now holds a drawing saved elsewhere, so this tab's drawing is no longer what it opens
			this.share = { ...this.share, updated: stored.updated ?? undefined, fingerprint: staleFingerprint }
			this.update()
			MainController.instance.saveCurrentState(false)
		}
		if (stored.designName !== null && this.matching && stored.designName != (MainController.instance.designName.value ?? "")) {
			this.takeName(stored.designName)
		}
		return stored
	}

	/** The drawing on screen takes the design name of its sharelink, which was renamed in My sharelinks. */
	private takeName(designName: string) {
		MainController.instance.designName.updateValue(designName, true, true)
		this.share = { ...this.share, fingerprint: this.currentFingerprint() }
		this.update()
		MainController.instance.saveCurrentState(false)
	}

	/** `keepAddress`: a new sharelink is about to take its place in the address. */
	private forgetShare(keepAddress = false) {
		const id = this.share?.id
		this.share = null
		this.update()
		if (!keepAddress && id && shareIdFromSearch(location.search).id == id) {
			// the address names the deleted sharelink; a reload then opens the tab as without one
			const address = new URL(location.href)
			address.searchParams.delete("share")
			history.replaceState(history.state, "", address)
			sessionStorage.removeItem(shareTabKey)
		}
		MainController.instance.saveCurrentState(false)
	}

	/** While the address names this tab's sharelink, a reload of this browser tab comes back to this tab. */
	private rememberTab() {
		if (this.share && shareIdFromSearch(location.search).id == this.share.id) {
			sessionStorage.setItem(shareTabKey, String(MainController.instance.currentTabID))
		}
	}

	/** Puts the drawing of the sharelink into the tab that was just opened for it. */
	public loadShare(startup: StartupShare) {
		const shared = startup.document
		const drawing = JSON.parse(JSON.stringify(shared.drawing)) as SaveFileFormat
		const theme = MainController.instance.darkMode ? "dark" : "light"
		if (shared.theme != theme) {
			// the same swap the night-mode switch makes, so the drawing reads in this theme
			invertMonochromeColorsInJson(drawing)
		}
		try {
			SaveController.instance.loadFromJSON(drawing)
		} catch (error) {
			console.error(error)
			this.showNote("This sharelink cannot be opened: its drawing is damaged.", "error")
			return
		}
		MainController.instance.designName.updateValue(shared.designName, true, true)
		if (shared.view) {
			if (shared.view.gridSubdivisions) {
				CanvasController.instance.setSettings({ majorGridSubdivisions: shared.view.gridSubdivisions })
			}
			CanvasController.instance.showArea(
				new SVG.Box(shared.view.x, shared.view.y, shared.view.width, shared.view.height)
			)
		} else {
			CanvasController.instance.fitView()
		}
		this.share = {
			id: startup.id,
			created: startup.created,
			...(startup.updated ? { updated: startup.updated } : {}),
			fingerprint: this.currentFingerprint(),
		}
		this.update()
		this.rememberTab()
		MainController.instance.saveCurrentState(false)
	}

	/** Called before and after the night-mode switch swaps black and white in the drawing. */
	public recolored(matchedBefore: boolean) {
		if (matchedBefore && this.share) {
			// the drawing still shows the sharelink, now in the colors of this theme
			this.share = { ...this.share, fingerprint: this.currentFingerprint() }
		}
		this.update()
	}

	private currentFingerprint() {
		const state = Undo.getCurrentState()
		return state ? drawingFingerprint(state, MainController.instance.designName.value ?? "") : ""
	}

	private update() {
		this.matching = Boolean(this.share) && this.currentFingerprint() == this.share.fingerprint
		this.button.classList.toggle("share-active", this.matching)
		const when = this.matching ? savedWhen(lastSaved(this.share)) : ""
		this.setTitle(
			this.matching ?
				"Copy sharelink (the drawing matches the sharelink" + (when ? " saved " + when : "") + ")"
			:	"Copy sharelink"
		)
	}

	private setTitle(title: string) {
		if (this.button.getAttribute("data-bs-title") == title) {
			return
		}
		this.button.setAttribute("data-bs-title", title)
		this.button.setAttribute("aria-label", title)
		this.applyTitle()
	}

	/**
	 * setContent on a visible tooltip shows it again, and that show can finish after updateTooltips (which runs on
	 * every selection change) has disposed it, which throws in Bootstrap. A visible tooltip gets the text once hidden.
	 */
	private applyTitle() {
		const tooltip = Tooltip.getInstance(this.button)
		if (!tooltip) {
			return
		}
		if (this.button.hasAttribute("aria-describedby")) {
			this.button.addEventListener("hidden.bs.tooltip", () => this.applyTitle(), { once: true })
			return
		}
		tooltip.setContent({ ".tooltip-inner": this.button.getAttribute("data-bs-title") })
	}

	private async copySharelink() {
		if (this.busy) {
			return
		}
		Undo.addState()
		if (this.drawingIsEmpty()) {
			this.showNote("The drawing is empty, so there is nothing to share.", "info")
			return
		}
		this.busy = true
		this.button.classList.add("busy")
		let slow = 0
		try {
			let share = this.share
			if (share) {
				// deleted since it was saved (in My sharelinks or by the owner of the app): this copy saves a new one;
				// saved over in another window: it no longer matches; renamed there: the drawing takes the new name
				const stored = await this.checkStored(share.id, true)
				share = stored.exists ? this.share : null
				if (share && !this.matching) {
					// Only your own sharelink can take the changes; someone else's keeps their drawing.
					let choice: SaveChoice = "new"
					if (stored.yours) {
						this.button.classList.remove("busy")
						choice = await this.askSaveChoice(share)
						this.button.classList.add("busy")
					}
					if (choice == "cancel") {
						return
					}
					if (choice == "new") {
						share = null
					}
				}
			}
			let saved: "same" | "over" | "new" = "same"
			if (!share || !this.matching) {
				let status = await this.status
				if (!status.sharing) {
					// the database may have come up since the page loaded
					status = await this.refreshStatus()
				}
				if (!status.sharing) {
					this.showNote(status.message, "error")
					return
				}
				// read again after the question, and before any request, so edits made while it runs do not mix in
				Undo.addState()
				const state = Undo.getCurrentState()
				if (this.drawingIsEmpty()) {
					this.showNote("The drawing is empty, so there is nothing to share.", "info")
					return
				}
				const designName = MainController.instance.designName.value ?? ""
				const viewBox = CanvasController.instance.canvas.viewbox()
				const shared = buildShareDocument(
					drawingOf(state),
					designName,
					MainController.instance.darkMode ? "dark" : "light",
					{
						x: viewBox.x,
						y: viewBox.y,
						width: viewBox.width,
						height: viewBox.height,
						gridSubdivisions: CanvasController.instance.majorGridSubdivisions,
					}
				)
				const sharedFingerprint = drawingFingerprint(state, designName)
				slow = window.setTimeout(() => this.showNote("Saving the sharelink…", "info", { sticky: true }), slowRequest)
				if (share) {
					let result: any
					try {
						result = await api("api/shares/" + share.id, shared, "PUT")
					} catch (error) {
						if (error instanceof ShareRequestError && error.fromServer && error.status == 404) {
							// deleted after the question; the next click saves a new sharelink
							this.forgetShare()
						}
						throw error
					}
					share = {
						id: share.id,
						created: String(result.created),
						updated: String(result.updated),
						fingerprint: sharedFingerprint,
					}
					saved = "over"
				} else {
					const result = await api("api/shares", shared)
					share = { id: String(result.id), created: String(result.created), fingerprint: sharedFingerprint }
					saved = "new"
				}
				this.share = share
				this.update()
				if (saved == "new" && shareIdFromSearch(location.search).requested) {
					// the address names a sharelink, so it names this one now; a reload then opens this tab
					const address = new URL(location.href)
					address.searchParams.set("share", share.id)
					history.replaceState(history.state, "", address)
					this.rememberTab()
				}
				MainController.instance.saveCurrentState(false)
			}
			window.clearTimeout(slow)
			const url = shareUrl(share.id)
			if (await copyText(url)) {
				this.showNote(saved == "over" ? "Changes saved to the sharelink, which is copied:" : "Sharelink copied:", "info", {
					url,
				})
			} else {
				this.showNote(
					(saved == "over" ? "Changes saved to the sharelink. " : "") +
						"The sharelink could not be copied to the clipboard. Right-click the link to copy it:",
					"info",
					{ url, sticky: true }
				)
			}
		} catch (error) {
			window.clearTimeout(slow)
			this.showNote("The sharelink was not saved. " + (error?.message || error), "error")
		} finally {
			this.busy = false
			this.button.classList.remove("busy")
		}
	}

	private drawingIsEmpty() {
		const state = Undo.getCurrentState()
		return !state || state.components.length == 0
	}

	/**
	 * The drawing has changed since this tab's sharelink, which is yours, was saved: save the changes to that sharelink,
	 * make a new one, or neither (Cancel, Esc, or closing the dialog).
	 */
	private askSaveChoice(share: TabShare): Promise<SaveChoice> {
		const when = savedWhen(lastSaved(share))
		this.choiceText.textContent =
			"The drawing has changed since its sharelink was saved" + (when ? " (" + when + ")" : "") + "."
		const url = shareUrl(share.id)
		this.choiceLink.href = url
		this.choiceLink.textContent = url
		const modal = Modal.getOrCreateInstance(this.choiceModal)
		return new Promise((resolve) => {
			let choice: SaveChoice = "cancel"
			const buttons = [...this.choiceModal.querySelectorAll<HTMLButtonElement>("button[data-choice]")]
			const choose = (ev: Event) => {
				choice = (ev.currentTarget as HTMLElement).dataset.choice as SaveChoice
				modal.hide()
			}
			const focusDefault = () => (this.choiceModal.querySelector('[data-choice="over"]') as HTMLElement).focus()
			for (const button of buttons) {
				button.addEventListener("click", choose)
			}
			this.choiceModal.addEventListener("shown.bs.modal", focusDefault, { once: true })
			this.choiceModal.addEventListener(
				"hidden.bs.modal",
				() => {
					for (const button of buttons) {
						button.removeEventListener("click", choose)
					}
					this.choiceModal.removeEventListener("shown.bs.modal", focusDefault)
					resolve(choice)
				},
				{ once: true }
			)
			modal.show()
		})
	}

	/** My sharelinks: the list is read again each time the dialog opens and after a delete. */
	private async renderMyShares() {
		const read = ++this.mySharesRead
		const status = await this.status
		if (read != this.mySharesRead) {
			return
		}
		this.mySharesAdmin.hidden = !status.admin
		const who = (count?: number) => {
			this.mySharesWho.replaceChildren("Signed in as " + (status.email || status.user || "nobody"))
			if (count != null) {
				this.mySharesWho.append(element("span", {}, [countText(count, "sharelink")]))
			}
		}
		who()
		if (!status.sharing || !status.user) {
			const reason = status.sharing ? "Sign in to manage your sharelinks." : status.message
			this.mySharesBody.replaceChildren(element("p", { class: "my-shares-error" }, [reason]))
			return
		}
		this.mySharesBody.replaceChildren(element("p", { class: "my-shares-empty" }, ["Reading your sharelinks…"]))
		let shares: MySharelink[]
		try {
			shares = (await api("api/shares")).shares
		} catch (error) {
			if (read == this.mySharesRead) {
				this.mySharesBody.replaceChildren(
					element("p", { class: "my-shares-error" }, ["Your sharelinks could not be read. " + error.message])
				)
			}
			return
		}
		if (read != this.mySharesRead) {
			return
		}
		who(shares.length)
		this.mySharesBody.replaceChildren(
			shares.length ?
				element("table", { class: "table align-middle my-shares-list" }, [
					element(
						"tbody",
						{},
						shares.map((share) => this.mySharesRow(share))
					),
				])
			:	element("p", { class: "my-shares-empty" }, ["You have not saved a sharelink yet."])
		)
	}

	private mySharesRow(share: MySharelink) {
		const url = shareUrl(share.id)
		const name = drawingName(share.summary)
		const when = savedWhen(lastSaved(share))
		// Below lg the dialog is narrow, so the time moves under the name and the name keeps its room.
		return element("tr", { "data-share-id": share.id }, [
			element("td", { class: "when d-none d-lg-table-cell" }, [when]),
			element("td", { class: "drawing", title: name }, [
				element("div", { class: "name" }, [
					element("span", { class: "name-text" }, [name]),
					element(
						"button",
						{
							type: "button",
							class: "rename-button material-symbols-outlined",
							title: "Rename",
							"aria-label": "Rename " + name,
							onClick: (ev: MouseEvent) =>
								this.startRename((ev.currentTarget as HTMLElement).closest("tr"), share),
						},
						["edit"]
					),
				]),
				element("div", { class: "count" }, [
					componentsText(share.summary),
					element("span", { class: "d-lg-none" }, [" · " + when]),
				]),
				// the link Copy sharelink gives for the drawing on screen
				this.matching && this.share?.id == share.id ? element("div", { class: "here" }, ["This drawing"]) : "",
			]),
			element("td", { class: "actions" }, [
				element("a", { class: "btn btn-sm btn-primary", href: url, target: "_blank", rel: "noopener" }, ["Open"]),
				element("button", { type: "button", class: "btn btn-sm btn-primary", onClick: () => this.copyListedLink(url) }, [
					"Copy link",
				]),
				element(
					"button",
					{ type: "button", class: "btn btn-sm btn-outline-danger", onClick: () => this.deleteMyShare(share) },
					["Delete"]
				),
			]),
		])
	}

	/**
	 * The pencil after a name: the name becomes a text field. Enter or leaving the field saves the new name, Esc
	 * keeps the old one (and does not close the dialog). An empty name is the untitled drawing.
	 */
	private startRename(row: HTMLElement | null, share: MySharelink) {
		const nameLine = row?.querySelector(".name") as HTMLElement | null
		if (!nameLine || nameLine.querySelector("input")) {
			return
		}
		const before = typeof share.summary?.designName === "string" ? share.summary.designName : ""
		const input = element("input", {
			type: "text",
			class: "form-control form-control-sm rename-input",
			value: before,
			maxlength: designNameLength,
			placeholder: "Untitled drawing",
			"aria-label": "New name of the drawing",
		}) as HTMLInputElement
		const shown = [...nameLine.childNodes]
		nameLine.replaceChildren(input)
		input.focus()
		input.select()
		let done = false
		const finish = (save: boolean, refocus: boolean) => {
			if (done) {
				return
			}
			done = true
			const designName = cleanDesignName(input.value)
			if (!save || designName == cleanDesignName(before)) {
				nameLine.replaceChildren(...shown)
				if (refocus) {
					;(nameLine.querySelector(".rename-button") as HTMLElement | null)?.focus()
				}
				return
			}
			input.disabled = true
			this.renameMyShare(row, share, designName, refocus)
		}
		input.addEventListener("keydown", (ev) => {
			if (ev.key == "Enter") {
				ev.preventDefault()
				finish(true, true)
			} else if (ev.key == "Escape") {
				// the dialog closes on Esc; here Esc only ends the rename
				ev.preventDefault()
				ev.stopPropagation()
				finish(false, true)
			}
		})
		input.addEventListener("blur", () => finish(true, false))
	}

	private async renameMyShare(row: HTMLElement, share: MySharelink, designName: string, refocus: boolean) {
		let summary: MySharelink["summary"]
		try {
			summary = (await api("api/shares/" + share.id, { designName }, "PATCH")).summary
		} catch (error) {
			if (error instanceof ShareRequestError && error.fromServer && error.status == 404) {
				if (this.share?.id == share.id) {
					this.forgetShare()
				}
				this.showMySharesMessage("The sharelink saved " + savedWhen(lastSaved(share)) + " was already deleted.", "info")
				this.renderMyShares()
				this.mySharesModal.focus()
				return
			}
			this.showMySharesMessage("The sharelink was not renamed. " + error.message, "error")
			this.replaceRow(row, share, refocus)
			return
		}
		const renamed: MySharelink = { ...share, summary: summary ?? { components: 0, ...share.summary, designName } }
		if (this.matching && this.share?.id == share.id) {
			// the drawing on screen is this sharelink, so it gets the same name and still matches it
			this.takeName(renamed.summary.designName)
		}
		this.replaceRow(row, renamed, refocus)
		this.showMySharesMessage("Renamed to “" + drawingName(renamed.summary) + "”.", "info")
	}

	private replaceRow(row: HTMLElement, share: MySharelink, refocus: boolean) {
		const fresh = this.mySharesRow(share)
		row.replaceWith(fresh)
		if (refocus) {
			;(fresh.querySelector(".rename-button") as HTMLElement).focus()
		}
	}

	private showMySharesMessage(text: string, kind: "info" | "error", url?: string) {
		this.mySharesMessage.replaceChildren(text)
		this.mySharesMessage.classList.toggle("error", kind == "error")
		if (url) {
			this.mySharesMessage.append(" ", element("a", { href: url, target: "_blank", rel: "noopener" }, [url]))
		}
		this.mySharesMessage.hidden = false
	}

	private async copyListedLink(url: string) {
		if (await copyText(url)) {
			this.showMySharesMessage("Sharelink copied:", "info", url)
		} else {
			this.showMySharesMessage(
				"The sharelink could not be copied to the clipboard. Right-click the link to copy it:",
				"info",
				url
			)
		}
	}

	private async deleteMyShare(share: MySharelink) {
		if (!window.confirm(deleteQuestion(share))) {
			return
		}
		const when = savedWhen(lastSaved(share))
		let message = "Deleted the sharelink saved " + when + "."
		try {
			await api("api/shares/" + share.id, undefined, "DELETE")
		} catch (error) {
			if (!(error instanceof ShareRequestError && error.fromServer && error.status == 404)) {
				this.showMySharesMessage("The sharelink was not deleted. " + error.message, "error")
				return
			}
			message = "The sharelink saved " + when + " was already deleted."
		}
		if (this.share?.id == share.id) {
			this.forgetShare()
		}
		this.showMySharesMessage(message, "info")
		this.renderMyShares()
		// The list is drawn again without the Delete button that had focus; focus stays in the dialog, so Esc closes it.
		this.mySharesModal.focus()
	}

	private showNote(text: string, kind: "info" | "error", options: { url?: string; sticky?: boolean } = {}) {
		window.clearTimeout(this.noteTimer)
		this.note.replaceChildren(text)
		this.note.classList.toggle("error", kind == "error")
		if (options.url) {
			const link = document.createElement("a")
			link.href = options.url
			link.textContent = options.url
			link.target = "_blank"
			link.rel = "noopener"
			this.note.append(" ", link)
		}
		this.note.hidden = false
		this.placeNote()
		if (!options.sticky) {
			this.noteTimer = window.setTimeout(() => this.hideNote(), kind == "error" ? 12000 : 5000)
		}
	}

	private hideNote() {
		window.clearTimeout(this.noteTimer)
		this.note.hidden = true
	}

	/** Under the link icon, kept inside the window. */
	private placeNote() {
		const header = this.note.offsetParent as HTMLElement | null
		if (!header) {
			return
		}
		const headerBox = header.getBoundingClientRect()
		const buttonBox = this.button.getBoundingClientRect()
		const width = this.note.offsetWidth
		const center = buttonBox.left + buttonBox.width / 2 - headerBox.left
		const left = Math.max(4, Math.min(center - width / 2, headerBox.width - width - 4))
		this.note.style.left = left + "px"
	}
}
