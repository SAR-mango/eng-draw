# Symbol proportions for eng-draw

Implemented on 2026-12-12 for new components. The dimensions below describe ink on paper, independent of zoom and grid subdivision.

## Line weights and text

Use **0.4 pt for wires and leads** and **0.72 pt for the features that identify a part**. The heavier stroke is 80% thicker. At a resistor, the change happens at the first and last bends. At a transistor, the base or channel gets the heavier stroke and the leads stay thin. This makes it easier to trace a net through a dense drawing without losing the bodies.

KiCad specifies a [10 mil body outline](https://klc.kicad.org/symbol/s3/s3.3/) (0.254 mm, or 0.72 pt). Its [terminal rules](https://klc.kicad.org/symbol/s4/s4.1/) use a 100 mil grid. Use **one step, g, equal to 2.5 mm** here, close to KiCad’s 2.54 mm and exact on the existing four-division grid. Take each fixed pin to the first grid point outside its terminal. Omit the lead when the terminal already lands on the grid. The user can extend leads without stretching bodies. Changing the snap grid should never change the printed symbol.

Keep a single **10 pt LaTeX** size for signs, meter letters, pin names, references and values. KiCad uses a [common field size](https://klc.kicad.org/symbol/s3/s3.2/) of 50 mil. Adopt its consistency while retaining the editor’s paper typography. A font’s point size and the visible height of a capital are different measurements. Increase the body if a glyph needs room. Leave at least 0.25g between visible ink and a nearby outline.

## Family review

Dimensions are in g. Width × height describes the body, excluding leads, unless a row says otherwise. Use a consistent terminal location across variants. Preserve the current transparent interiors, filled arrowheads and paper-colored open contacts.

| Family | Geometry | Design details |
| --- | --- | --- |
| Resistor, inductor and impedance | 2 × 1 for resistor and impedance, 2 × 0.5 for inductor, on a typical 4g span | Four open arches rise from the wire axis to the height of the resistor peaks. |
| Capacitor | 1.6 high plates, 0.4 gap | Keep variable arrows at 0.4 pt with tips outside the body. |
| Silicon, Zener and Schottky diodes | 1.2 high triangle base and cathode | Equalize the base and bar. Allow 0.2 extra at the ends for bends and hooks. |
| NPN, PNP, NMOS and PMOS | 2 × 4 terminal envelope, 2 high base or 2.1 high channel | Align base and gate pins across families. Use a 0.3 gate gap and the same filled emitter or source arrow. Keep a clear gap between the head and the next bend. |
| Op amp and analog buffer | 5 × 4.4 op amp, 5 × 4 buffer, 2 input pitch on the op amp | Keep the two signs on the input axes. Power pins are optional and start off. The extra height clears the 10 pt signs. |
| Voltage, current and sinusoidal sources, ammeter and voltmeter | 3 diameter | This size already accommodates 10 pt marks. Center the sine and meter letters optically. Keep the signs upright and the current shaft thin. |
| Controlled voltage and current sources | 3.5 tip to tip on both axes | Slightly enlarge the diamond relative to a circle because it encloses less area. Keep the same marks and centers. |
| Battery | **2 long plates, 0.8 short plates**, 0.45 spacing throughout | Emphasize polarity by length. Give all plates the body stroke. |
| Signal and earth grounds | **1 wide** for both, down from 2. Earth bars of **1, 0.5 and 0.1** at 0.25 intervals | Give the triangle a 0.5 depth. Keep a 0.5 stem. Use the thin stroke for the bottom earth mark so it remains a line. |
| VCC/VDD and horizontal supply | 1 wide, 0.5 stem | Match the grounds and keep the upward supply easy to distinguish from the open ground triangle. |
| SPST and SPDT | 2 between contacts, 2 between throws | Use a heavy blade, thin leads and 0.35 diameter contacts. Flip SPDT vertically to change throws. SPST retains its State control. |
| Open terminal, wire crossing and current arrow | 0.35 terminal diameter, 2 × 2 crossing span, 0.9 × 0.6 arrow | Keep the bridge and terminal rim at wire weight. Keep filled direction marks distinct from connection dots. |
| Sum and multiply junctions | 2 diameter | Keep the four axes and corner signs. Use the original toolbar artwork and wire-weight circle. |
| AND, OR, XOR and their inverted forms | 3.5 × 3 for two inputs, 0.4 inversion bubble | End each lead on the nearest outward grid point, allowing for curves and bubbles. Grow height with input count and cap width at 5. Keep the bubble outline and Schmitt mark thin. |
| Digital buffer and NOT | 3 × 2.5 triangle envelope | Share the output terminal. Shorten the inverted triangle by the bubble diameter. The buffer has optional power pins. |
| SR, JK and D flip-flops and latches | 7 × 6 with 2 pin pitch | Size to the widest PRE, RST and complemented Q combination. Keep the same box with optional pins hidden. Use a thin clock wedge. |
| Antenna, sending and receiving | 2 × 1.5 antenna | Keep the feed fixed. Use 0.4 pt wave arcs with at least 0.35 separation. |
| Transmission line and stub | 1 diameter, minimum 2 barrel length | The stub has a single feed pin. The two-ended line stretches only in the middle. Use the thin stroke for the inner end arc. |

The archived KiCad [power library](https://github.com/KiCad/kicad-symbols/blob/master/power.lib#L922-L934) gives Earth a 100/50/10 mil taper and [GND](https://github.com/KiCad/kicad-symbols/blob/master/power.lib#L972-L981) a 100 mil width. Its [battery](https://github.com/KiCad/kicad-symbols/blob/master/Device.lib#L130-L151) distinguishes cell pairs and varies plate thickness. The 40% short-plate ratio is specific to this drawing style to make polarity more obvious.

The transistor trial uses compact, unenclosed symbols. The gate and channel are separated, with the MOS arrow on the source branch as in [Razavi’s MOS notes, page 2](https://www.seas.ucla.edu/brweb/teaching/215A_F2014/MOSPhysics.pdf#page=2). The BJT branches and emitter arrows are drawn to the same terminal envelope. The dimensions here are specific to eng-draw.

## Drawing compatibility and print review

Newly placed amplifiers, multi-input gates, SPDT, stubs and transistor groups store `symbolVersion: 3`. Other redesigned parts keep version 2. The connected dot and sum and multiply tools retain their original toolbar geometry. Unversioned parts keep the original definitions and pin positions. Transistor groups store their individual wires. The jump-over crossing already spans 2 × 2 and keeps its existing definition.

With the editor running on port 8080, run `TEST_URL=http://127.0.0.1:8080/ node scripts/browser-test.cjs --design` to check old and new symbols together, reload an editable drawing and generate the review files in `.cache/design-review/`.

Open `Drawing.svg` in the editor to inspect the examples. Print `symbol-weights.pdf` on A4 at 100% to compare 0.4, 0.6 and 0.72 pt bodies with constant 0.4 pt wires. The third panel uses the editor default. Check that the diode hooks, MOSFET gap and inversion bubbles remain open.
