/**
 * The All sharelinks page, for the owner of the app: every sharelink, last saved first, with who saved it, its drawing,
 * and its size, to open or delete any of them. The server refuses the list and the deletes to anyone else.
 */
import {
	AnySharelink,
	componentsText,
	deleteQuestion,
	drawingName,
	filterSharelinks,
	formatBytes,
	lastSaved,
	savedWhen,
	shareUrl,
	sharelinkTotals,
} from "./utils/sharelinkList"

const status = document.getElementById("sharelinksStatus")
const tools = document.getElementById("sharelinksTools")
const filter = document.getElementById("sharelinksFilter") as HTMLInputElement
const table = document.getElementById("sharelinksList") as HTMLTableElement
const body = table.querySelector("tbody")
let shares: AnySharelink[] = []
let totalBytes = 0

/** A request to the sharelink routes of server/serve.py. Throws with the server's message. */
async function api(path: string, method = "GET") {
	let response: Response
	try {
		response = await fetch(new URL(path, document.baseURI), { method })
	} catch {
		throw new Error("The server could not be reached.")
	}
	const text = await response.text()
	let data: any = null
	try {
		data = text ? JSON.parse(text) : null
	} catch {
		data = null
	}
	if (!response.ok || data === null) {
		throw new Error(data?.error || "This server does not store sharelinks.")
	}
	return data
}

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

function render() {
	const shown = filterSharelinks(shares, filter.value)
	body.replaceChildren(
		...shown.map((share) =>
			element("tr", { "data-share-id": share.id }, [
				element("td", { class: "when" }, [savedWhen(lastSaved(share))]),
				element("td", { class: "owner", title: share.owner ? null : "Saved without a sign-in" }, [share.owner || "—"]),
				element("td", { class: "drawing", title: drawingName(share.summary) }, [
					element("div", { class: "name" }, [drawingName(share.summary)]),
					element("div", { class: "count" }, [componentsText(share.summary)]),
				]),
				element("td", { class: "size" }, [formatBytes(share.bytes)]),
				element("td", { class: "actions" }, [
					element(
						"a",
						{ class: "btn btn-sm btn-primary", href: shareUrl(share.id, location), target: "_blank", rel: "noopener" },
						["Open"]
					),
					element("button", { type: "button", class: "btn btn-sm btn-outline-danger", onClick: () => remove(share) }, [
						"Delete",
					]),
				]),
			])
		)
	)
	table.hidden = shown.length == 0
	const totals = sharelinkTotals(shares, totalBytes)
	status.textContent =
		shares.length && !shown.length ? totals + " None matches “" + filter.value.trim() + "”." : totals
}

async function remove(share: AnySharelink) {
	if (!window.confirm(deleteQuestion(share))) {
		return
	}
	try {
		await api("api/admin/shares/" + share.id, "DELETE")
	} catch (error) {
		status.textContent = "The sharelink was not deleted. " + error.message
		return
	}
	await load()
}

async function load() {
	try {
		;({ shares, bytes: totalBytes } = await api("api/admin/shares"))
	} catch (error) {
		status.textContent = "The sharelinks could not be read. " + error.message
		tools.hidden = true
		table.hidden = true
		return
	}
	tools.hidden = shares.length == 0
	render()
}

filter.addEventListener("input", render)

async function start() {
	let signedIn: { admin?: boolean; user?: string | null; email?: string | null } | null = null
	try {
		signedIn = await api("api/status")
	} catch {
		signedIn = null
	}
	if (signedIn?.admin) {
		await load()
	} else if (signedIn?.user) {
		status.textContent =
			"Only the owner of the app sees all sharelinks. You are signed in as " + (signedIn.email || signedIn.user) + "."
	} else {
		status.textContent = "Only the owner of the app sees all sharelinks, after signing in."
	}
}

start()
