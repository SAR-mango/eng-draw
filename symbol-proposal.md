# Proposed symbol proportions for eng-draw

**For review only.** Keep the current 0.4 pt drawing default until this scheme has been compared at actual print size. The dimensions below describe the proposed ink on paper, after all scale factors. They are independent of zoom and grid subdivision.

## Recommendation

Use **0.4 pt for wires and leads** and **0.72 pt for the features that identify a part**. The heavier stroke is 80% thicker. At a resistor, the change happens at the first and last bends. At a transistor, the base or channel gets the heavier stroke and the leads stay thin. This makes it easier to trace a net through a dense drawing without losing the bodies.

KiCad specifies a [10 mil body outline](https://klc.kicad.org/symbol/s3/s3.3/) (0.254 mm, or 0.72 pt). Its [terminal rules](https://klc.kicad.org/symbol/s4/s4.1/) use a 100 mil grid. Use **one step, g, equal to 2.5 mm** here, close to KiCad’s 2.54 mm and exact on the existing four-division grid. Give a normal pin 1g of visible lead where space permits. The user can extend leads without stretching bodies. Changing the snap grid should never change the printed symbol.

Keep a single **10 pt LaTeX** size for signs, meter letters, pin names, references and values. KiCad uses a [common field size](https://klc.kicad.org/symbol/s3/s3.2/) of 50 mil. Adopt its consistency while retaining the editor’s paper typography. A font’s point size and the visible height of a capital are different measurements. Increase the body if a glyph needs room. Leave at least 0.25g between visible ink and a nearby outline.

## Family review

These are proposed dimensions in g. Width × height describes the body, excluding leads, unless a row says otherwise. Use a consistent terminal location across variants. Preserve the current transparent interiors, filled arrowheads and paper-colored open contacts.

| Family | Proposed geometry | Detail to check |
| --- | --- | --- |
| Resistor, inductor and impedance | 2 × 1, on a typical 4g span | Align the zigzag peaks, coil envelope and impedance rectangle. Use four equal coil arcs. |
| Capacitor | 1.6 high plates, 0.4 gap | The current plates are almost as tall as a source. Make them a little taller than the resistor. Keep variable arrows at 0.4 pt with tips outside the body. |
| Silicon, Zener and Schottky diodes | 1.2 high triangle base and cathode | Equalize the base and bar. Allow 0.2 extra at the ends for bends and hooks. |
| NPN, PNP, NMOS and PMOS | 3 × 4 terminal envelope, 2 high base or channel | Align base and gate pins across families. Use a 0.35 gate gap and the same filled emitter or source arrow. Keep a clear gap between the head and the next bend. |
| Op amp and analog buffer | 5 × 4 triangle, 2 input pitch on the op amp | Keep the two signs on the input axes. Leave room for the supply pins. The present 12 × 8 envelope dominates nearby parts. |
| Voltage, current and sinusoidal sources, ammeter and voltmeter | 3 diameter | This size already accommodates 10 pt marks. Center the sine and meter letters optically. Keep the signs upright and the current shaft thin. |
| Controlled voltage and current sources | 3.5 tip to tip on both axes | Slightly enlarge the diamond relative to a circle because it encloses less area. Keep the same marks and centers. |
| Battery | **2 long plates, 0.8 short plates**, 0.45 spacing within each cell, 0.75 between cells | Today the plates span 3 and 1.5. Separate the cell pairs and emphasize polarity by length. Give all plates the body stroke. |
| Signal and earth grounds | **1 wide** for both, down from 2. Earth bars of **1, 0.5 and 0.1** at 0.25 intervals | Give the triangle a 0.5 depth. Keep a 0.5 stem. Use the thin stroke for the bottom earth mark so it remains a line. |
| VCC/VDD and horizontal supply | 1 wide, 0.5 stem | Match the grounds and keep the upward supply easy to distinguish from the open ground triangle. |
| SPST and SPDT | 2 between contacts, 2 between throws | Use a heavy blade, thin leads and 0.35 diameter contacts. Changing state must leave all terminals fixed. |
| Open terminal, connection dot, wire crossing and current arrow | 0.35 terminal diameter, 2 × 2 crossing span, 0.9 × 0.6 arrow | Keep the bridge and terminal rim at wire weight. Keep filled direction marks distinct from connection dots. |
| Sum and multiply junctions | 2 diameter | Keep the four axes and corner signs. Give the circle the body stroke and leave the math glyphs untouched. |
| AND, OR, XOR and their inverted forms | 3.5 × 3 for two inputs, 0.4 inversion bubble | Use one common input and output span. Reserve the XOR curve and output bubble space on every variant. Grow height with input count and cap width at 5. Keep the bubble outline and Schmitt mark thin. |
| Digital buffer and NOT | 3 × 2.5 triangle envelope | Share the output terminal. Shorten the inverted triangle by the bubble diameter. |
| SR, JK and D flip-flops and latches | Start at 5 × 6 with 2 pin pitch | Size to the widest PRE, RST and complemented Q combination. Keep the same box with optional pins hidden. Use a thin clock wedge. |
| Antenna, sending and receiving | 2 × 1.5 antenna | Keep the feed fixed. Use 0.4 pt wave arcs with at least 0.35 separation. |
| Transmission line and stub | 1 diameter, minimum 2 barrel length | Match the impedance height. Stretch the straight middle only. Use the thin stroke for the inner end arc. |

The archived KiCad [power library](https://github.com/KiCad/kicad-symbols/blob/master/power.lib#L922-L934) gives Earth a 100/50/10 mil taper and [GND](https://github.com/KiCad/kicad-symbols/blob/master/power.lib#L972-L981) a 100 mil width. Its [battery](https://github.com/KiCad/kicad-symbols/blob/master/Device.lib#L130-L151) distinguishes cell pairs and varies plate thickness. The proposed 40% short-plate ratio is specific to this drawing style to make polarity more obvious.

## How to evaluate it

Print the same small circuit with 0.4, 0.6 and 0.72 pt bodies, keeping 0.4 pt wires throughout. Include a battery and ground, a transistor stage, an op amp with feedback, and an inverted gate beside a latch. Compare at 100% on paper and at normal canvas zoom. Prefer 0.72 pt if the diode hooks, MOSFET gap and inversion bubbles remain open. Choose 0.6 pt if those details close up.

Apply any approved change first to newly inserted symbols. Version the geometry for existing drawings so opening a file cannot shift a terminal away from a wire. Check both orientations, alternate states, the picker, editable SVG reload and a printed export before changing the default.
