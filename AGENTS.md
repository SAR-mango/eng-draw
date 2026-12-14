# Repository Guidelines

## Project Structure & Module Organization

`src/scripts/` contains the TypeScript editor: `controllers/` coordinates application behavior, `components/` implements drawing objects, `properties/` builds editable controls, and `utils/` holds shared helpers. `src/pages/` contains the HTML entry and SVG canvas; `src/styles/` contains Sass. Symbols live in `src/data/symbols.svg`; icons and licensed fonts live in `src/icons/` and `src/fonts/`.

`scripts/` provides Parcel build helpers, `server/serve.py` serves static output, and `test/` contains regression tests. Treat `dist/`, caches, and `node_modules/` as generated files. Read `project-plan.md` before expanding scope.

## Build, Test, and Development Commands

Requires Python 3 and Node.js 20+ with npm on PATH.

- `./eng-draw`: install missing dependencies, build, and serve at `http://127.0.0.1:8080/`.
- `./eng-draw --port 9000`: run on another port.
- `npm run build`: build production assets into `dist/`.
- `npm test`: compile and run the test suite.
- `npm run typecheck`: check TypeScript without emitting files.

Restart `./eng-draw` after source changes; it does not provide hot reload.

## Coding Style & Naming Conventions

Follow `.prettierrc`: tabs with four-column width, LF endings, no JavaScript semicolons, and a 120-column print width. Use `npx prettier --write <changed-files>` for targeted formatting. Use four spaces in Python. Match existing camelCase filenames and members, and PascalCase classes and types. Keep unrelated formatting unchanged.

## Testing Guidelines

Tests use Node’s built-in `node:test` and strict assertions. Name tests `test/<feature>.test.ts` or `.test.mjs`; register new test modules in `TS_TESTS` or `NODE_TESTS` in `eng-draw`. No numeric coverage threshold is configured. Add regression checks for behavior changes, especially editable SVG round trips, legacy loading, geometry, and font export. For UI changes, verify drawing, selection, save/load, and export in a browser.

## Commit & Pull Request Guidelines

Use short, imperative commit subjects, following the prepared history’s “Preserve…” and “Remove…” examples. Keep commits focused when separate changes can be staged without an interactive patch. PR descriptions should explain the problem, resulting behavior, validation, and remaining limitations; link related issues and include screenshots for visible changes.

After a finished milestone, commit the work and push it to the tracked remote without waiting for another request. Include the continuity update in that commit. Do not commit secrets, skip hooks, or force-push. Publishing the website remains a separate request.

## Agent Instructions & Product Constraints

Modify files or external state only when explicitly requested. Questions and reviews authorize inspection, not edits. Keep the editor light-only, use “drawing” in user-facing text, and preserve editable SVG compatibility. Retain bundled font licenses. Commit and push finished work; publishing the website requires a separate request.

## Progress and session continuity

- Read this file, including its current status and continuity log, at the start of work alongside any task-specific plans.
- Maintain progress directly in this `AGENTS.md` as the cross-session record for user-authorized modifying tasks. Updating it is part of completing those tasks; explanation-only questions and reviews do not authorize file changes.
- After meaningful milestones and before handing work back, record the date, task scope, completed changes, validation actually performed and its results, remaining work, blockers, and the next concrete step. Record partial work honestly when a task is interrupted.
- Keep status and dated log entries concise. Consolidate older entries when needed; preserve their full text in Git and point to the relevant revision. Link relevant files or commits when useful.
- Distinguish planned, implemented, tested, committed, and pushed work. Never claim checks passed when they were not run, and do not infer completion from a plan or Git history alone. Commit and push each finished milestone, including its continuity update. Do not force-push or commit secrets.
- Keep progress in this file; do not create a separate progress log. Preserve unrelated work and existing project plans. Do not store secrets, private task data, or fabricated historical progress in the log.

## Current status

The editor stays light-only and preserves editable SVG. The toolbar transistor opens Passive, Active, Sources/wiring/switches, Digital and RF. The picker icon matches the wire toolbar stroke. New components follow `symbol-proposal.md` with a fixed 2.5 mm step, 0.72 pt bodies, 0.4 pt wires and leads, and 10 pt LaTeX inside and outside symbols. MathJax 3.2.2 ships in the build. Interiors stay transparent. Open terminals and switch contacts cover wires with the paper color.

New American potentiometers use version 4 artwork based on KiCad R_Potentiometer_US, with the wiper lead extended to the second grid point. It faces left on vertical tracks and down on horizontal tracks. New stubs use version 4 with a short lead. Passive variable arrows, flip-flops, latches and compact pins use version 3 artwork. Flip-flops and latches are 7 × 9 and share a row in Digital. Latches retain their PRE/RST edge options. New BJTs use version 5 with a 2 × 4 pin layout and both elbows level with the ends of the shortened 0.8 pt base bar. MOSFETs use version 6 with a 3 × 4 layout, 0.8 pt bars and a current marker triangle touching the PMOS channel or NMOS source lead. Both use individual editable wires. Keep earlier symbol generations, scales and the original definitions in `src/data/symbols.svg` available for saved drawings.

The dropdown beside Line defaults to Arc. Drag or click two ends, then use the middle handle to change the bend. Freehand filters distance samples with a windowed sinc and snaps only the ends on release. Both support Start and End arrowheads. A head follows the stroke into the tip, and a short hook is straightened on the painted curve so the head sits square on the line. Editable SVG retains the spline type and adds curveMode. Missing modes use the original natural cubic interpolation.

Arrow checkboxes size to their labels. A selected color keeps a paper gap and a ring so it does not meet the next swatch. Property buttons, including component-type chips, center their labels. The header icons, including undo, redo, the property editor, import, save, image export, tabs, and help, are outlines at one stroke weight. Drawing-tool icons stay at the 1-unit stroke that matches a 0.4 pt wire. The toolbar transistor icon is unchanged. The interface font is Satoshi, licensed in `src/fonts/Satoshi-LICENSE.txt`. Drawing text stays Computer Modern.

Placing or pasting repeats until Esc or a right-click. M moves, C copies into paste mode and R rotates 90° counterclockwise. These act on a selection or the object under the pointer. Esc restores an unfinished move. X deletes the selection or the hovered object. Backspace requires a selection.

A new drawing and Reset view open at zoom 2.15, with the origin about two centimetres from the left and half a centimetre from the bottom. Saved drawings keep their own view. Auto junction dots defaults off. Enabling it scans existing branches in one undo step. The preference stays local to the browser. New wires, lines, arrows and path leads join at explicit branches. Unmarked crossings, transistor internals and placement previews stay out of junction creation. The editor removes generated dots when a branch goes away. Power pins on new op amps and buffers start off. Flip SPDT vertically to change throws. Hover a manually attached gate bubble for the red delete mark. Built-in bubbles remain part of the gate.

Double-click a wire, straight line or arrow segment to edit its label in place. Inline math accepts `$V_{in}$` or `\(V_{in}\)`. Enter commits, Shift+Enter adds a line and Esc cancels. A component double-click focuses its Label field in the right pane. Double-click a rectangle, ellipse or annotation to edit its text. Manual component labels are independent of eligibility for automatic numbering.

Circuit annotation numbers by row or column. Auto number on a component overrides the drawing setting. Keep or override individual switches, and preserve or reset custom labels and positions when numbering. Disabled labels keep their layout. Labels and values are owned by the part and snap at twice the grid density. Horizontal passives use the top and bottom of the body. Side columns face the part and a longer value grows away from the near edge. `src/scripts/utils/designators.ts` formats R/L/C/Z/V/I as quantities and Q/U/D/S/B as upright part references. Digital parts use U. Gate and amplifier references start centered above the body. Adding a value aligns the pair on the left. Flip-flops and latches keep their top-center reference. Antennas, transmission lines and stubs use A, TL and ST. Grounds and supplies have one label. Node dots, jump-over junctions and bubbles have no text controls. Meters and current arrows have two manual labels. Current arrow snaps at twice the grid density, defaults up or right, and R reverses it on a wire during placement.

## Remaining work and next step

Review the new symbols and annotations on paper. Use `node scripts/browser-test.cjs` against port 8081 and repeat with `--release`, `--paste`, `--spline`, `--branches`, `--labels`, `--editing`, `--gates`, `--picker`, `--symbols`, `--defaults`, `--panels` and `--design`. Older transistor groups without template identity lack automatic numbering. Property-pane and dialog icons still use Material Symbols, which needs network access. Website publication requires a separate request.

## Continuity log (append newest on top)

- 2026-12-13: Set the interface font to Satoshi and matched the remaining header icons to the same outline stroke. Save, image export, help, and the narrow-window menu use that stroke. Drawing-tool icons stay at the 1-unit wire stroke, and the transistor menu icon was left as it was. Typecheck passed. Chromium confirmed Satoshi on the body, title, buttons, and wordmark, and the transistor path was unchanged. Restarted port 8080. Next is print review. Publication remains separate.

- 2026-12-13: Tightened the property pane and redrew five toolbar icons. Arrow checks size to their labels, the selected color uses a paper gap and a ring, and component-type labels are centered. Undo, redo, the property editor, import, and tabs are matching outline icons. The toolbar transistor base pin is slightly longer. Curve arrowheads follow the stroke, and a short hook is straightened only on the painted curve. The interface font is still the system stack; DM Sans, Satoshi, and Cooper Hewitt were previewed and not installed. Typecheck, 168 unit tests, targeted Prettier, the spline and panel Chromium suites, and a Chromium check of the icons, arc heads, color gap, and type-chip centers passed. The editor is serving on port 8080. Next is the font choice, then print review. Publication remains separate.

- 2026-12-13: Added the Arc and Freehand dropdown, editable bends, windowed sinc smoothing, endpoint arrowheads and legacy spline loading. Matched the settings selectors, aligned property rows, shortened BJT bars by 7.5% and changed both MOS bars and arrows. Production build, typecheck, 167 unit tests, targeted Prettier, diff checks and 13 Chromium suites passed. The panel and drawing suites passed separately after concurrent local asset requests reset. Checked 320 px toolbar layout, arrow tip positions, smooth traces and editable SVG reload. Restarted port 8080. Next is print review. Publication remains separate.

- 2026-12-13: Added LaTeX to segment labels, replaced point placement with fitted freehand curves and compacted the right panels with shared controls and growing text fields. Matched NPN and PNP to the revised sketch with symmetric diagonals and aligned bends. Earlier drawings keep their geometry. Production build, typecheck, 163 unit tests, targeted Prettier, diff checks and all 13 Chromium suites passed, including the new panel and rotated BJT checks. Restarted port 8080. Next is print review. Website publication remains separate.

- 2026-12-13: Matched the revised SVG annotation defaults, including centered gate references and left-aligned pairs. Fixed stale field edits, group hover on whitespace and bubble placement on curved gates. Split label controls by symbol, added A/TL/ST numbering and a stub pin, organized flyouts, set wiper orientation and updated export help. Production build, typecheck, 159 tests, targeted Prettier, diff checks and all 12 Chromium suites passed. The new `--defaults` suite covers offsets, gate resizing, undo, reselecting fields, wiper direction and editable SVG reload. Restarted port 8080. Next is print review. Website publication remains separate.

- 2026-12-13: Matched the new potentiometer track and filled wiper to KiCad R_Potentiometer_US. Kept all three snap points and earlier artwork. Production build, typecheck, 157 tests, targeted Prettier, diff checks and Chromium picker, design, release and symbols suites passed, including mixed v2/v3/v4 reload, drag, undo and export. Next is visual review at normal zoom.

- 2026-12-12: Restored the curved annotation-order icons with larger arrowheads. Centered the full toolbar including the property editor. Paired Flip-flop and Latch in Digital, made new latches taller and flattened the potentiometer contact. The previous milestone was pushed as `9003212`. Production build, typecheck, 156 tests, targeted Prettier, diff checks and six Chromium suites (default, picker, gates, symbols, release and design) passed. Verified 17 header widths, 43 previews, all latch types with PRE/RST and mixed v2/v3 editable SVG reload. Restarted port 8080. Next is visual review on paper before publication.

- 2026-12-12: Polished the symbol library, numbering controls, field placement, selection tools and property editor. Added the potentiometer and editable cubic splines. Fixed partial-marquee paste and pan/zoom tracking, first-edit undo, point dragging, keyboard nudges, annotation styling and drawing name history, and failed-load recovery. Junction dots default off and can be applied to existing branches. Production build, typecheck, 155 tests, targeted Prettier, diff checks and all 11 Chromium suites passed, including 43 previews and 12 viewport widths. A separate reference check restored all 34 objects with saved field layouts. Started port 8080. Next is a paper check and user review before publication.

- 2026-12-12: Fixed annotation undo, paste targeting, and the property list, and matched the passive label spacing in the supplied drawing. Undo blurs an open field before it restores, so a value edit is its own step and a width change no longer slides the other field. The property editor lists Annotation and Value. Hover shortcuts use the topmost object under the pointer, and the pointer position is read when the key is pressed. Turning annotation off parks each label and turning it on puts it back. Diodes are D. New horizontal labels touch the body; vertical ones sit against it. Align and distribute share one compact icon row. The export Copy label is no longer clipped. A flat selection drag still draws a hairline. BJTs are a trial of straight CircuiTikZ diagonals on the same 2 by 4 terminals. Typecheck and 146 tests passed. Restarted port 8080.

- 2026-12-12: Moved the default origin six minor grid squares lower. The left inset stays two centimetres, and the bottom inset is now half a centimetre. Reset view uses the same framing. Saved drawings keep their view. Typecheck and 146 tests passed. A 1512×834 window showed zoom 2.15, eight squares to the left of the origin and two below it, and Reset view matched. Restarted port 8080.

- 2026-12-12: Made Align and Justify move annotation glyphs. Left, center, and right now share an edge or the midpoint, including from the selection align buttons. A vertical part still starts with the text against the body. The choice is saved in the drawing. Typecheck and 146 tests passed. Chromium set a label to the left and the right of its box, then aligned the label and a long value on one edge. Restarted port 8080.

- 2026-12-12: Gave each part's label and value one shared width, snapped so the center and both edges lie on the annotation grid. Single-line fields share a height the same way. Glyphs sit in the center of a horizontal box and against the body in a vertical column. Dragging one field still leaves the other where it is. Typecheck and 145 tests passed. Chromium checked a horizontal 10k pair and a vertical 123.4k pair: equal boxes, matching edges, ink centered or inset together, and a label drag that left the value put. Restarted port 8080.

- 2026-12-12: Stopped annotation from running on every undo step. Numbers update only when a whole part is added, removed, or moved, and existing label and value positions stay put. Undo and redo restore the saved spots. A value edit no longer moves the other part's text. Typecheck, 144 tests, and a Chromium undo check passed: changing 10k to 123.4k kept every center, undo restored the short value, and moving one resistor left the other labels fixed. Restarted port 8080.

- 2026-12-12: Refined automatic label and value placement. Horizontal parts keep the glyphs centered on the body, label above and value below. Vertical parts, including rotated op amps and transistors, stack the label above the value beside the body on one shared edge. Rotation and value edits place an automatic pair again; a dragged value stays put. Checked with resistors, capacitors, inductors, impedance, sources, batteries, op amps, and transistors in both orientations, including long values such as 123.4k and a rotate after annotation. Typecheck, Prettier, 144 tests, and the Chromium drawing suite passed. Restarted port 8080. Next step is user review of the annotation spacing.

- 2026-12-12: Set the opening view and Reset view to zoom 2.15 with the axes about two centimetres in from the lower left, matching a full-width 14" MacBook Pro window. Saved drawings keep their stored view. Typecheck, Prettier, and 140 tests passed. The Chromium drawing suite passed on the first framing; after rounding the constants, a 1512×834 window showed zoom 2.15, a two-centimetre margin, and the same result from Reset view. Restarted port 8080. Next step is user review of that opening grid.

- 2026-12-12: Added Auto junction dots in General settings, enabled by default and remembered in this browser. Explicit branches get dots and removing a branch clears redundant generated dots. Added hover X, half-grid up/right current arrows, optional amplifier and buffer power pins, closer labels and stable value editing. Restored original toolbar junctions and dot, fixed solid strokes, shortened pins, tried compact transistor symbols, evened battery spacing and enlarged supply and ground previews. Removed SPDT State, Placeholder and Hyphenation controls. Build, typecheck, Prettier, 138 tests and eight Chromium suites passed, including 42 picker previews, branch checks and editable SVG reload. Restarted port 8080. Next step is user review of the transistor trial and a paper check of the digital proof.

- 2026-12-12: Restored inline segment labels for wires, lines and arrows plus the Label, Color and Orientation controls. Routed symbol double-clicks to the current label field, including single labels for transistor assemblies. Restored manual labels for symbols outside automatic numbering. Build, typecheck, Prettier, 135 tests and Chromium drawing, labels, editing and gate checks passed, including separate wire legs, multiline text, Esc, undo, redo, shape focus, editable SVG reload and PNG export. Restarted port 8080. Next step is user review. Rectangle stroke rendering remains unchanged.

- 2026-12-12: Replaced hanging loops with four open arches on fixed and variable inductors. Removed the extra lead and snap point from the redesigned transmission-line stub. The regular line keeps both terminals. Build, typecheck, 135 tests and Chromium picker, symbol placement, editable SVG reload and export checks passed. Inspected both symbols in the exported drawing. Restarted the editor on port 8080. Next step is visual review. The separate rectangle stroke issue remains unchanged.

- 2026-12-12: Applied the KiCad-inspired library redesign for new components. Versioned pin geometry, kept older artwork, fixed transistor terminal snapping and preserved filled dots in exports. Sized op amps at 5 × 4.4 and sequential blocks at 7 × 6 for 10 pt text. Bundled MathJax after the CDN blocked startup. Build, typecheck, Prettier, 133 tests and all six Chromium suites passed, including 42 previews, mixed-version SVG reload and PNG export. Inspected the A4 weight comparison digitally. Restarted the background editor on port 8080. Next step is visual review on paper.

- 2026-12-12: Implemented hover M/C/R, move cancellation, component-owned text through clipboard, deletion and undo, persistent automatic numbering, finer text snapping and collision-aware defaults. Added the wire current arrow. Redrew the toolbar BJT and gates, removed voltmeter signs, spaced source signs, shortened MOSFET gates, tapered earth ground and made the jump-over crossing 2×2. Wrote the full library proposal in `symbol-proposal.md` without applying the sizing or stroke scheme. Production build, typecheck, 129 unit tests, git diff checks and Chromium drawing, editing, gates, symbols and 42 picker previews passed. Rebuilt and restarted the background editor on port 8080. Next step is visual review of the changes and proposal.

- 2026-12-12: Matched the component picker’s toolbar stroke to the wire icon while preserving the NPN preview and placed artwork. Chromium compared the rendered strokes at five viewport widths. The drawing suite, all 41 previews, production build, typecheck, Prettier, and 128 tests passed. Next is visual review.

- 2026-12-12: Matched menu component strokes to 0.4 pt wires and internal MathJax to 10 pt labels and values. Preserved body dimensions and minimum menu click areas. Updated the symbol test to place SPDT once and check each aligned terminal away from comparison wires. The previous build showed the same snap positions. Build, typecheck, 128 tests, Prettier, and Chromium drawing, 41 picker previews, gates, and symbol checks passed, including editable SVG reload and PNG export. Checked PRE and RST on SR, JK, and D latches. Next is visual review.

- 2026-12-09: Drew menu symbols at twice the authored size so 10 pt labels match the body. The toolbar dot, the open terminal, and the junction stay as they were, and a saved symbol with no scale stays at the original size. Lengthened the digital buffer to the NOT gate and tightened both selection boxes. Added PRE and RST options on every latch. Removed the downward supply from the sources menu. Drew the ammeter and voltmeter letters in LaTeX, with a minus on the left and a plus on the right of the voltmeter. Build, typecheck, and 127 tests passed. Chromium checked the buffer and NOT boxes, PRE and RST on SR, JK, and D, the meter letters, and 41 picker previews. Next: user visual review.

- 2026-12-08: Enlarged the connected dot and the unconnected ring by a third, including the toolbar dot and the menu ring. The open ring is filled with the paper color, so it covers a wire underneath. Switch contact dots stay at 0.03 cm. Build and 127 tests passed. Chromium measured the new radius, the toolbar icon, and a white gap in a wire under the open ring. Next: user visual review.

- 2026-12-08: Restored Left/Right and Lower/Upper arrowheads on wires, straight lines, and the arrow tool, including the property editor. NPN, PNP, NMOS, and PMOS keep the arrow that belongs to the symbol and do not list those checkboxes; the MOSFET arrowmos option stays off. Build, typecheck, and 127 tests passed. Chromium toggled a line arrowhead, opened Arrowheads in the property editor, and reloaded the checked end. NMOS, PMOS, and NPN panes did not offer it. Next: user visual review.

- 2026-12-08: The General settings control is labeled Circuit annotation. It stays hidden until the drawing has a resistor, capacitor, inductor, transistor, impedance, op amp, analog buffer, or source. Build, typecheck, and 127 tests passed. Chromium kept it hidden for an empty drawing and a line, then showed it after a resistor was placed. Next: user visual review.

- 2026-12-07: Paste repeats like placement. Each click drops another copy of the clipboard until Esc or a right-click, which drops the copy still following the pointer. Build, typecheck, and 127 tests passed. Chromium pasted a resistor twice, then stopped on Esc and on a right-click. Next: user visual review.

- 2026-12-07: Deleted the chassis ground symbol and its component entry. Older-file compatibility is not required. Build and 127 tests passed. Next: user visual review.

- 2026-12-07: Removed chassis ground from the symbol list. The definition remains so older drawings still open. Build and 127 tests passed. Chromium shows signal ground, earth ground, and the supplies, without chassis ground. Next: user visual review.

- 2026-12-07: The annotation None control is the leftmost choice and stays the default. Build passed. Chromium shows None, then the row icon, then the column icon, with None selected. Next: user visual review.

- 2026-12-07: Signal and earth grounds match the horizontal supply bar, one grid step. Earth ground is still three lines. After an object is placed, the same object stays ready to place again until Esc or a right-click. Build, typecheck, and 127 tests passed. Chromium placed two resistors from one tool session, then stopped on Esc and on a right-click. Next: user visual review.

- 2026-12-07: Unfilled symbol bodies highlight across their interior, not only on the stroke. A stretched transmission line’s click rectangle stayed the original size, so the hollow barrel outside that rectangle dropped the highlight. The symbol box now catches the pointer. Build, typecheck, and 127 tests passed. Chromium hover checks passed for a long transmission line, a resistor, an AND gate, and an op amp. Next: user visual review.

- 2026-12-07: Earth ground is three shortening lines again. The short bottom mark is gone. Signal ground is unchanged. Build, typecheck, and 127 tests passed. A Chromium placement shows the three lines. Next: user visual review.

- 2026-12-07: Widened signal and earth grounds by 33% from the resistor zigzag width. Earth ground's bottom mark is a short line. Chassis ground is unchanged. Build, typecheck, and 127 tests passed. A Chromium placement shows the wider triangle, three earth bars, and the short bottom line. Next: user visual review.

- 2026-12-07: Hovering an inversion bubble placed on a logic pin shows a red X, and clicking it removes that bubble. NAND, NOR, XNOR, and NOT bubbles are part of the symbol and do not show the mark. Build, typecheck, 126 tests, and the Chromium gate checks passed, including a hover and click on an AND input. Next: user visual review.

- 2026-12-07: Narrowed signal and earth grounds to the resistor zigzag width, 0.8 grid steps. Earth ground is three bars and a bottom dot. Next: user visual review.

- 2026-12-07: Shrunk the transmission-line and stub barrels so their diameter matches the resistor zigzag width, 0.8 grid steps. The picker name is Transmission Line. Next: user visual review.

- 2026-12-07: The annotation control that clears labels now says None. Next: user visual review.

- 2026-12-07: Moved Sources, wiring, and switches above Digital in the transistor menu. Order is Passive, Active, Sources, Digital, RF. Next: user visual review.

- 2026-12-07: Widened the diode triangle base to the cathode bar, so both span 0.4 grid units. Schottky hooks and Zener wings still meet that bar. Diode geometry test passed. Next: user visual review.

- 2026-12-07: Shrunk the silicon, Schottky, and Zener diodes so the cathode bar matches the resistor zigzag height, 0.4 grid units. The triangle stays equilateral and the pins stay on the base and the tip. Diode geometry test passed. A Chromium placement shows the diode body no taller than the resistor zigzag. Next: user visual review.

- 2026-12-07: Redrew the General settings annotation buttons as KiCad serpentine arrows. The left-to-right button points right, then down; the top-to-bottom button points down, then right. Gate bodies, inversion bubbles, and white knockout fills (open terminals and contact dots) are unfilled. Build, typecheck, and 125 tests passed. Chromium gate checks and 43 picker previews passed, and placed gates, the op amp, the diode, and the voltage source show the grid through the body. The general drawing suite still fails the op amp drag snap count (3, expected at least 4); the same count occurs on an unmodified build. Next: user visual review.

- 2026-12-06: Moved the op amp, analog buffer, and digital buffer triangle tips onto the next grid point, and moved the inverter tip out to the circle. The output leads added for that alignment are gone. The op amp supply pins follow the new slanted edges. Build, typecheck, 125 tests, and the 43 picker previews passed. Next: user visual review.

- 2026-12-06: Moved annotation into General settings, with row, column, and clear icons. It numbers only R, L, C, Q, Z, the op amp, the analog buffer, and V/I sources. Annotation rectangles were painting black because their fill was never applied; they are now unfilled, and the drawing-wide property list leaves them out. Analog op amp and buffer outputs extend one grid step past the tip. Digital buffer and NOT outputs reach the next grid point when the input is on the grid. The inversion bubble is last in Digital. Build, typecheck, 125 tests, the Chromium drawing suite, gate checks, and 43 picker previews passed. Next: user visual review.

- 2026-12-06: Removed the component math-label, voltage/current label, mirror, invert, scale, endpoint-marker, symbol-orientation, and wire-arrow property controls. Placeholder and Hyphenation are compact chips. Right-click cancels placement. Gate input pitch is one grid step when that stays on the grid, otherwise two. Buffer, op amp, NOT, flip-flop, and latch pins sit on the body. Inversion bubbles touch logic-gate bodies and are not offered on buffer, NOT, or sequential pins. Each component has movable Label and Value text boxes, with a dashed leader while they move; Annotate renumbers in row or column order, and values such as 10k format like siunitx. Variable arrows sit clear of the body. Q-bar artwork is a Computer Modern overline and was not redrawn. Build, typecheck, 125 tests, the Chromium drawing suite, gate and annotation checks, and 43 picker previews passed. Next: user visual review.

- 2026-12-06: Rebuilt AND/NAND with continuous arcs, set a uniform two-step pin pitch for 2–8 inputs, and added Digital inversion bubbles that attach to logic and sequential pins or stand alone. Set component math labels to 7 pt, added numbered reference labels for common path symbols, simplified endpoint and label options, and removed unused TikZ export builders. Build, typecheck, all 122 tests, Chromium drawing/export, 43 picker previews, and focused gate/bubble/label round trips passed, including placement on a rotated flip-flop. The local editor was rebuilt and restarted on port 8080. Older multi-input gates may require wire adjustments. Next: user visual review.

- 2026-12-06: Condensed repository instructions and historical entries to leave room under the project instruction limit. Preserved the full previous log in Git at `4a17e83` (`git show 4a17e83:AGENTS.md`). Validation: checked file sizes, historical retrieval, and `git diff --check`; `./eng-draw` built and served successfully. Application tests were not run for this documentation change. Remaining: gate and sequential-symbol visual review and offline assets. Next: commit and push this change.
- 2026-12-06: Matched the toolbar BJT to the NPN template, aligned multi-input gate pins to the default grid, curved and widened OR-family bodies, and corrected flip-flop clock and latch enable markings. Build, typecheck, 122 tests, 42 picker previews, Chromium drawing/save/load/export, and an eight-input OR placement passed. Existing saved gate geometry changes on reload; attached wires may need adjustment. Next: user visual review. Committed and pushed as `4a17e83`.
- 2026-12-03–06: Curated and rebuilt the symbol library, editor controls, snapping, exports, and browser regression harness. Detailed milestones, validation results, limitations, and earlier 2026-12-01–02 continuity-policy history remain in `git show 4a17e83:AGENTS.md`.
