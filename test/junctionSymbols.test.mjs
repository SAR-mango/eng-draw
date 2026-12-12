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
 if c.get('tikz') not in ['summing junction','multiplying junction']:continue
 v=c.find('s:variant',ns);s=ids[v.get('for')]
 result[c.get('tikz')]={
  'pins':[dict(p.attrib) for p in v.findall('s:pin',ns)],
  'circles':[dict(e.attrib) for e in s.findall('.//s:circle',ns)],
  'scales':[e.get('transform') for e in s.findall('.//s:path',ns) if e.get('data-latex-glyph')],
  'glyphs':[e.get('data-latex-glyph') for e in s.findall('.//s:path',ns) if e.get('data-latex-glyph')],
  'corners':[{'id':e.get('data-junction-corner'),'cx':float(e.get('data-cx')),'cy':float(e.get('data-cy'))} for e in s.findall('.//s:g',ns) if e.get('data-junction-corner')],
  'signs':sorted({e.get('data-corner-sign') for e in s.findall('.//s:path',ns) if e.get('data-corner-sign')}),
  'widths':[float(e.get('stroke-width')) for e in s.iter() if e.get('stroke-width') and e.get('data-latex-glyph') is None],
 }
print(json.dumps(result))
`,
		],
		{ encoding: "utf8" }
	)
)

test("summing and multiplying junctions are 0.5 cm circles with grid terminals and corner sign slots", () => {
	const step = 96 / 2.54 / 4
	const stroke = (0.4 * 96) / 72
	const near = (actual, expected, label) =>
		assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} vs ${expected}`)
	for (const name of ["summing junction", "multiplying junction"]) {
		const shape = shapes[name]
		for (const transform of shape.scales) {
			const scale = Number(transform.match(/scale\(([\d.]+)/)[1])
			assert.ok(Math.abs((scale * 1000 * 72) / 96 - 10) < 0.15, name + " uses 10 pt math glyphs")
		}
		assert.ok(Math.abs(shape.widths[0] - stroke) < 1e-8, name)
		near(Number(shape.circles[0].cx), 0, `${name} cx`)
		near(Number(shape.circles[0].cy), 0, `${name} cy`)
		near(Number(shape.circles[0].r), step - stroke / 2, `${name} r`)
		assert.equal(shape.pins.length, 4, name)
		for (const pin of shape.pins) {
			const x = Number(pin.x || 0)
			const y = Number(pin.y || 0)
			assert.ok(Math.abs(Math.hypot(x, y) - step) < 1e-6, `${name} ${pin.name}`)
		}
		const byId = Object.fromEntries(shape.corners.map((corner) => [corner.id, corner]))
		near(byId.nw.cx, -step, "nw x")
		near(byId.nw.cy, -1.25 * step, "nw y")
		near(byId.ne.cx, step, "ne x")
		near(byId.ne.cy, -1.25 * step, "ne y")
		near(byId.sw.cx, -step, "sw x")
		near(byId.sw.cy, 1.25 * step, "sw y")
		near(byId.se.cx, step, "se x")
		near(byId.se.cy, 1.25 * step, "se y")
		assert.deepEqual(shape.signs, ["minus", "plus"])
	}
	assert.ok(shapes["summing junction"].glyphs.includes("43"))
	assert.ok(shapes["multiplying junction"].glyphs.includes("215"))
})

test("junction plus, minus and times use the default 10pt MathJax TeX outlines", () => {
	const glyphs = JSON.parse(
		execFileSync(
			"python3",
			[
				"-c",
				`
import json,xml.etree.ElementTree as E
r=E.parse('src/data/symbols.svg').getroot()
ns={'s':r.tag.split('}')[0][1:]}
out=[]
for e in r.findall('.//s:path',ns):
 g=e.get('data-latex-glyph')
 if g: out.append({'glyph':g,'d':e.get('d'),'stroke':e.get('stroke')})
print(json.dumps(out))
`,
			],
			{ encoding: "utf8" }
		)
	)
	const plus = glyphs.filter((g) => g.glyph === "43")
	const minus = glyphs.filter((g) => g.glyph === "8722")
	const times = glyphs.filter((g) => g.glyph === "215")
	assert.ok(plus.length > 0)
	assert.ok(minus.length > 0)
	assert.ok(times.length > 0)
	for (const g of plus) {
		assert.match(g.d, /^M56 237T56 250/)
		assert.equal(g.stroke, "none")
	}
	for (const g of minus) {
		assert.match(g.d, /^M84 237T84 250/)
		assert.equal(g.stroke, "none")
	}
	for (const g of times) {
		assert.match(g.d, /^M630 29Q630 9/)
		assert.equal(g.stroke, "none")
	}
})
