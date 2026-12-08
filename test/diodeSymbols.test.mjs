import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const diodes = JSON.parse(
	execFileSync(
		process.env.PYTHON || "python3",
		[
			"-c",
			`
import json, xml.etree.ElementTree as E
root=E.parse('src/data/symbols.svg').getroot()
ns={'s':'http://www.w3.org/2000/svg'}
ids={e.get('id'):e for e in root.iter() if e.get('id')}
result=[]
for c in root.findall('.//s:component',ns):
    if c.get('tikz') not in ['empty diode','empty Schottky diode','empty Zener diode']: continue
    v=c.find('s:variant',ns); symbol=ids[v.get('for')]
    result.append({'name':c.get('display'),'overflow':symbol.get('overflow'),
        'paths':[e.get('d') for e in symbol.findall('.//s:path',ns)],
        'widths':[float(e.get('stroke-width')) for e in symbol.iter() if e.get('stroke-width')],
        'pins':[dict(e.attrib) for e in v.findall('s:pin',ns)],
        'box':list(map(float,v.get('viewBox').split()))})
print(json.dumps(result))
`,
		],
		{ encoding: "utf8" }
	)
)

test("standard diode families share compact bodies, connection pins and 0.4 pt strokes", () => {
	assert.deepEqual(
		diodes.map((d) => d.name),
		["Silicon diode", "Schottky diode", "Zener diode"]
	)
	for (const diode of diodes) {
		assert.equal(diode.overflow, "visible")
		assert.equal(diode.paths.length, 2)
		assert.equal(diode.paths[0], diodes[0].paths[0])
		assert.deepEqual(diode.pins, diodes[0].pins)
		assert.ok(diode.widths.every((w) => Math.abs(w - (0.4 * 96) / 72) < 1e-8))
		assert.ok(diode.box[2] < 16 && diode.box[3] < 16)
	}
	const [left, top, bottom] = diodes[0].paths[0].match(/-?\d*\.?\d+/g).map(Number)
	const g = 96 / 2.54 / 4
	const barReach = Math.max(...diodes[0].paths[1].match(/-?\d*\.?\d+/g).map((n) => Math.abs(Number(n))))
	assert.ok(Math.abs(barReach - 0.4 * g) < 1e-6, "cathode bar matches the resistor zigzag height")
	assert.ok(Math.abs(Math.abs(top) - barReach) < 1e-6, "triangle base matches the cathode bar")
	assert.ok(Math.abs(Math.abs(bottom) - barReach) < 1e-6, "triangle base matches the cathode bar")
	assert.ok(Math.abs(Math.abs(Number(diodes[0].pins[0].x)) - Math.abs(left)) < 1e-6)
	assert.equal(new Set(diodes.map((d) => d.paths[1])).size, 3)
})
