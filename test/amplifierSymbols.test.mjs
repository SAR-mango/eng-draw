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
 paths=[{'d':e.get('d'),**({k:e.get(k) for k in ('data-latex-glyph','data-polarity','data-cx','data-cy') if e.get(k)})} for e in s.findall('.//s:path',ns)]
 groups=[{k:e.get(k) for k in ('data-polarity','data-cx','data-cy') if e.get(k)} for e in s.findall('.//s:g',ns) if e.get('data-polarity')]
 result[c.get('tikz')]={'pins':[dict(p.attrib) for p in v.findall('s:pin',ns)],'paths':paths,'groups':groups,'widths':[float(e.get('stroke-width')) for e in s.iter() if e.get('stroke-width')]}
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
			if (pin.name === "up" || pin.name === "down") continue
			assert.ok(onGrid(Number(pin.x || 0)) && onGrid(Number(pin.y || 0)), `${name} ${pin.name}`)
		}
		const [x0, y0, x1, y1, x2, y2] = shapes[name].paths[0].d.match(/-?\d*\.?\d+/g).map(Number)
		near(x0, -2 * step, "base")
		near(y0, -2 * step, "base top")
		near(x1, 3 * step, "apex")
		near(y1, 0, "apex y")
		near(x2, -2 * step, "base")
		near(y2, 2 * step, "base bottom")
	}
	const pin = (name, id) => shapes[name].pins.find((item) => item.name === id)
	near(Number(pin("buffer", "in").x), -2 * step, "buffer in")
	near(Number(pin("buffer", "out").x), 3 * step, "buffer out")
	near(Number(pin("op amp", "+").x), -2 * step, "non-inverting input")
	near(Number(pin("op amp", "+").y), -step, "non-inverting input y")
	near(Number(pin("op amp", "-").y), step, "inverting input")
	near(Number(pin("op amp", "out").x), 3 * step, "output")
	const up = pin("op amp", "up")
	near(Number(up.x), 0.5 * step, "power pin x")
	near(Number(up.y), -step, "power pin y")
	const cross = (Number(up.x) + 2 * step) * (2 * step) - (Number(up.y) + 2 * step) * (5 * step)
	assert.ok(Math.abs(cross) < 1e-4, "power pin leaves the op amp edge")
	const plus = shapes["op amp"].groups.find((item) => item["data-polarity"] === "plus")
	const minus = shapes["op amp"].groups.find((item) => item["data-polarity"] === "minus")
	assert.ok(plus && minus)
	assert.ok(Number(plus["data-cy"]) < Number(minus["data-cy"]), "plus is on the upper input")
	assert.ok(shapes["op amp"].paths.some((path) => path["data-latex-glyph"] === "43"))
	assert.ok(shapes["op amp"].paths.some((path) => path["data-latex-glyph"] === "8722"))
	assert.equal(shapes.buffer.paths.length, 1)
	assert.ok(!shapes.buffer.paths.some((path) => /H28\.3464566929/.test(path.d)))
	assert.ok(!shapes["op amp"].paths.some((path) => /H28\.3464566929/.test(path.d)))
})
