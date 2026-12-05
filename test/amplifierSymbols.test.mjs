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
 if c.get('tikz') not in ['buffer','op amp']:continue
 v=c.find('s:variant',ns);s=ids[v.get('for')]
 paths=[];glyphs=[]
 for e in s.findall('.//s:path',ns):
  (glyphs if e.get('data-latex-glyph') else paths).append(e.get('data-latex-glyph') or e.get('d'))
 result[c.get('tikz')]={'pins':[dict(p.attrib) for p in v.findall('s:pin',ns)],'paths':paths,'glyphs':glyphs,'widths':[float(e.get('stroke-width')) for e in s.iter() if e.get('stroke-width')]}
print(json.dumps(result))
`,
		],
		{ encoding: "utf8" }
	)
)

test("buffer and op amp terminals sit on the quarter-centimeter grid", () => {
	const step = 96 / 2.54 / 4
	const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual}`)
	const onGrid = (value) => Math.abs(value / step - Math.round(value / step)) < 1e-6
	for (const name of ["buffer", "op amp"]) {
		assert.ok(Math.abs(shapes[name].widths[0] - (0.4 * 96) / 72) < 1e-8)
		for (const pin of shapes[name].pins) {
			assert.ok(onGrid(Number(pin.x || 0)) && onGrid(Number(pin.y || 0)), `${name} ${pin.name}`)
		}
		const [x0, y0, x1, y1, x2, y2] = shapes[name].paths[0].match(/-?\d*\.?\d+/g).map(Number)
		near(x0, -2 * step, "base")
		near(y0, -2 * step, "base top")
		near(x1, 2 * step, "apex")
		near(y1, 0, "apex y")
		near(x2, -2 * step, "base")
		near(y2, 2 * step, "base bottom")
	}
	const pin = (name, id) => shapes[name].pins.find((item) => item.name === id)
	near(Number(pin("buffer", "in").x), -3 * step, "buffer in")
	near(Number(pin("buffer", "out").x), 3 * step, "buffer out")
	near(Number(pin("op amp", "-").y), -step, "inverting input")
	near(Number(pin("op amp", "+").y), step, "non-inverting input")
	near(Number(pin("op amp", "out").x), 3 * step, "output")
	const up = pin("op amp", "up")
	const cross = (Number(up.x) + 2 * step) * (2 * step) - (Number(up.y) + 2 * step) * (4 * step)
	assert.ok(Math.abs(cross) < 1e-4, "power pin leaves the op amp edge")
	assert.deepEqual(shapes["op amp"].glyphs, ["8722", "43"])
	assert.deepEqual(shapes.buffer.glyphs, [])
})
