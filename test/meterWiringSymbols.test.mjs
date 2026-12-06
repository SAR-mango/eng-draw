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
for c in r.findall('.//s:component',ns):
 if c.get('tikz') not in ['ammeter','voltmeter','circ','ocirc','jump crossing','cground','vcc','vee','supply-up-flat','supply-down-flat']:continue
 v=c.find('s:variant',ns);s=ids[v.get('for')]
 result[c.get('tikz')]={'pins':[dict(p.attrib) for p in v.findall('s:pin',ns)],'circles':[dict(e.attrib) for e in s.findall('.//s:circle',ns)],'paths':[e.get('d') for e in s.findall('.//s:path',ns)],'widths':[float(e.get('stroke-width')) for e in s.iter() if e.get('stroke-width')],'marks':len(s.findall('.//s:g[@data-upright-mark]',ns))}
print(json.dumps(result))
`,
		],
		{ encoding: "utf8" }
	)
)
test("meters match compact source diameter and stroke; wiring terminals align with quarter-centimeter grid", () => {
	for (const s of Object.values(shapes)) for (const w of s.widths) assert.ok(Math.abs(w - (0.4 * 96) / 72) < 1e-8)
	for (const name of ["ammeter", "voltmeter"]) {
		assert.ok(Math.abs(Number(shapes[name].circles[0].r) - 0.75 * (96 / 2.54 / 4)) < 1e-8)
		assert.equal(shapes[name].marks, 1)
		assert.equal(shapes[name].paths.length, 1)
	}
	const step = 96 / 2.54 / 4
	for (const pin of shapes["jump crossing"].pins) {
		assert.ok(Math.abs(Math.abs(Number(pin.x || pin.y)) - step) < 1e-8)
	}
	assert.equal(Number(shapes.ocirc.circles[0].cx), 0)
	assert.equal(Number(shapes.ocirc.circles[0].cy), 0)
})

test("connected and open terminals share the 0.03 cm radius at the origin", () => {
	const r = (96 / 2.54) * 0.03
	for (const name of ["circ", "ocirc"]) {
		assert.equal(Number(shapes[name].circles[0].cx), 0, name)
		assert.equal(Number(shapes[name].circles[0].cy), 0, name)
		assert.ok(Math.abs(Number(shapes[name].circles[0].r) - r) < 1e-8, `${name} r: ${shapes[name].circles[0].r}`)
	}
	assert.equal(shapes.circ.circles[0].fill, "#000")
	assert.equal(shapes.ocirc.circles[0].fill, "#fff")
})

test("supply artwork is tailless and horizontal bars span one standard grid subdivision", () => {
	const step = 96 / 2.54 / 4
	for (const name of ["supply-up-flat", "supply-down-flat"]) {
		const [left, y, right] = shapes[name].paths[0].match(/-?\d*\.?\d+/g).map(Number)
		assert.equal(y, 0)
		assert.ok(Math.abs(right - left - step) < 1e-9)
	}
	for (const name of ["vcc", "vee"]) {
		const xy = shapes[name].paths[0].match(/-?\d*\.?\d+/g).map(Number)
		const xs = xy.filter((_, i) => i % 2 === 0),
			ys = xy.filter((_, i) => i % 2 === 1)
		assert.ok(Math.max(...xs) - Math.min(...xs) < 8)
		assert.ok(Math.max(...ys) - Math.min(...ys) < 4)
	}
})
