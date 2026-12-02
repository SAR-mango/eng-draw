/**
 * The lists of sharelinks: My sharelinks (the sharelinks the signed-in person saved) and the All sharelinks page for
 * the owner of the app. Pure functions only, so test/sharelinkList.test.ts runs them under Node.
 */

/** What the server keeps for a list: the design name and the number of components (groups and their members). */
export type SharelinkSummary = { designName: string; components: number }

/**
 * A row of GET /api/shares: a sharelink the signed-in person saved. `updated`: when Copy sharelink last saved a
 * changed drawing over it (null or absent until then).
 */
export type MySharelink = { id: string; created: string; updated?: string | null; summary: SharelinkSummary | null }

/** A row of GET /api/admin/shares. `owner` is null for a sharelink saved without a sign-in. */
export type AnySharelink = MySharelink & { owner: string | null; bytes: number }

/** Longest design name a rename stores (server/share_store.py SUMMARY_NAME_LENGTH). */
export const designNameLength = 300

/** A design name as a rename stores it: one line, without spaces at the ends (as clean_design_name on the server). */
export function cleanDesignName(name: string): string {
	return name.replace(/\s+/g, " ").trim()
}

/** The name a list shows for a drawing. */
export function drawingName(summary: SharelinkSummary | null | undefined): string {
	const name = typeof summary?.designName === "string" ? summary.designName.trim() : ""
	return name || "Untitled drawing"
}

export function countText(count: number, noun: string): string {
	return count + " " + noun + (count == 1 ? "" : "s")
}

export function componentsText(summary: SharelinkSummary | null | undefined): string {
	const count = typeof summary?.components === "number" ? summary.components : 0
	return countText(count, "component")
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024) {
		return bytes + " B"
	}
	const units = ["KB", "MB", "GB"]
	let value = bytes / 1024
	let unit = 0
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024
		unit++
	}
	return (value < 10 ? value.toFixed(1) : String(Math.round(value))) + " " + units[unit]
}

/** When a sharelink was last saved, ISO 8601: when a changed drawing was last saved over it, else when it was made. */
export function lastSaved(share: { created: string; updated?: string | null }): string {
	return share.updated || share.created
}

/** When a sharelink was saved, in the reader's time zone, or "" for a time that does not parse. */
export function savedWhen(created: string): string {
	const date = new Date(created)
	if (Number.isNaN(date.getTime())) {
		return ""
	}
	return date.toLocaleString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	})
}

/** The address of a sharelink: the folder of the page (the drawing page or the All sharelinks page) with ?share=. */
export function shareUrl(id: string, page: { origin: string; pathname: string }): string {
	return page.origin + page.pathname.replace(/[^/]*$/, "") + "?share=" + id
}

/** The sharelinks whose id, saver, or design name holds the query, ignoring case. */
export function filterSharelinks<T extends MySharelink & { owner?: string | null }>(shares: T[], query: string): T[] {
	const wanted = query.trim().toLowerCase()
	if (!wanted) {
		return shares
	}
	return shares.filter((share) =>
		[share.id, share.owner ?? "", drawingName(share.summary)].some((text) => text.toLowerCase().includes(wanted))
	)
}

/** The status line of the All sharelinks page. */
export function sharelinkTotals(shares: AnySharelink[], bytes: number): string {
	const anonymous = shares.filter((share) => !share.owner).length
	const without = anonymous ? "; " + anonymous + " saved without a sign-in" : ""
	return countText(shares.length, "sharelink") + ", " + formatBytes(bytes) + " stored" + without + "."
}

/** The question Delete asks before it deletes a sharelink. */
export function deleteQuestion(share: MySharelink & { owner?: string | null }): string {
	const when = savedWhen(lastSaved(share))
	const by = share.owner ? ", saved by " + share.owner : ""
	return (
		"Delete the sharelink saved " +
		when +
		by +
		"?\n" +
		drawingName(share.summary) +
		" (" +
		componentsText(share.summary) +
		")\n\nIts link stops working. Drawings already open from it stay as they are."
	)
}
