// Starts server/serve.py and checks the page files and the sharelink routes.
// The Postgres store is checked too when SHARE_TEST_PG_HOST, SHARE_TEST_PG_PORT, SHARE_TEST_PG_USER,
// SHARE_TEST_PG_PASSWORD, and SHARE_TEST_PG_DATABASE name a test database. That check needs pg8000:
// python -m pip install -r server/requirements.txt
// Run: ./sx test
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import test, { after } from "node:test"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const python = process.env.PYTHON || "python"
const MAX_DOCUMENT_SIZE = 16 * 1024 * 1024
// /api/status without a sign-in, as on a local server
const nobody = { user: null, email: null, admin: false }

const temporaryDirs = []
after(() => {
	for (const dir of temporaryDirs) fs.rmSync(dir, { recursive: true, force: true })
})

function temporaryDir(prefix) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
	temporaryDirs.push(dir)
	return dir
}

// A small stand-in for the built site, so the test does not need a Parcel build.
const site = temporaryDir("eng-draw-site-")
const page = `<!doctype html><html><head><title>eng-draw</title></head><body>${"<p>drawing</p>".repeat(40)}</body></html>`
const script = `console.log(${JSON.stringify("x".repeat(2000))})\n`
fs.writeFileSync(path.join(site, "index.html"), page)
fs.writeFileSync(path.join(site, "pages.test.js"), script)
fs.writeFileSync(path.join(site, "small.css"), "body{margin:0}")
fs.writeFileSync(path.join(site, "font.woff2"), Buffer.alloc(4000, 7))
fs.mkdirSync(path.join(site, "up_"))
fs.writeFileSync(path.join(site, "up_", "picture.png"), Buffer.alloc(300, 1))

function withoutDatabase(env) {
	const copy = { ...env, PYTHONDONTWRITEBYTECODE: "1" }
	for (const name of Object.keys(copy)) if (name.startsWith("PG_") || name == "SHARE_ADMINS") delete copy[name]
	return copy
}

async function startServer(args, env) {
	const child = spawn(python, ["-u", "server/serve.py", "--port", "0", "--root", site, ...args], {
		cwd: repo,
		env,
		stdio: ["ignore", "pipe", "pipe"],
	})
	let log = ""
	const base = await new Promise((resolve, reject) => {
		child.stdout.on("data", (chunk) => {
			log += chunk
			const match = / on (http:\/\/[^/\s]+)\//.exec(log)
			if (match) resolve(match[1])
		})
		child.stderr.on("data", (chunk) => {
			log += chunk
		})
		child.on("exit", (code) => reject(new Error(`serve.py exited ${code}\n${log}`)))
	})
	return { base, log: () => log, stop: () => child.kill() }
}

// node:http does not decompress, so the test sees the bytes the server sends. The path is sent as written.
function raw(url, { method = "GET", headers = {} } = {}) {
	const { hostname, port } = new URL(url)
	const requestPath = url.replace(/^http:\/\/[^/]+/, "")
	return new Promise((resolve, reject) => {
		const request = http.request({ hostname, port, path: requestPath, method, headers }, (response) => {
			const chunks = []
			response.on("data", (chunk) => chunks.push(chunk))
			response.on("end", () =>
				resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) })
			)
		})
		request.on("error", reject)
		request.end()
	})
}

// A request from a signed-in person (user null: nobody signed in).
function as(base, user, url, options = {}) {
	return fetch(`${base}${url}`, { ...options, headers: user ? { "X-Auth-Request-User": user } : {} })
}

async function postJson(base, body) {
	const response = await fetch(`${base}/api/shares`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	})
	return { status: response.status, data: await response.json() }
}

function shareDocument(name) {
	return {
		kind: "eng-draw-share",
		version: 1,
		drawing: {
			version: "0.1",
			tikzSettings: { voltages: "american" },
			components: [
				{ type: "rect", position: { x: 1.5, y: -2 }, size: { x: 40, y: 20 }, stroke: { color: "#ffffff" } },
				{ type: "wire", points: [{ x: 0, y: 0 }, { x: 37.795, y: 0 }], segmentLabels: [{ segment: 0, text: "VIN" }] },
			],
		},
		designName: name,
		theme: "dark",
		view: { x: -20.5, y: -300.25, width: 640, height: 360, gridSubdivisions: 8 },
	}
}

const stores = [{ name: "folder store", args: () => ["--share-dir", temporaryDir("eng-draw-shares-")], env: withoutDatabase(process.env) }]
if (process.env.SHARE_TEST_PG_HOST) {
	stores.push({
		name: "Postgres store",
		args: () => [],
		env: {
			...withoutDatabase(process.env),
			PG_HOST: process.env.SHARE_TEST_PG_HOST,
			PG_PORT: process.env.SHARE_TEST_PG_PORT || "5432",
			PG_USER: process.env.SHARE_TEST_PG_USER,
			PG_PASSWORD: process.env.SHARE_TEST_PG_PASSWORD,
			PG_DATABASE: process.env.SHARE_TEST_PG_DATABASE,
		},
	})
}

for (const store of stores) {
	test(`${store.name}: a drawing saves and reads back unchanged`, async () => {
		const server = await startServer(store.args(), store.env)
		try {
			const { base } = server
			assert.deepEqual(await (await fetch(`${base}/api/status`)).json(), { sharing: true, message: "", ...nobody })
			const document = shareDocument("Power path – ünïcode ⌘")
			const saved = await postJson(base, document)
			assert.equal(saved.status, 201, JSON.stringify(saved))
			assert.match(saved.data.id, /^[A-Za-z0-9_-]{16}$/)
			assert.ok(!Number.isNaN(Date.parse(saved.data.created)), saved.data.created)

			const opened = await fetch(`${base}/api/shares/${saved.data.id}`)
			assert.equal(opened.status, 200)
			assert.equal(opened.headers.get("cache-control"), "no-cache")
			const back = await opened.json()
			assert.equal(back.id, saved.data.id)
			assert.equal(back.created, saved.data.created)
			assert.equal(back.updated, null, "never saved over")
			assert.equal(back.yours, true, "saved and read without a sign-in")
			assert.deepEqual(back.share, document)

			// The server does not merge copies; the page reuses a link for an unchanged drawing itself.
			const again = await postJson(base, document)
			assert.equal(again.status, 201)
			assert.notEqual(again.data.id, saved.data.id)
		} finally {
			server.stop()
		}
	})

	test(`${store.name}: damaged and unknown requests are refused`, async () => {
		const server = await startServer(store.args(), store.env)
		try {
			const { base } = server
			const refused = async (body, pattern) => {
				const answer = await postJson(base, body)
				assert.equal(answer.status, 400, JSON.stringify(answer))
				assert.match(answer.data.error, pattern)
			}
			await refused({ ...shareDocument("a"), kind: "schematic-pdf-share" }, /This is not an eng-draw drawing/)
			await refused({ ...shareDocument("a"), version: 2 }, /This is not an eng-draw drawing/)
			await refused("{", /not valid JSON/)
			await refused('{"kind": "eng-draw-share", "version": 1, "x": NaN}', /not valid JSON/)
			await refused({ ...shareDocument("a"), drawing: { components: {} } }, /has no drawing/)
			await refused({ ...shareDocument("a"), drawing: { version: "0.1", components: [] } }, /The drawing is empty/)

			const tooLarge = await raw(`${base}/api/shares`, {
				method: "POST",
				headers: { "Content-Type": "application/json", "Content-Length": String(MAX_DOCUMENT_SIZE + 1) },
			})
			assert.equal(tooLarge.status, 413)
			assert.match(JSON.parse(tooLarge.body).error, /too large/)

			const missing = await fetch(`${base}/api/shares/AAAAAAAAAAAAAAAA`)
			assert.equal(missing.status, 404)
			assert.equal((await missing.json()).error, "This sharelink does not exist.")
			assert.equal((await fetch(`${base}/api/shares/short`)).status, 404)
			assert.equal((await fetch(`${base}/api/shares`)).status, 403, "the list of your sharelinks needs a sign-in")
			assert.equal((await raw(`${base}/api/status`, { method: "HEAD" })).status, 405)
		} finally {
			server.stop()
		}
	})

	test(`${store.name}: each person lists and deletes only the sharelinks they saved`, async () => {
		const server = await startServer(store.args(), store.env)
		try {
			const { base } = server
			// The Postgres test database keeps earlier runs, so the people are new each run.
			const run = Date.now()
			const ann = `ann.${run}@example.com`
			const bob = `bob.${run}@example.com`
			const save = async (user, document) => {
				const response = await as(base, user, "/api/shares", { method: "POST", body: JSON.stringify(document) })
				assert.equal(response.status, 201)
				return (await response.json()).id
			}
			const list = async (user) => (await as(base, user, "/api/shares")).json()

			// The status names who is signed in: the user name in lower case, and the email as given.
			const status = await (
				await fetch(`${base}/api/status`, {
					headers: { "X-Auth-Request-User": ann.toUpperCase(), "X-Auth-Request-Email": "Ann.Lee@example.com" },
				})
			).json()
			assert.deepEqual([status.sharing, status.user, status.email, status.admin], [true, ann, "Ann.Lee@example.com", false])
			// A malformed or doubled sign-in header names nobody.
			assert.equal((await (await as(base, "not a user", "/api/status")).json()).user, null)
			const doubled = await raw(`${base}/api/status`, { headers: { "X-Auth-Request-User": [ann, bob] } })
			assert.equal(JSON.parse(doubled.body).user, null)

			const grouped = shareDocument("Grouped")
			grouped.drawing.components.push({ type: "group", components: [{ type: "rect" }, { type: "group", components: [{ type: "wire" }] }] })
			const first = await save(ann, shareDocument("Power path"))
			await new Promise((resolve) => setTimeout(resolve, 50))
			const second = await save(ann, grouped)
			const bobs = await save(bob, shareDocument("Bob's"))
			const nobodys = await save(null, shareDocument("Saved without a sign-in"))

			// Newest first, with the design name and the components (a group and each component in it count).
			const anns = await list(ann.toUpperCase())
			assert.equal(anns.user, ann)
			assert.deepEqual(
				anns.shares.map((share) => [share.id, share.summary]),
				[
					[second, { designName: "Grouped", components: 6 }],
					[first, { designName: "Power path", components: 2 }],
				]
			)
			assert.ok(anns.shares.every((share) => !Number.isNaN(Date.parse(share.created))), JSON.stringify(anns))
			assert.deepEqual((await list(bob)).shares.map((share) => share.id), [bobs])
			assert.deepEqual((await list(`carl.${run}@example.com`)).shares, [])

			const refused = await as(base, null, "/api/shares")
			assert.equal(refused.status, 403)
			assert.equal((await refused.json()).error, "Sign in to manage your sharelinks.")

			// Only the person who saved a sharelink deletes it; nobody owns one saved without a sign-in.
			for (const [user, id] of [[bob, first], [ann, nobodys], [null, first]]) {
				const answer = await as(base, user, `/api/shares/${id}`, { method: "DELETE" })
				assert.equal(answer.status, 403, `${user} deleted ${id}`)
			}
			const notYours = await as(base, bob, `/api/shares/${first}`, { method: "DELETE" })
			assert.equal((await notYours.json()).error, "Only the person who saved a sharelink can delete it.")
			const deleted = await as(base, ann, `/api/shares/${first}`, { method: "DELETE" })
			assert.deepEqual([deleted.status, await deleted.json()], [200, { deleted: true }])
			assert.equal((await fetch(`${base}/api/shares/${first}`)).status, 404)
			assert.equal((await as(base, ann, `/api/shares/${first}`, { method: "DELETE" })).status, 404)
			assert.equal((await as(base, ann, "/api/shares/AAAAAAAAAAAAAAAA", { method: "DELETE" })).status, 404)
			assert.deepEqual((await list(ann)).shares.map((share) => share.id), [second])
			// The other sharelinks still open.
			for (const id of [second, bobs, nobodys]) {
				assert.equal((await fetch(`${base}/api/shares/${id}`)).status, 200, id)
			}
		} finally {
			server.stop()
		}
	})

	test(`${store.name}: the person who saved a sharelink renames it`, async () => {
		const server = await startServer(store.args(), { ...store.env, SHARE_ADMINS: "owner@example.com" })
		try {
			const { base } = server
			const run = Date.now()
			const ann = `ann.${run}@example.com`
			const rename = (user, id, body) =>
				as(base, user, `/api/shares/${id}`, { method: "PATCH", body: typeof body === "string" ? body : JSON.stringify(body) })
			const document = shareDocument("Power path")
			const id = (await (await as(base, ann, "/api/shares", { method: "POST", body: JSON.stringify(document) })).json()).id
			const nobodys = (await postJson(base, shareDocument("Nobody's"))).data.id

			// A new name: one line, without spaces at the ends; the link then opens with it, and nothing else changes.
			const renamed = await rename(ann.toUpperCase(), id, { designName: "  Power path\n rev B – ünïcode  " })
			assert.deepEqual([renamed.status, await renamed.json()], [200, { renamed: true, summary: { designName: "Power path rev B – ünïcode", components: 2 } }])
			const opened = await (await fetch(`${base}/api/shares/${id}`)).json()
			assert.deepEqual(opened.share, { ...document, designName: "Power path rev B – ünïcode" })
			assert.deepEqual((await (await as(base, ann, "/api/shares")).json()).shares.map((share) => [share.id, share.summary.designName]), [[id, "Power path rev B – ünïcode"]])
			const listed = (await (await as(base, "owner@example.com", "/api/admin/shares")).json()).shares.find((share) => share.id == id)
			assert.equal(listed.summary.designName, "Power path rev B – ünïcode")
			assert.equal(listed.bytes, Buffer.byteLength(JSON.stringify(opened.share)))
			// An empty name is the untitled drawing.
			assert.equal((await rename(ann, id, { designName: "   " })).status, 200)
			assert.equal((await (await fetch(`${base}/api/shares/${id}`)).json()).share.designName, "")

			// Only the person who saved it; a name that is not one line of text is refused.
			const notYours = await rename(`bob.${run}@example.com`, id, { designName: "Bob's" })
			assert.deepEqual([notYours.status, (await notYours.json()).error], [403, "Only the person who saved a sharelink can rename it."])
			assert.equal((await rename(ann, nobodys, { designName: "Mine" })).status, 403)
			assert.equal((await rename(null, id, { designName: "Anyone" })).status, 403)
			assert.equal((await rename(ann, "AAAAAAAAAAAAAAAA", { designName: "Gone" })).status, 404)
			for (const [body, pattern] of [
				[{ designName: 7 }, /must be text/],
				[{ designName: "x".repeat(301) }, /at most 300 characters/],
				[{ name: "x" }, /needs a designName/],
				["{", /not valid JSON/],
			]) {
				const answer = await rename(ann, id, body)
				assert.equal(answer.status, 400, JSON.stringify(body))
				assert.match((await answer.json()).error, pattern)
			}
			assert.equal((await rename(ann, id, { designName: "x".repeat(300) })).status, 200)
			assert.equal((await (await fetch(`${base}/api/shares/${nobodys}`)).json()).share.designName, "Nobody's")
		} finally {
			server.stop()
		}
	})

	test(`${store.name}: the person who saved a sharelink saves a changed drawing over it`, async () => {
		const server = await startServer(store.args(), { ...store.env, SHARE_ADMINS: "owner@example.com" })
		try {
			const { base } = server
			const run = Date.now()
			const ann = `ann.${run}@example.com`
			const bob = `bob.${run}@example.com`
			const save = async (user, document) =>
				(await (await as(base, user, "/api/shares", { method: "POST", body: JSON.stringify(document) })).json()).id
			const saveOver = (user, id, body) =>
				as(base, user, `/api/shares/${id}`, { method: "PUT", body: typeof body === "string" ? body : JSON.stringify(body) })
			const read = async (user, id) => (await as(base, user, `/api/shares/${id}`)).json()

			const older = await save(ann, shareDocument("Older"))
			await new Promise((resolve) => setTimeout(resolve, 1100))
			const id = await save(ann, shareDocument("Power path"))
			const first = await read(ann.toUpperCase(), id)
			assert.deepEqual([first.updated, first.yours], [null, true])
			assert.equal((await read(bob, id)).yours, false, "someone else's")
			assert.equal((await read(null, id)).yours, false, "saved with a sign-in, read without one")

			// The same link opens the new drawing; the creation time stays and the time of this save is recorded.
			const changed = shareDocument("Power path rev B")
			changed.drawing.components.push({ type: "ellipse", position: { x: 0, y: 0 }, size: { x: 10, y: 10 } })
			changed.theme = "light"
			await new Promise((resolve) => setTimeout(resolve, 1100))
			const answer = await saveOver(ann, id, changed)
			assert.equal(answer.status, 200)
			const saved = await answer.json()
			assert.deepEqual(Object.keys(saved).sort(), ["created", "id", "updated"])
			assert.deepEqual([saved.id, saved.created], [id, first.created])
			assert.ok(Date.parse(saved.updated) > Date.parse(saved.created), JSON.stringify(saved))
			const opened = await read(bob, id)
			assert.deepEqual([opened.created, opened.updated], [first.created, saved.updated])
			assert.deepEqual(opened.share, changed)

			// The lists show the new summary and the time of the save, and put the share first again.
			const mine = (await (await as(base, ann, "/api/shares")).json()).shares
			assert.deepEqual(
				mine.map((share) => [share.id, share.summary, share.updated]),
				[
					[id, { designName: "Power path rev B", components: 3 }, saved.updated],
					[older, { designName: "Older", components: 2 }, null],
				]
			)
			await saveOver(ann, older, shareDocument("Older, saved again"))
			assert.deepEqual((await (await as(base, ann, "/api/shares")).json()).shares.map((share) => share.id), [older, id])
			const listed = (await (await as(base, "owner@example.com", "/api/admin/shares")).json()).shares
			const row = listed.find((share) => share.id == id)
			assert.deepEqual([row.updated, row.bytes], [saved.updated, Buffer.byteLength(JSON.stringify(changed))])

			// Only the person who saved it; a sharelink saved without a sign-in only without one (the local server).
			const notYours = await saveOver(bob, id, shareDocument("Bob's"))
			assert.deepEqual([notYours.status, (await notYours.json()).error], [403, "Only the person who saved a sharelink can save over it."])
			assert.equal((await saveOver(null, id, shareDocument("Anyone"))).status, 403)
			assert.equal((await saveOver(ann, "AAAAAAAAAAAAAAAA", shareDocument("Gone"))).status, 404)
			const nobodys = (await postJson(base, shareDocument("Nobody's"))).data.id
			assert.equal((await read(null, nobodys)).yours, true)
			assert.equal((await read(ann, nobodys)).yours, false)
			assert.equal((await saveOver(ann, nobodys, shareDocument("Mine"))).status, 403)
			assert.equal((await saveOver(null, nobodys, shareDocument("Nobody's, changed"))).status, 200)
			assert.equal((await read(null, nobodys)).share.designName, "Nobody's, changed")
			for (const [body, pattern] of [
				[{ ...shareDocument("a"), kind: "other" }, /This is not an eng-draw drawing/],
				[{ ...shareDocument("a"), drawing: { version: "0.1", components: [] } }, /The drawing is empty/],
				["{", /not valid JSON/],
			]) {
				const refused = await saveOver(ann, id, body)
				assert.equal(refused.status, 400, JSON.stringify(body))
				assert.match((await refused.json()).error, pattern)
			}
			assert.deepEqual((await read(ann, id)).share, changed, "a refused save changes nothing")
		} finally {
			server.stop()
		}
	})

	test(`${store.name}: the owner of the app lists every sharelink and deletes any`, async () => {
		const run = Date.now()
		const boss = `boss.${run}@example.com`
		const ann = `ann.${run}@example.com`
		const server = await startServer(store.args(), { ...store.env, SHARE_ADMINS: ` someone@example.com, ${boss.toUpperCase()} ` })
		try {
			const { base } = server
			const save = async (user, document) =>
				(await (await as(base, user, "/api/shares", { method: "POST", body: JSON.stringify(document) })).json()).id
			const statusOf = async (user) => (await as(base, user, "/api/status")).json()
			assert.deepEqual([(await statusOf(boss)).admin, (await statusOf(ann)).admin, (await statusOf(null)).admin], [true, false, false])

			const annDocument = shareDocument("Ann's – ünïcode")
			const annShare = await save(ann, annDocument)
			// The folder store orders sharelinks saved in the same second by file time.
			await new Promise((resolve) => setTimeout(resolve, 50))
			const nobodys = await save(null, shareDocument(""))

			// Only the owner of the app sees the list and deletes from it.
			for (const user of [ann, null]) {
				const refused = await as(base, user, "/api/admin/shares")
				assert.equal(refused.status, 403)
				assert.equal((await refused.json()).error, "Only the owner of the app sees all sharelinks.")
				assert.equal((await as(base, user, `/api/admin/shares/${nobodys}`, { method: "DELETE" })).status, 403)
			}
			const listed = await (await as(base, boss, "/api/admin/shares")).json()
			const row = (id) => listed.shares.find((share) => share.id === id)
			assert.deepEqual(listed.shares.slice(0, 2).map((share) => share.id), [nobodys, annShare])
			assert.deepEqual(
				{ ...row(annShare), created: undefined },
				{
					id: annShare,
					created: undefined,
					updated: null,
					owner: ann,
					summary: { designName: "Ann's – ünïcode", components: 2 },
					// the stored text, in bytes
					bytes: Buffer.byteLength(JSON.stringify(annDocument)),
				}
			)
			assert.deepEqual([row(nobodys).owner, row(nobodys).summary], [null, { designName: "", components: 2 }])
			assert.equal(listed.bytes, listed.shares.reduce((total, share) => total + share.bytes, 0))

			// The owner of the app deletes any sharelink, also one saved without a sign-in.
			assert.deepEqual(await (await as(base, boss, `/api/admin/shares/${annShare}`, { method: "DELETE" })).json(), { deleted: true })
			assert.equal((await fetch(`${base}/api/shares/${annShare}`)).status, 404)
			assert.equal((await as(base, boss, `/api/admin/shares/${nobodys}`, { method: "DELETE" })).status, 200)
			assert.equal((await as(base, boss, `/api/admin/shares/${nobodys}`, { method: "DELETE" })).status, 404)
			assert.ok(!(await (await as(base, boss, "/api/admin/shares")).json()).shares.some((share) => [annShare, nobodys].includes(share.id)))
		} finally {
			server.stop()
		}
	})
}

test("folder store: sharelinks saved before owners and summaries were recorded", async () => {
	const dir = temporaryDir("eng-draw-shares-")
	fs.mkdirSync(path.join(dir, "shares"))
	const document = JSON.stringify(shareDocument("Older"))
	fs.writeFileSync(path.join(dir, "shares", "OlderOlderOlder0.json"), JSON.stringify({ created: "2026-11-10T12:00:00+00:00", document }))
	// SHARE_ADMINS names who can list every sharelink. Nobody is an admin when it is unset.
	const env = { ...withoutDatabase(process.env), SHARE_ADMINS: "owner@example.com" }
	const server = await startServer(["--share-dir", dir], env)
	try {
		const { base } = server
		const listed = await (await as(base, "owner@example.com", "/api/admin/shares")).json()
		assert.deepEqual(listed.shares, [
			{
				id: "OlderOlderOlder0",
				created: "2026-11-10T12:00:00+00:00",
				updated: null,
				owner: null,
				summary: { designName: "Older", components: 2 },
				bytes: Buffer.byteLength(document),
			},
		])
		assert.equal((await (await fetch(`${base}/api/shares/OlderOlderOlder0`)).json()).share.designName, "Older")
		assert.equal((await as(base, "someone@example.com", "/api/shares/OlderOlderOlder0", { method: "DELETE" })).status, 403)
	} finally {
		server.stop()
	}
})

test("without a share store the page loads and sharing reports that it is not connected", async () => {
	const server = await startServer([], withoutDatabase(process.env))
	try {
		const { base } = server
		const message = "Sharing is not available because the share database is not connected."
		assert.deepEqual(await (await fetch(`${base}/api/status`)).json(), { sharing: false, message, ...nobody })
		const answer = await postJson(base, shareDocument("a"))
		assert.equal(answer.status, 503)
		assert.equal(answer.data.error, message)
		assert.equal((await fetch(`${base}/api/shares/AAAAAAAAAAAAAAAA`)).status, 503)
		assert.equal((await as(base, null, "/api/shares")).status, 403)
		const signedIn = await as(base, "ann@example.com", "/api/shares")
		assert.deepEqual([signedIn.status, (await signedIn.json()).error], [503, message])
		assert.equal((await as(base, "owner@example.com", "/api/admin/shares")).status, 403)
		assert.equal((await (await as(base, "owner@example.com", "/api/status")).json()).admin, false)
		assert.equal((await fetch(`${base}/api/shares/AAAAAAAAAAAAAAAA`, { method: "PUT", body: JSON.stringify(shareDocument("a")) })).status, 503)
		assert.match(server.log(), /sharelinks: not connected/)
	} finally {
		server.stop()
	}
})

test("page files: no-cache, gzip when accepted, 304, no listings, nothing outside the root", async () => {
	const server = await startServer([], withoutDatabase(process.env))
	try {
		const { base } = server
		const plain = await raw(`${base}/`)
		assert.equal(plain.status, 200)
		assert.equal(plain.headers["cache-control"], "no-cache")
		assert.equal(plain.headers["content-type"], "text/html; charset=utf-8")
		assert.equal(plain.headers["content-encoding"], undefined)
		assert.equal(plain.headers.vary, "Accept-Encoding")
		assert.equal(plain.body.toString(), page)

		const packed = await raw(`${base}/?share=AAAAAAAAAAAAAAAA`, { headers: { "Accept-Encoding": "gzip, deflate, br" } })
		assert.equal(packed.headers["content-encoding"], "gzip")
		assert.equal(Number(packed.headers["content-length"]), packed.body.length)
		assert.ok(packed.body.length < page.length / 2, `${packed.body.length} bytes`)
		assert.equal(gunzipSync(packed.body).toString(), page)

		const code = await raw(`${base}/pages.test.js`, { headers: { "Accept-Encoding": "gzip" } })
		assert.equal(code.headers["content-type"], "text/javascript; charset=utf-8")
		assert.equal(gunzipSync(code.body).toString(), script)
		const refused = await raw(`${base}/pages.test.js`, { headers: { "Accept-Encoding": "gzip;q=0, identity" } })
		assert.equal(refused.headers["content-encoding"], undefined)
		assert.equal(refused.body.toString(), script)
		// too small to be worth compressing, and types that are compressed already
		assert.equal((await raw(`${base}/small.css`, { headers: { "Accept-Encoding": "gzip" } })).headers["content-encoding"], undefined)
		const font = await raw(`${base}/font.woff2`, { headers: { "Accept-Encoding": "gzip" } })
		assert.equal(font.headers["content-type"], "font/woff2")
		assert.equal(font.headers["content-encoding"], undefined)

		const unchanged = await raw(`${base}/pages.test.js`, { headers: { "If-Modified-Since": code.headers["last-modified"] } })
		assert.equal(unchanged.status, 304)
		assert.equal(unchanged.body.length, 0)

		const folder = await raw(`${base}/up_`)
		assert.equal(folder.status, 301)
		assert.equal(folder.headers.location, "/up_/")
		assert.equal((await raw(`${base}/up_/`)).status, 404, "a folder listing is shown")
		assert.equal((await raw(`${base}/up_/picture.png`)).headers["content-type"], "image/png")
		assert.equal((await raw(`${base}/../../server/serve.py`)).status, 404)
		assert.equal((await raw(`${base}/serve.py`)).status, 404)
	} finally {
		server.stop()
	}
})
