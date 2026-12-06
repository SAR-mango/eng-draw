import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

// Use the project's required Python runtime to parse real SVG/XML, without a DOM dependency.
const symbols = JSON.parse(
	execFileSync(
		process.env.PYTHON || "python3",
		[
			"-c",
			`
import json, re, xml.etree.ElementTree as E
root = E.parse('src/data/symbols.svg').getroot()
ns = {'s': 'http://www.w3.org/2000/svg'}
symbols = {e.get('id'): e for e in root.iter() if e.get('id')}
records = []
for component in root.findall('.//s:component', ns):
    if component.get('class') not in ('sources', 'csources') or not re.search(r'(voltage|current|controlled) source', component.get('display', ''), re.I):
        continue
    for variant in component.findall('s:variant', ns):
        symbol = symbols[variant.get('for')]
        records.append({
            'id': symbol.get('id'),
            'scale': float(next(iter(symbol), symbol).get('data-artwork-scale', '1')),
            'widths': [float(e.get('stroke-width')) for e in symbol.iter() if e.get('stroke-width') and e.get('data-latex-glyph') is None],
            'uses': len(symbol.findall('.//s:use', ns)),
            'paths': [dict(e.attrib) for e in symbol.findall('.//s:path', ns)],
            'circle': [dict(e.attrib) for e in symbol.findall('.//s:circle', ns)],
            'pins': [dict(e.attrib) for e in variant.findall('s:pin', ns)],
        })
print(json.dumps(records))
`,
		],
		{ encoding: "utf8" }
	)
)

test("source bodies and markings use the same 0.4 pt stroke as drawing wires", () => {
	assert.equal(symbols.length, 27)
	for (const symbol of symbols) {
		assert.ok(symbol.widths.length > 0, symbol.id)
		for (const width of symbol.widths) assert.ok(Math.abs(width * symbol.scale - (0.4 * 96) / 72) < 1e-8, symbol.id)
		assert.deepEqual(
			symbol.pins.map((pin) => pin.name),
			["START", "END"],
			symbol.id
		)
	}
})

test("American sources have clean polarity marks and unoutlined current arrows", () => {
	for (const prefix of ["path_american-", "path_american-controlled-"]) {
		const voltage = symbols.find((symbol) => symbol.id === prefix + "voltage-source")
		assert.equal(voltage.uses, 0, "polarity marks must not depend on a live font")
		const plus = voltage.paths.find((path) => path["data-latex-glyph"] === "43")
		const minus = voltage.paths.find((path) => path["data-latex-glyph"] === "8722")
		assert.ok(plus, voltage.id)
		assert.ok(minus, voltage.id)
		assert.match(plus.transform, /scale\(/)
		assert.match(minus.transform, /scale\(/)
		assert.equal(plus.stroke, "none")
		assert.equal(minus.stroke, "none")
		assert.match(plus.d, /^M56 237T56 250/, "plus must use the default 10pt MathJax TeX outline")
		assert.match(minus.d, /^M84 237T84 250/, "minus must use the default 10pt MathJax TeX outline")
		const current = symbols.find((symbol) => symbol.id === prefix + "current-source")
		const arrow = current.paths.find((path) => path.transform?.includes("scale(4.6)"))
		assert.equal(arrow.stroke, "none", "a filled arrowhead must not grow a second outlined edge")
		assert.equal(arrow.fill, "#000")
	}
	const dc = symbols.find((symbol) => symbol.id === "path_dcisource")
	assert.equal(dc.paths.find((path) => path.transform?.includes("scale(4.6)")).stroke, "none")
})

test("refined round sources retain their centers, radii and connection pins", () => {
	for (const id of [
		"path_american-voltage-source",
		"path_american-current-source",
		"path_european-voltage-source",
		"path_european-current-source",
		"path_sinusoidal-voltage-source",
		"path_sinusoidal-current-source",
	]) {
		const symbol = symbols.find((symbol) => symbol.id === id)
		assert.deepEqual(
			symbol.circle.map(({ cx, cy, r }) => [Number(cx), Number(cy), Number(r)]),
			[[16.40544, 16.40544, 15.87408]],
			id
		)
		const pin = 15.87408 * symbol.scale
		assert.ok(Math.abs(Number(symbol.pins[0].x) + pin) < 1e-6, id)
		assert.ok(Math.abs(Number(symbol.pins[1].x) - pin) < 1e-6, id)
		if (symbol.scale !== 1) {
			assert.ok(
				Math.abs(2 * pin - 1.5 * (96 / 2.54 / 4)) < 1e-6,
				id + " body diameter is 1.5 grid units"
			)
		}
	}
})
