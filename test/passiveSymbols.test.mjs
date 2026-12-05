import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const symbols = JSON.parse(
	execFileSync(
		process.env.PYTHON || "python3",
		[
			"-c",
			`
import json, xml.etree.ElementTree as E
root = E.parse('src/data/symbols.svg').getroot()
ns = {'s': 'http://www.w3.org/2000/svg'}
ids = {e.get('id'): e for e in root.iter() if e.get('id')}
names = ['american resistor', 'variable american resistor', 'american inductor',
         'variable american inductor', 'capacitor', 'variable capacitor']
result = {}
for c in root.findall('.//s:component', ns):
    if c.get('tikz') not in names: continue
    v = c.find('s:variant', ns); symbol = ids[v.get('for')]
    result[c.get('tikz')] = {
        'overflow': symbol.get('overflow'),
        'box': list(map(float, v.get('viewBox').split())),
        'paths': [dict(e.attrib) for e in symbol.findall('.//s:path', ns)],
        'widths': [float(e.get('stroke-width')) for e in symbol.iter() if e.get('stroke-width')],
        'caps': [e.get('stroke-linecap') for e in symbol.iter() if e.get('stroke-linecap')],
        'pins': [dict(e.attrib) for e in v.findall('s:pin', ns)]
    }
print(json.dumps(result))
`,
		],
		{ encoding: "utf8" }
	)
)

test("compact passive geometry is not clipped at the SVG origin and uses 0.4 pt strokes", () => {
	assert.equal(Object.keys(symbols).length, 6)
	for (const symbol of Object.values(symbols)) {
		assert.equal(symbol.overflow, "visible", "negative coordinates must render above and left of the origin")
		for (const width of symbol.widths) assert.ok(Math.abs(width - (0.4 * 96) / 72) < 1e-8)
		assert.ok(symbol.caps.every((cap) => cap === "round"))
	}
	assert.ok(symbols["american resistor"].box[2] < 21)
	assert.ok(symbols["american inductor"].box[2] < 21)
})

test("variable passives share the fixed body and add the same clean arrow", () => {
	for (const name of ["american resistor", "american inductor", "capacitor"]) {
		const fixed = symbols[name],
			variable = symbols["variable " + name]
		assert.deepEqual(variable.paths.slice(0, fixed.paths.length), fixed.paths)
		assert.ok(variable.paths.some((path) => path.transform?.includes("scale(4.6)") && path.stroke === "none"))
		assert.deepEqual(variable.pins.slice(0, 2), fixed.pins.slice(0, 2))
	}
	assert.ok(symbols.capacitor.paths.some((path) => path.d.includes("7.08661417")))
	assert.ok(symbols.capacitor.box[3] < symbols["american resistor"].box[2])
})
