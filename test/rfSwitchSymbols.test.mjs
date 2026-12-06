import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const shapes = JSON.parse(
	execFileSync(
		"python3",
		[
			"-c",
			`
import json,xml.etree.ElementTree as E
r=E.parse('src/data/symbols.svg').getroot(); ns={'s':r.tag.split('}')[0][1:]};ids={e.get('id'):e for e in r.iter()};result={}
wanted=['spdt','cute spdt down','cute spdt up arrow','cute spdt down arrow','normal open switch','normal closed switch','closing switch','bareantenna','bareTXantenna','bareRXantenna','tline','tlinestub','generic']
for c in r.findall('.//s:component',ns):
 if c.get('tikz') not in wanted: continue
 v=c.find('s:variant',ns);s=ids[v.get('for')]
 result[c.get('tikz')]={
  'pins':[dict(p.attrib) for p in v.findall('s:pin',ns)],
  'paths':[e.get('d') for e in s.findall('.//s:path',ns)],
  'circles':[dict(e.attrib) for e in s.findall('.//s:circle',ns)],
  'widths':[float(e.get('stroke-width')) for e in s.iter() if e.get('stroke-width') and e.get('data-latex-glyph') is None],
  'waves':len(s.findall('.//*[@data-antenna-waves]')),
  'barrel':[e.get('d') for e in s.findall('.//*[@data-tline-barrel]')],
  'mid':(v.get('x'),v.get('y')),
 }
print(json.dumps(result))
`,
		],
		{ encoding: "utf8" }
	)
)

const step = 96 / 2.54 / 4
const onGrid = (value) => Math.abs(Number(value || 0) / step - Math.round(Number(value || 0) / step)) < 1e-6

test("SPDT leads land on the quarter-centimeter grid", () => {
	for (const name of ["spdt", "cute spdt down", "cute spdt up arrow"]) {
		assert.ok(Math.abs(shapes[name].widths[0] - (0.4 * 96) / 72) < 1e-8, name)
		assert.deepEqual(shapes[name].mid, ["0", "0"])
		for (const pin of shapes[name].pins) {
			assert.ok(onGrid(pin.x) && onGrid(pin.y), `${name} ${pin.name}`)
		}
		const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual}`)
		near(Number(shapes[name].pins.find((pin) => pin.name === "in").x), -step, `${name} in`)
		assert.ok(
			shapes[name].paths.some((d) => d.startsWith("M-9.4488188976 0H")),
			`${name} common lead starts at the nearer grid point`
		)
		near(Number(shapes[name].pins.find((pin) => pin.name === "out 1").y), -step, `${name} out 1`)
		near(Number(shapes[name].pins.find((pin) => pin.name === "out 2").y), step, `${name} out 2`)
	}
	const arrow = shapes["cute spdt up arrow"]
	assert.ok(
		arrow.paths.some((d) => d.includes("A")),
		"SPDT arrow is an arc"
	)
	assert.ok(!arrow.paths.some((d) => /\bC\b/.test(d)), "SPDT arrow is not the old cubic")
	const arcRight = Math.max(
		...arrow.paths.filter((d) => d.includes("A")).flatMap((d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number))
	)
	assert.ok(arcRight < 2 * step, `SPDT arrow stays left of the throw pins: ${arcRight}`)
})

const ocirc = (96 / 2.54) * 0.03
const nearDot = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-5, `${label}: ${actual}`)

test("SPDT has open contact dots at the pivot and both throws", () => {
	for (const name of ["spdt", "cute spdt down", "cute spdt up arrow", "cute spdt down arrow"]) {
		const dots = shapes[name].circles.filter((c) => c["data-contact-dot"] === "true")
		assert.equal(dots.length, 3, name)
		for (const dot of dots) {
			nearDot(Number(dot.r), ocirc, `${name} r`)
			assert.equal(dot.fill, "#fff", name)
		}
		const at = (x, y) => dots.some((d) => Math.abs(Number(d.cx) - x) < 1e-6 && Math.abs(Number(d.cy) - y) < 1e-6)
		assert.ok(at(0, 0), `${name} pivot`)
		assert.ok(at(step, -step), `${name} upper throw`)
		assert.ok(at(step, step), `${name} lower throw`)
	}
})

test("SPST has open contact dots at both terminals", () => {
	for (const name of ["normal open switch", "normal closed switch", "closing switch"]) {
		const dots = shapes[name].circles.filter((c) => c["data-contact-dot"] === "true")
		assert.equal(dots.length, 2, name)
		const midX = Number(shapes[name].mid[0])
		const midY = Number(shapes[name].mid[1])
		const start = shapes[name].pins.find((pin) => pin.name === "START")
		const end = shapes[name].pins.find((pin) => pin.name === "END")
		const expected = [
			[midX + Number(start.x || 0), midY + Number(start.y || 0)],
			[midX + Number(end.x || 0), midY + Number(end.y || 0)],
		]
		for (const [x, y] of expected) {
			assert.ok(
				dots.some((d) => Math.abs(Number(d.cx) - x) < 1e-4 && Math.abs(Number(d.cy) - y) < 1e-4),
				`${name} missing dot at ${x},${y}`
			)
		}
		for (const dot of dots) {
			nearDot(Number(dot.r), ocirc, `${name} r`)
			assert.equal(dot.fill, "#fff", name)
		}
	}
})

test("closed SPST is a lowered blade between the contact rims, matching the open body", () => {
	const open = shapes["normal open switch"]
	const closed = shapes["normal closed switch"]
	assert.deepEqual(closed.mid, open.mid)
	assert.equal(closed.paths.length, 1)
	assert.ok(!closed.paths.some((d) => /[Vv]/.test(d)), "closed SPST has no IEEE spur")
	const segs = lineSegments(closed.paths[0])
	assert.equal(segs.length, 1)
	const [[x0, y0, x1, y1]] = segs
	assert.ok(Math.abs(y0 - y1) < 1e-6, "closed blade is on the terminal axis")
	const dots = closed.circles.filter((c) => c["data-contact-dot"] === "true")
	for (const [x, y] of [
		[x0, y0],
		[x1, y1],
	]) {
		assert.ok(
			dots.some((d) => Math.abs(Math.hypot(Number(d.cx) - x, Number(d.cy) - y) - ocirc) < 1e-4),
			`closed blade must meet a contact rim: ${x},${y}`
		)
	}
})

function lineSegments(d) {
	const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || []
	const segs = []
	let i = 0
	let x = 0
	let y = 0
	let cmd = null
	const need = { M: 2, m: 2, L: 2, l: 2, H: 1, h: 1, V: 1, v: 1 }
	while (i < tokens.length) {
		if (/^[A-Za-z]$/.test(tokens[i])) {
			cmd = tokens[i]
			i++
			if (cmd === "Z" || cmd === "z") continue
			continue
		}
		if (!cmd || !(cmd in need)) {
			i++
			continue
		}
		const n = need[cmd]
		const nums = tokens.slice(i, i + n).map(Number)
		i += n
		const x0 = x
		const y0 = y
		if (cmd === "M") [x, y] = nums
		else if (cmd === "m") {
			x += nums[0]
			y += nums[1]
		} else if (cmd === "L") {
			;[x, y] = nums
			segs.push([x0, y0, x, y])
		} else if (cmd === "l") {
			x += nums[0]
			y += nums[1]
			segs.push([x0, y0, x, y])
		} else if (cmd === "H") {
			x = nums[0]
			segs.push([x0, y0, x, y])
		} else if (cmd === "h") {
			x += nums[0]
			segs.push([x0, y0, x, y])
		} else if (cmd === "V") {
			y = nums[0]
			segs.push([x0, y0, x, y])
		} else if (cmd === "v") {
			y += nums[0]
			segs.push([x0, y0, x, y])
		}
		if (cmd === "M") cmd = "L"
		else if (cmd === "m") cmd = "l"
	}
	return segs
}

function segmentClearsDot(x0, y0, x1, y1, cx, cy, r) {
	const dx = x1 - x0
	const dy = y1 - y0
	const length2 = dx * dx + dy * dy
	let t = 0
	if (length2 > 0) t = Math.max(0, Math.min(1, ((cx - x0) * dx + (cy - y0) * dy) / length2))
	const px = x0 + t * dx
	const py = y0 + t * dy
	return Math.hypot(px - cx, py - cy) >= r - 0.02
}

test("switch strokes stop at the contact-dot rims", () => {
	const names = [
		"normal open switch",
		"normal closed switch",
		"closing switch",
		"spdt",
		"cute spdt down",
		"cute spdt up arrow",
		"cute spdt down arrow",
	]
	for (const name of names) {
		const dots = shapes[name].circles.filter((c) => c["data-contact-dot"] === "true")
		for (const d of shapes[name].paths) {
			for (const [x0, y0, x1, y1] of lineSegments(d)) {
				for (const dot of dots) {
					assert.ok(
						segmentClearsDot(x0, y0, x1, y1, Number(dot.cx), Number(dot.cy), ocirc),
						`${name} stroke enters ${dot.cx},${dot.cy}: ${d}`
					)
				}
			}
		}
	}
})

test("t-line and stub share the narrower barrel and 0.4 pt strokes", () => {
	const half = 7.93703 * 0.72092312 * 0.75
	for (const name of ["tline", "tlinestub"]) {
		assert.ok(Math.abs(shapes[name].widths[0] - (0.4 * 96) / 72) < 1e-8, name)
		assert.equal(shapes[name].barrel.length, 1)
		assert.ok(shapes[name].barrel[0].includes(String(half).slice(0, 8)))
	}
	const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual}`)
	near(Number(shapes.tline.pins[0].x), -1.5 * step, "tline start")
	near(Number(shapes.tline.pins[1].x), 1.5 * step, "tline end")
	near(Number(shapes.tlinestub.pins.find((pin) => pin.name === "end").x), 4 * step, "stub end")
})

test("antenna is a tailless triangle with the feed at the tip", () => {
	assert.equal(shapes.bareantenna.waves, 0)
	assert.equal(shapes.bareTXantenna.waves, 3)
	assert.equal(shapes.bareRXantenna.waves, 3)
	for (const name of ["bareantenna", "bareTXantenna", "bareRXantenna"]) {
		assert.ok(Math.abs(shapes[name].widths[0] - (0.4 * 96) / 72) < 1e-8, name)
		assert.deepEqual(shapes[name].mid, ["0", "0"])
		assert.equal(shapes[name].pins.length, 1)
		assert.equal(shapes[name].pins[0].name, "center")
		assert.ok(!shapes[name].paths.some((d) => /^M0 0V/.test(d)), `${name} has a mast`)
		assert.ok(shapes[name].paths[0].includes("L0 0"), `${name} tip is not at the origin`)
		assert.ok(shapes[name].paths[0].includes("M-7.0866141732 -14.1732283465"), `${name} is not 1.5 units`)
		for (const pin of shapes[name].pins) {
			assert.ok(onGrid(pin.x) && onGrid(pin.y), `${name} ${pin.name}`)
		}
	}
})

test("impedance matches the compact resistor size", () => {
	assert.ok(Math.abs(shapes.generic.widths[0] - (0.4 * 96) / 72) < 1e-8)
	const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual}`)
	near(Number(shapes.generic.pins[0].x), -0.75 * step, "start")
	near(Number(shapes.generic.pins[1].x), 0.75 * step, "end")
	assert.ok(shapes.generic.paths[0].startsWith("M-7.0866141732 -3.7795"))
	assert.ok(shapes.generic.paths[0].includes("H7.0866141732V3.7795"))
})
