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
wanted=['spdt','cute spdt down','cute spdt up arrow','bareantenna','bareTXantenna','bareRXantenna','tline','tlinestub','generic']
for c in r.findall('.//s:component',ns):
 if c.get('tikz') not in wanted: continue
 v=c.find('s:variant',ns);s=ids[v.get('for')]
 result[c.get('tikz')]={
  'pins':[dict(p.attrib) for p in v.findall('s:pin',ns)],
  'paths':[e.get('d') for e in s.findall('.//s:path',ns)],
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
		const near = (actual, expected, label) =>
			assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual}`)
		near(Number(shapes[name].pins.find((pin) => pin.name === "in").x), -2 * step, `${name} in`)
		near(Number(shapes[name].pins.find((pin) => pin.name === "out 1").y), -step, `${name} out 1`)
		near(Number(shapes[name].pins.find((pin) => pin.name === "out 2").y), step, `${name} out 2`)
	}
	assert.ok(shapes["cute spdt up arrow"].paths.some((d) => d.includes("C")))
})

test("t-line and stub share the narrower barrel and 0.4 pt strokes", () => {
	const half = 7.93703 * 0.72092312
	for (const name of ["tline", "tlinestub"]) {
		assert.ok(Math.abs(shapes[name].widths[0] - (0.4 * 96) / 72) < 1e-8, name)
		assert.equal(shapes[name].barrel.length, 1)
		assert.ok(shapes[name].barrel[0].includes(String(half).slice(0, 8)))
	}
	const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual}`)
	near(Number(shapes.tline.pins[0].x), -2 * step, "tline start")
	near(Number(shapes.tline.pins[1].x), 2 * step, "tline end")
})

test("antenna is a triangle with optional sending or receiving waves", () => {
	assert.equal(shapes.bareantenna.waves, 0)
	assert.equal(shapes.bareTXantenna.waves, 3)
	assert.equal(shapes.bareRXantenna.waves, 3)
	assert.ok(shapes.bareantenna.paths[1].includes("L0 "))
	assert.ok(onGrid(shapes.bareantenna.pins.find((pin) => pin.name === "top").y))
})

test("impedance is a 0.4 pt rectangle on the grid", () => {
	assert.ok(Math.abs(shapes.generic.widths[0] - (0.4 * 96) / 72) < 1e-8)
	const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6)
	near(Number(shapes.generic.pins[0].x), -2 * step)
	near(Number(shapes.generic.pins[1].x), 2 * step)
})
