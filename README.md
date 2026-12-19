# eng-draw

eng-draw is a drawing tool for block diagrams and circuits. It is based on
[CircuiTikZ Designer](https://github.com/Circuit2TikZ/CircuiTikZ-Designer).
License: GNU General Public License v3 (`LICENSE`).

## Run

```sh
cd eng-draw
./eng-draw
```

Open http://127.0.0.1:8080/

Requires Python 3 and Node.js 20 or later with npm on PATH.

The first run installs packages with `npm ci`. Later runs build the site into `dist/` and serve it.
After a source change, stop the server and run `./eng-draw` again.

| Command                  | What it does                                |
| ------------------------ | ------------------------------------------- |
| `./eng-draw`             | Build, then serve on http://127.0.0.1:8080/ |
| `./eng-draw --port 9000` | The same on another port                    |
| `./eng-draw build`       | Build into `dist/`                          |
| `./eng-draw test`        | Run the tests in `test/`                    |

## Publish on GitHub Pages

The repository’s Pages source is the root of `main`. Prepare that root for publishing with:

```sh
npm run pages
```

This builds the app, copies the production files to the repository root, and keeps the root free of stale hashed assets. Commit and push the generated files on `main`; GitHub Pages will publish the app at <https://sar-mango.github.io/eng-draw/> and render [the illustrated manual](docs/manual.md) at `/docs/manual.html`.

The local app and GitHub Pages use the bundled Satoshi interface font. [Fontshare identifies Satoshi](https://www.fontshare.com/fonts/satoshi) as covered by the [ITF Free Font License](https://www.fontshare.com/licenses/sil-ofl), which permits self-hosting on your own websites and applications. Satoshi is used for the interface only; drawing text uses the separately licensed fonts listed in `src/fonts/`. The Pages build copies the font license notices into `licenses/`.

## Drawing

The editor always uses light mode. Drawing files can be shared as ordinary editable SVG files.
Text defaults to the bundled LaTeX Computer Modern font. The Font property also offers Times,
Helvetica, and Courier equivalents (TeX Gyre). Every font supports 4–72 pt sizing in 0.5 pt steps,
alignment, wrapping, and export as vector paths. Font choice and size are saved with the drawing.
Older SVG drawings saved in dark mode are normalized for the light canvas when loaded.
MathJax and the drawing fonts are bundled locally. Google Material Symbols still needs an internet connection.

- The top bar contains the transistor component menu, wire, arrow, line, curve, rectangle, text box, ellipse, connected terminal, and junction tools.
- The curve dropdown beside Line starts in **Arc** mode. Drag between two endpoints or click each end. Press Esc to finish placing arcs, then drag the middle handle to bend the arc in either direction.
- Choose **Freehand** to trace a curve. The stroke follows your pointer and the endpoints snap to the grid when you release. Select either kind of curve to reshape it or enable **Start** and **End** arrowheads.
- NPN, PNP, NMOS and PMOS use editable wire groups with 0.8 pt bars and 0.4 pt leads. Ungroup them to edit individual wires. Grounds and supplies use native SVG nodes with grid-aligned anchors.
- The transistor menu keeps four transistors, resistor, capacitor and inductor, and the standard voltage/current, controlled, sinusoidal voltage and battery sources. Variable is a property on those passives. One diode icon selects silicon, Zener or Schottky. SPST has a State property. Flip SPDT vertically to change throws. European, mechanical, block diagram, tube, Basic and miscellaneous choices and duplicates of the top toolbar tools are excluded; older drawings can still load them. RF keeps antenna, impedance, transmission line, and stub.
- The menu sections are Passive, Active, Sources, wiring, and switches, Digital, then RF. Junction is a toolbar tool, not a menu icon. New rectangles and ellipses default to 0.4 pt strokes.
- Drawing uses a small blue dashed node ring that stays thin at any zoom. Moving a symbol highlights every terminal that is currently snapping to the grid, so junctions, transistors, amplifiers and SPDT show a mark on each lead.
- Resistors and inductors have short, dense bodies; diode triangles are near equilateral, and capacitors are proportioned to match. Default symbol strokes and leads are 0.4 pt, with sealed round joins.
- Grid cell fixed at 1 cm; subdivisions 4, 8, or 10.
- The canvas is white, with pure black default ink. Two-finger trackpad scrolling pans; pinch or Ctrl/⌘+scroll zooms. Double-click and drag empty canvas to pan, or use Shift+drag/right-drag. Browsers cannot reliably distinguish a physical trackpad click from a tap.
- Wires, lines, and arrows use stealth arrowheads. Double-click a segment for an 8 pt label, or an endpoint or bend handle for a 10 pt label set 2 pt from the point. The label follows the wire. Inline math such as `$V_{in}$` renders as you type. Vertical and slanted labels can be upright or in line with the segment.
- Save writes an `.svg` file. The picture is in the file, and the editable drawing is in its `<metadata>` element (`urn:eng-draw:drawing`). Load reads those files, and older `.json` component files.
- PNG export is 1200 dpi (Ctrl/⌘+Shift+P), transparent unless Background is checked. Export PNG, Export SVG, and Save dialogs can Copy the picture to the clipboard instead of writing a file.
- The property editor (sliders icon) lists properties of the drawing or of the selection and can change one value across the components that have it.

## Checks

```sh
./eng-draw test
```

For headless Chromium checks, run `./eng-draw --port 8081` in one terminal, then
`npm run test:browser` in another. The harness reuses Playwright and Chromium installed by Codex;
it also accepts a local Playwright installation or `PLAYWRIGHT_MODULE` pointing to another installation.
Set `TEST_URL` to test another server address. Screenshots, downloaded drawings, and a replayable
Playwright trace are written to `.cache/browser-tests/`, including on failure.

Run `node scripts/browser-test.cjs --symbols` for a symbol comparison beside 0.4 pt reference wires,
including enlarged and standalone SVG previews. Artifacts are written to `.cache/symbol-review/after/`.
Run `node scripts/browser-test.cjs --picker` to inspect every actual picker preview for clipping and
source orientation, and verify rectangle/ellipse defaults and editable round trips. Artifacts go to `.cache/picker-review/`.

Bootstrap 5 still uses deprecated Sass APIs. The Sass configuration suppresses its dependency
deprecations and the required global `@import` warnings; other warnings and build errors remain visible.

## Keys

| Keys                   | Action                                                       |
| ---------------------- | ------------------------------------------------------------ |
| A (also Q)             | Open the component menu                                      |
| Shift+A                | Draw a straight arrow                                        |
| Ctrl/⌘+S               | Save as an `.svg` file                                       |
| Ctrl/⌘+O               | Load an `.svg` file this app saved, or an older `.json` file |
| Ctrl/⌘+Shift+E         | Export SVG code; Copy puts it on the clipboard               |
| Ctrl/⌘+Shift+P         | Export a PNG; Copy puts the image on the clipboard           |
| R                      | Rotate counterclockwise                                      |
| Shift+R                | Rotate clockwise                                             |
| Ctrl/⌘+Z               | Undo                                                         |
| Ctrl+Y, Ctrl/⌘+Shift+Z | Redo                                                         |
| Ctrl/⌘+V               | Paste; each click places another copy until Esc or a right-click |
| Esc                    | Cancel drawing or a paste not yet placed                     |
| Delete/Backspace       | Delete the selection                                         |

## Layout

| Path                       | Contents                                            |
| -------------------------- | --------------------------------------------------- |
| `eng-draw`                 | Build, run, and test                                |
| `src/pages/`               | HTML entry (`index.html`), canvas, web manifest     |
| `src/scripts/`             | TypeScript                                          |
| `src/styles/`              | Sass                                                |
| `src/data/symbols.svg`     | Symbol database                                     |
| `src/icons/`, `src/fonts/` | Icons and bundled drawing fonts with their licenses |
| `server/`                  | Static local server (`serve.py`)                    |
| `test/`                    | Tests                                               |
| `scripts/`                 | Parcel build and inline SVG transformer             |
| `dist/`                    | Build output (generated)                            |
| `node_modules/`            | Installed packages (generated)                      |

The drawing model and rendering are SVG first. Variable adjustment arrows are native SVG geometry
and remain directed from bottom left to top right regardless of lead direction. Picker previews show
short connection leads. Grounds/supplies are limited to tailless signal and earth grounds,
one upward arrow supply and one bar supply. The downward arrow is the same symbol flipped. Digital keeps IEEE AND, OR, NAND, NOR, XOR, XNOR, buffer and NOT,
plus one flip-flop and one latch whose Type is SR, JK or D. AND, OR, NAND, NOR, XOR and XNOR have an Inputs
control (2–8, default 2) with pins spaced two minor grid steps apart. Choose **Inversion bubble** in Digital and click a terminal to toggle its bubble. On empty canvas the same tool places a standalone bubble. Each of those symbols can show a Schmitt mark.
R rotates counterclockwise; Shift+R rotates clockwise. Complex grouped symbols prefer
exposed terminal points when snapping to the grid. Transistor, SPDT, buffer and op amp leads sit on
the default quarter-centimeter grid. Legacy symbol identifiers remain for saved-file
compatibility; future Markdown/LaTeX integration should embed SVG rather than require TikZ rendering.

Place passives, diodes, sources, batteries, meters, SPST switches and impedances with one click.
Fixed leads stop at the first point outside the body on the standard four-subdivision grid. Connect wires directly to the ends of resistors, inductors, potentiometer tracks and impedances, or to the input end of a stub. The menu icons show extra leads to mark the connections.
Passives and impedances start vertically. The potentiometer wiper points left. Press R to rotate before or after placement.
Sources start vertically with positive voltage at the top or current pointing up.
Older drawings retain their editable lead lengths. Transmission lines still use two endpoints.

In General settings, choose **Run annotation** to number parts by row or column. **Keep existing annotations**
fills gaps and **Reset existing annotations** renumbers the drawing. Custom labels such as RL stay
in place unless you select **Replace custom labels with numbers**. New parts wait for the next run.

Source bodies are compact with compensated
0.4 pt strokes. Property switches have white rows and distinct off/on/mixed states.

Sources, wiring, and switches includes only the voltmeter and ammeter from the former instrument library, only the
open-circle node and jump-over junction from wiring, and SPST and SPDT. Active includes only a
buffer and a standard op amp from amplifiers. Junction stays on the top toolbar: a 0.5 cm circle whose Type is Sum or
Multiplication (a Computer Modern plus or times); a Signs pad places plus or minus at each of the four corners. Meters match source sizing and keep A/V marks upright; junction terminals and the buffer
and op amp connection points sit on the default quarter-centimeter grid. RF is limited to antenna,
impedance, a stretchable transmission-line barrel the same diameter as the resistor body, and stub. Antenna is a triangle with
optional sending or receiving waves.
Ground/supply artwork is tailless; picker-only lead stubs show how to connect it. Grounds are ordered
signal, then earth. Supply bars span one default grid subdivision. Capacitor plates are closer and longer.
