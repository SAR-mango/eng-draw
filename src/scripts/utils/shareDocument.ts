/**
 * Sharelink documents. A sharelink saves the drawing (the same data as a .json save file), its design name, the
 * theme its colors were drawn in, and the view on the server, under a random id in the page address (?share=<id>).
 * Pure functions only, so scripts/shareDocument.test.ts runs them under Node.
 */

export const shareKind = "eng-draw-share"
const shareIdPattern = /^[A-Za-z0-9_-]{16}$/

export type ShareTheme = "dark" | "light"

/** The .json save file. Structural, so this module needs no app imports. */
export type ShareDrawing = {
	version: string
	tikzSettings: unknown
	components: Record<string, unknown>[]
}

/** The part of the canvas that was on screen, in canvas units, and the grid subdivisions. */
export type ShareView = {
	x: number
	y: number
	width: number
	height: number
	gridSubdivisions: number
}

export type ShareDocument = {
	kind: typeof shareKind
	version: 1
	drawing: ShareDrawing
	designName: string
	theme: ShareTheme
	view: ShareView | null
}

/** The sharelink a tab was opened from or last copied. Saved with the tab. */
export type TabShare = {
	id: string
	/** when the server saved the sharelink, ISO 8601 */
	created: string
	/** when a changed drawing was last saved over the sharelink, ISO 8601; absent until then */
	updated?: string
	/** fingerprint of the shared drawing and its design name, in the colors the tab shows */
	fingerprint: string
}

/** The fields of a stored tab that the sharelink tab choice reads. */
export type ShareTabState = {
	id: number
	open: string
	data: ShareDrawing
	designName?: string
	share?: TabShare
}

/** `requested` is true when the address has a share parameter; `id` is null when that parameter is malformed. */
export function shareIdFromSearch(search: string): { requested: boolean; id: string | null } {
	const params = new URLSearchParams(search)
	if (!params.has("share")) {
		return { requested: false, id: null }
	}
	const id = params.get("share")
	return { requested: true, id: id && shareIdPattern.test(id) ? id : null }
}

/** The save file of an undo snapshot: the snapshot without its selection marks. */
export function drawingOf(state: ShareDrawing): ShareDrawing {
	return {
		version: state.version,
		tikzSettings: state.tikzSettings,
		components: state.components.map(({ selected, ...component }) => component),
	}
}

/** A 64-bit hash (two 32-bit cyrb53 lanes) in hexadecimal. It tells drawings apart; it is not a security hash. */
export function fingerprint(text: string): string {
	let h1 = 0xdeadbeef ^ text.length
	let h2 = 0x41c6ce57 ^ text.length
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i)
		h1 = Math.imul(h1 ^ code, 2654435761)
		h2 = Math.imul(h2 ^ code, 1597334677)
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
	return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")
}

/**
 * Fingerprint of what a sharelink shows: the drawing of an undo snapshot or save file, and the design name.
 * Snapshots hold svg.js values (a stroke width is an SVG.Number) whose toJSON writes "0.4pt", while the copy saved
 * with a tab has only their fields ({"value":0.4,"unit":"pt"}). structuredClone makes that same copy, so a drawing on
 * screen and the same drawing read back from a saved tab get one fingerprint.
 */
export function drawingFingerprint(state: ShareDrawing, designName: string): string {
	return fingerprint(JSON.stringify({ drawing: drawingOf(structuredClone(state)), designName: designName ?? "" }))
}

const round = (value: number) => Math.round(value * 1000) / 1000

export function buildShareDocument(
	drawing: ShareDrawing,
	designName: string,
	theme: ShareTheme,
	view: ShareView | null
): ShareDocument {
	return {
		kind: shareKind,
		version: 1,
		drawing,
		designName: designName ?? "",
		theme,
		view:
			view ?
				{
					x: round(view.x),
					y: round(view.y),
					width: round(view.width),
					height: round(view.height),
					gridSubdivisions: view.gridSubdivisions,
				}
			:	null,
	}
}

function fail(reason: string): never {
	throw new Error("This sharelink cannot be opened: " + reason)
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** Checks a saved document before the page uses any of it. */
export function parseShareDocument(data: unknown): ShareDocument {
	if (!isRecord(data) || data.kind !== shareKind || data.version !== 1) {
		fail("it is not an eng-draw drawing.")
	}
	const drawing = data.drawing
	if (!isRecord(drawing) || !Array.isArray(drawing.components) || !drawing.components.every(isRecord)) {
		fail("it has no drawing.")
	}
	if (drawing.components.length == 0) {
		fail("its drawing is empty.")
	}
	const view = isRecord(data.view) ? data.view : null
	const numbers = view ? [view.x, view.y, view.width, view.height] : []
	const validView =
		numbers.length == 4 &&
		numbers.every((value) => typeof value === "number" && Number.isFinite(value)) &&
		(view.width as number) > 0 &&
		(view.height as number) > 0
	return {
		kind: shareKind,
		version: 1,
		drawing: {
			version: typeof drawing.version === "string" ? drawing.version : "",
			tikzSettings: isRecord(drawing.tikzSettings) ? drawing.tikzSettings : {},
			components: drawing.components as Record<string, unknown>[],
		},
		designName: typeof data.designName === "string" ? data.designName : "",
		theme: data.theme === "light" ? "light" : "dark",
		view:
			validView ?
				{
					x: view.x as number,
					y: view.y as number,
					width: view.width as number,
					height: view.height as number,
					gridSubdivisions:
						typeof view.gridSubdivisions === "number" && Number.isFinite(view.gridSubdivisions) ?
							view.gridSubdivisions
						:	0,
				}
			:	null,
	}
}

/**
 * The tab a sharelink in the page address opens in, or null to choose the tab as without a sharelink.
 * A reload goes back to the tab that holds the sharelink, with its edits: first the tab this browser tab showed
 * (`reloadedTab`, kept in sessionStorage, because the save at unload may not get to mark that tab closed), then a
 * closed tab that holds it. Opening the link again reuses a closed tab that still holds the unchanged drawing.
 * Otherwise the drawing goes into a closed empty tab or a new tab (load: true), so it never replaces another drawing.
 * `fetched` is false when the server did not return the sharelink; then only a tab that holds it can be used.
 */
export function chooseShareTab(
	tabs: ShareTabState[],
	shareID: string,
	reload: boolean,
	fetched: boolean,
	reloadedTab: number | null = null
): { tabID: number; load: boolean } | null {
	if (reload && reloadedTab != null) {
		const same = tabs.find((tab) => tab.id == reloadedTab && tab.share?.id == shareID)
		if (same) {
			return { tabID: same.id, load: false }
		}
	}
	const closed = tabs.filter((tab) => tab.open == "false")
	const holding = closed.filter((tab) => tab.share?.id == shareID)
	if (reload && holding.length > 0) {
		return { tabID: holding[holding.length - 1].id, load: false }
	}
	const unchanged = holding.find(
		(tab) => tab.data?.components && tab.share.fingerprint == drawingFingerprint(tab.data, tab.designName ?? "")
	)
	if (unchanged) {
		return { tabID: unchanged.id, load: false }
	}
	if (!fetched) {
		return null
	}
	const empty = closed.find((tab) => (tab.data?.components?.length ?? 0) == 0)
	if (empty) {
		return { tabID: empty.id, load: true }
	}
	let id = 0
	while (tabs.some((tab) => tab.id == id)) {
		id++
	}
	return { tabID: id, load: true }
}
