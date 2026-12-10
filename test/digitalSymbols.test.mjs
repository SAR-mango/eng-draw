import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const names = [
	"ieeestd and port",
	"ieeestd or port",
	"ieeestd nand port",
	"ieeestd nor port",
	"ieeestd xor port",
	"ieeestd xnor port",
	"ieeestd buffer port",
	"ieeestd not port",
	"flipflop SR",
	"flipflop JK",
	"flipflop D",
	"latch",
	"latch SR",
	"latch JK",
]

const shapes = JSON.parse(
	execFileSync(
		"python3",
		[
			"-c",
			`
import json,xml.etree.ElementTree as E
r=E.parse('src/data/symbols.svg').getroot(); ns={'s':r.tag.split('}')[0][1:]};ids={e.get('id'):e for e in r.iter()}
want={${names.map((name) => JSON.stringify(name)).join(", ")}}
result={}
for c in r.findall('.//s:component',ns):
 tikz=c.get('tikz')
 if tikz not in want: continue
 opts=c.find('s:options',ns); options=[o.get('name') for o in (list(opts) if opts is not None else []) if o.get('name')]
 variants=[]
 for v in c.findall('s:variant',ns):
  s=ids[v.get('for')]
  variants.append({
   'for':v.get('for'),
   'mid':[float(v.get('x')),float(v.get('y'))],
   'option':[o.get('name') for o in v.findall('s:option',ns)],
   'pins':[dict(p.attrib) for p in v.findall('s:pin',ns)],
   'widths':[float(e.get('stroke-width')) for e in s.iter() if e.get('stroke-width')],
   'schmitt':any(e.get('data-schmitt') for e in s.iter()),
   'clock':sum(1 for e in s.iter() if e.get('data-clock')),
   'bubble':next((float(e.get('r')) for e in s.iter() if e.tag.endswith('circle') and e.get('r')), None),
   'bin':[p.get('name') for p in v.findall('s:pin',ns) if (p.get('name') or '').startswith('bin') or p.get('name') in ('bout','up','down')],
   'stick':[e.get('data-label') for e in s.iter() if e.get('data-label')],
   'glyphs':[e.get('data-latex-glyph') for e in s.iter() if e.get('data-latex-glyph')],
  })
 result[tikz]={'options':options,'variants':variants}
print(json.dumps(result))
`,
		],
		{ encoding: "utf8" }
	)
)

const step = 96 / 2.54 / 4
const stroke = (0.4 * 96) / 72
const onGrid = (value) => Math.abs(value / step - Math.round(value / step)) < 1e-6
const onHalfGrid = (value) => Math.abs(value / (step / 2) - Math.round(value / (step / 2))) < 1e-6

test("rebuilt digital pins sit on the quarter-centimeter grid with 0.4 pt strokes", () => {
	assert.equal(Object.keys(shapes).length, names.length)
	for (const name of names) {
		const symbol = shapes[name]
		assert.deepEqual(symbol.options, ["schmitt"], name)
		assert.equal(symbol.variants.length, 2, name)
		const [plain, marked] = symbol.variants
		assert.deepEqual(plain.option, [])
		assert.deepEqual(marked.option, ["schmitt"])
		assert.equal(plain.schmitt, false, name)
		assert.equal(marked.schmitt, true, name)
		for (const variant of symbol.variants) {
			assert.deepEqual(variant.mid, [0, 0], name)
			assert.ok(
				variant.widths.every((width) => Math.abs(width - stroke) < 1e-8),
				name
			)
			assert.deepEqual(variant.stick, [], name)
			if (name.startsWith("flipflop") || name.startsWith("latch")) {
				assert.ok(variant.glyphs.includes("81"), `${name} Q`)
				assert.ok(variant.glyphs.includes("overline"), `${name} Qn`)
			}
			assert.deepEqual(variant.bin, [], name)
			for (const pin of variant.pins) {
				const x = Number(pin.x || 0)
				const y = Number(pin.y || 0)
				const bodyPin = name === "ieeestd buffer port" || name === "ieeestd not port"
				if (!bodyPin) assert.ok(onGrid(x), `${name} ${pin.name} x`)
				if (name.startsWith("ieeestd ") && name.includes("port") && pin.name.startsWith("in ")) {
					assert.ok(onHalfGrid(y), `${name} ${pin.name} y`)
				} else {
					assert.ok(onGrid(y), `${name} ${pin.name} y`)
				}
			}
		}
	}
})

test("IEEE 2-input pins use uniform grid spacing; sequential terminals sit on the body", () => {
	const pin = (name, id) => shapes[name].variants[0].pins.find((item) => item.name === id)
	const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual}`)
	near(Number(pin("ieeestd and port", "in 1").x), -2 * step, "and in")
	near(Number(pin("ieeestd and port", "in 1").y), -step, "and in y")
	near(Number(pin("ieeestd and port", "in 2").y) - Number(pin("ieeestd and port", "in 1").y), 2 * step, "and spacing")
	near(Number(pin("ieeestd and port", "out").x), 2 * step, "and out")
	near(Number(pin("ieeestd nand port", "out").x), 2 * step, "nand out")
	near(Number(pin("ieeestd buffer port", "in").x), -1.1 * step, "buffer in")
	near(Number(pin("ieeestd buffer port", "out").x), -1.1 * step + 4 * step, "buffer out")
	near(Number(pin("ieeestd not port", "in").x), -1.1 * step, "not in")
	near(Number(pin("ieeestd not port", "out").x), -1.1 * step + 4 * step, "not out")
	near(Number(pin("flipflop SR", "pin 1").y), -2 * step, "sr s")
	near(Number(pin("flipflop SR", "pin 3").y), 2 * step, "sr r")
	near(Number(pin("flipflop SR", "pin 2").y), 0, "sr clock")
	near(Number(pin("flipflop JK", "pin 2").x), -2 * step, "jk clk")
	near(Number(pin("flipflop JK", "pin 2").y), 0, "jk clk y")
	near(Number(pin("latch SR", "pin 6").x), 2 * step, "latch q")
	near(Number(pin("latch SR", "pin 6").y), -2 * step, "latch q y")
	assert.equal(pin("ieeestd and port", "bin 1"), undefined)
	assert.equal(pin("ieeestd buffer port", "up"), undefined)
	near(shapes["ieeestd nand port"].variants[0].bubble, 0.2 * step, "nand bubble")
	near(shapes["ieeestd not port"].variants[0].bubble, 0.2 * step, "not bubble")
	assert.equal(shapes["ieeestd and port"].variants[0].bubble, null)
	assert.equal(shapes["ieeestd buffer port"].variants[0].bubble, null)
})

test("flip-flop and latch pin names use LaTeX Computer Modern glyphs", () => {
	const glyphs = (name) => shapes[name].variants[0].glyphs
	assert.ok(glyphs("latch").includes("68") && glyphs("latch").includes("69") && !glyphs("latch").includes("CLK"))
	assert.ok(glyphs("latch SR").includes("83") && glyphs("latch SR").includes("82"))
	assert.ok(glyphs("latch JK").includes("74") && glyphs("latch JK").includes("69"))
	assert.ok(glyphs("flipflop SR").includes("83") && glyphs("flipflop SR").includes("82"))
	assert.ok(glyphs("flipflop D").includes("68") && !glyphs("flipflop D").includes("CLK"))
	assert.ok(glyphs("flipflop JK").includes("74") && glyphs("flipflop JK").includes("75"))
})

test("flip-flops have clock triangles and latches have no clock markings", () => {
	for (const name of ["flipflop SR", "flipflop JK", "flipflop D"]) {
		for (const variant of shapes[name].variants) {
			assert.equal(variant.clock, 1, name)
			assert.ok(!variant.glyphs.includes("CLK"), name)
		}
	}
	for (const name of ["latch", "latch SR", "latch JK"]) {
		for (const variant of shapes[name].variants) {
			assert.equal(variant.clock, 0, name)
			assert.ok(!variant.glyphs.includes("CLK"), name)
		}
	}
})

test("flip-flop and latch rectangles use the CircuiTikZ 2:3 aspect ratio", () => {
	const xml = execFileSync(
		"python3",
		[
			"-c",
			`
import json,re,xml.etree.ElementTree as E
r=E.parse('src/data/symbols.svg').getroot()
ids={e.get('id'):e for e in r.iter()}
want={${["flipflop SR", "flipflop JK", "flipflop D", "latch", "latch SR", "latch JK"].map((n) => JSON.stringify(n)).join(", ")}}
out=[]
for c in r.findall('.//{*}component'):
 if c.get('tikz') not in want: continue
 for v in c.findall('{*}variant'):
  s=ids[v.get('for')]
  d=next(e.get('d') for e in s.iter() if (e.get('class') or '').find('fillable')>=0)
  nums=[float(x) for x in re.findall(r'-?[0-9.]+', d)]
  xs,ys=nums[0::2],nums[1::2]
  out.append({'name':c.get('tikz'),'for':v.get('for'),'w':max(xs)-min(xs),'h':max(ys)-min(ys)})
print(json.dumps(out))
`,
		],
		{ encoding: "utf8" }
	)
	const boxes = JSON.parse(xml)
	assert.equal(boxes.length, 12)
	for (const box of boxes) {
		assert.ok(Math.abs(box.w - 4 * step) < 1e-6, `${box.for} width ${box.w}`)
		assert.ok(Math.abs(box.h - 6 * step) < 1e-6, `${box.for} height ${box.h}`)
		assert.ok(Math.abs(box.w / box.h - 2 / 3) < 1e-6, `${box.for} ratio ${box.w / box.h}`)
	}
})

test("IEEE inversion-bubble output leads stop at the circle rims", () => {
	const xml = execFileSync(
		"python3",
		[
			"-c",
			`
import json,re,xml.etree.ElementTree as E
r=E.parse('src/data/symbols.svg').getroot()
ns={'s':r.tag.split('}')[0][1:]}
ids={e.get('id'):e for e in r.iter()}
want={'ieeestd nand port','ieeestd nor port','ieeestd xnor port','ieeestd not port'}
out=[]
for c in r.findall('.//s:component',ns):
 if c.get('tikz') not in want: continue
 for v in c.findall('s:variant',ns):
  s=ids[v.get('for')]
  circ=next(e for e in s.iter() if e.tag.endswith('circle') and e.get('r'))
  cx,rad=float(circ.get('cx')),float(circ.get('r'))
  segs=[]
  apex=None
  for p in s.iter():
   if p.tag.endswith('path'):
    d=p.get('d') or ''
    segs += [[float(a),float(b)] for a,b in re.findall(r'M(-?[0-9.]+) 0H(-?[0-9.]+)', d)]
    m=re.search(r'L(-?[0-9.]+) 0 ', d)
    if m: apex=float(m.group(1))
  out.append({'name':c.get('tikz'),'for':v.get('for'),'cx':cx,'r':rad,'segs':segs,'apex':apex})
print(json.dumps(out))
`,
		],
		{ encoding: "utf8" }
	)
	for (const item of JSON.parse(xml)) {
		const rim = item.name === "ieeestd not port" ? -1.1 * step + 4 * step : 2 * step
		assert.ok(Math.abs(item.cx + item.r - rim) < 1e-4, item.for)
		if (item.name === "ieeestd not port") {
			assert.equal(item.segs.length, 0, item.for)
			assert.ok(Math.abs(item.apex - (item.cx - item.r)) < 1e-4, `${item.for} tip touches the bubble`)
			continue
		}
		assert.ok(item.segs.length >= 1, item.for)
		for (const [a, b] of item.segs) {
			const lo = Math.min(a, b)
			const hi = Math.max(a, b)
			assert.ok(
				hi <= item.cx - item.r + 1e-6 || lo >= item.cx + item.r - 1e-6,
				`${item.for} lead ${a}–${b} enters bubble ${item.cx}±${item.r}`
			)
		}
	}
})
