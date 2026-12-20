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

New passives, diodes, sources, batteries, meters, SPST switches and impedances place in one click. Fixed leads stop at the first four-subdivision grid point outside the body. Resistors, inductors, potentiometer tracks, impedance and stub connect directly at the body. Menu icons show leads. Passives and impedances start vertically. Keyboard rotation and flipping refresh snap indicators immediately. SVG records use fixedPins on these parts. Older parts retain adjustable endpoints and transmission lines still span two clicks. Connected pin lengths no longer shift any symbol or annotation.

`npm run pages` builds the app into the repository root for the configured `main`-branch Pages source. Fontshare identifies Satoshi as covered by the ITF Free Font License, which permits self-hosting on your own websites and applications. The app uses Satoshi for its interface, and drawing text uses the separately licensed fonts in `src/fonts/`. The Pages build copies the font license notices into `licenses/`.

The editor stays light-only and preserves editable SVG. The toolbar transistor opens Passive, Active, Sources/wiring/switches, Digital and RF. The picker icon matches the wire toolbar stroke. New components follow `symbol-proposal.md` with a fixed 2.5 mm step, 0.72 pt bodies, 0.4 pt wires and leads, and 10 pt LaTeX inside and outside symbols. MathJax 3.2.2 ships in the build. Interiors stay transparent. Open terminals and switch contacts cover wires with the paper color.

New American potentiometers use version 5 artwork based on KiCad R_Potentiometer_US, with the wiper at the first grid point. The wiper starts on the left and rotates with the track. New stubs use version 5 with the barrel starting at the snap point. New variable inductors use version 4 with a steeper arrow along the coil. Variable resistors and capacitors, flip-flops, latches and compact pins use version 3 artwork. Flip-flops and latches are 7 × 9 and share a row in Digital. Latches retain their PRE/RST edge options. New BJTs use version 5 with a 2 × 4 pin layout and both elbows level with the ends of the shortened 0.8 pt base bar. MOSFETs use version 7 with a 2 × 2 layout. Snap at the gate midpoint and the two branch ends. The menu shows extra leads. Version 6 keeps its 3 × 4 layout. Both use individual editable wires. Keep earlier symbol generations, scales and the original definitions in `src/data/symbols.svg` available for saved drawings.

The dropdown beside Line defaults to Arc. Drag or click two ends, then use the middle handle to change the bend. Freehand filters distance samples with a windowed sinc and snaps only the ends on release. Both support Start and End arrowheads. A short cubic joins the painted stroke to the arrow notch along the head axis. The tip stays on the editable endpoint. Editable SVG retains the spline type and adds curveMode. Missing modes use the original natural cubic interpolation.

Arrow checkboxes share a line with their heading. Circular color swatches have a gap and selection ring. Type filters center the name and count together. Header actions use 1.2-unit outlines. Drawing tools keep 1-unit strokes and the component menu transistor has a slightly longer base pin. Property controls use local SVG icons. The interface uses Satoshi, licensed in `src/fonts/Satoshi-LICENSE.txt`. Drawing text defaults to Computer Modern.

Placing or pasting repeats until Esc or a right-click. M moves, C copies into paste mode and R rotates 90° counterclockwise. These act on a selection or the object under the pointer. Esc restores an unfinished move. X deletes the selection or the hovered object. Backspace requires a selection.

A new drawing and Reset view use 80 CSS pixels per centimetre (zoom about 2.117), with the origin two centimetres from the left and half a centimetre from the bottom. The canvas aligns the origin and minor grid step to whole pixels without rounding drawing geometry. Tabs keep their own drawing and view across reloads. Tab management uses Web Locks to check open pages and a broadcast fallback for older clients. Auto junction dots starts off on each page load. Enabling it scans existing branches in one undo step. Turning it off offers Keep dots or Erase all when dots exist. Esc keeps them. Erase all includes manual and grouped junction dots and is undoable in one step. New wires, lines, arrows and path leads join at explicit branches. Unmarked crossings, transistor internals and placement previews stay out of junction creation. The editor removes generated dots when a branch goes away. Power pins on new op amps and buffers start off. Flip SPDT vertically to change throws. Hover a manually attached gate bubble for the red delete mark. Built-in bubbles remain part of the gate.

Double-click a wire, straight line or arrow segment for an 8 pt label. Double-click an endpoint or bend handle for an upright 10 pt label with 2 pt clearance. A dot over a wire point forwards the double-click to that wire. Editable SVG stores point labels in `nodeLabels`. Live inline math accepts `$V_{in}$` or `\(V_{in}\)`. Enter commits, Shift+Enter adds a line and Esc cancels. A component double-click focuses its Label field in the right pane. Double-click a rectangle, ellipse or annotation to edit its text. Manual component labels are independent of eligibility for automatic numbering.

Circuit annotation numbers by row or column. Keep existing annotations fills gaps. Reset existing annotations renumbers in reading order. Only matching prefixes and numeric suffixes count as references. Clear annotations removes numbers and optionally custom labels on numberable parts. Only Run annotation assigns numbers. New parts and pasted duplicates wait for the next run. Saves write continuousAnnotation as false for older editors. Undo records annotation runs, field edits and moves separately. Labels and values are owned by the part and snap at twice the grid density. Horizontal passives use the top and bottom of the body. Side columns face the part and a longer value grows away from the near edge. `src/scripts/utils/designators.ts` formats R/L/C/Z/V/I as quantities and Q/U/D/S/B as upright part references. Digital parts use U. Gate and amplifier references start centered above the body. Adding a value aligns the pair on the left. Flip-flops and latches keep their top-center reference. Antennas, transmission lines and stubs use A, TL and ST. Grounds and supplies have one label. Node dots, jump-over junctions and bubbles have no text controls. Meters and current arrows have two manual labels. Current arrow snaps at twice the grid density, defaults up or right, and R reverses it on a wire during placement.

## Remaining work and next step

The Pages build includes the inductor arrow, property undo fix, manual annotation, Clear annotations, junction dot prompt and shorter pins. Next, review the new symbols and annotations on paper. Use `node scripts/browser-test.cjs` against port 8081 and repeat with `--pins`, `--release`, `--paste`, `--spline`, `--branches`, `--labels`, `--editing`, `--gates`, `--picker`, `--symbols`, `--defaults`, `--panels`, `--design`, `--tabs` and `--strokes`. Older transistor groups without template identity lack automatic numbering. Some dialog icons still use Material Symbols, which needs network access.

## Continuity log (append newest on top)

- 2026-12-19: Cleared the local project cache, including Parcel caches and generated browser test artifacts. No application files changed. Next, rebuild or rerun browser tests when needed.

- 2026-12-19: Removed the About card, links, styles, behavior and dedicated test. Kept the title and logo outside the tab order. Pages build, typecheck, 173 tests and Chromium header, drawing, selection and SVG reload checks passed. Next, confirm the published files and test hover and tap on Pages.

- 2026-12-19: Verified f0a1e37 live files and all three mouse destinations. A delayed touch check exposed dismissal on finger lift. Ignored touch pointerleave and added a one-second wait before tapping the link. Pages build, typecheck, 173 tests and local Chromium --about passed. Next, verify delayed taps on Pages.

- 2026-12-19: Kept the About card open across the gap below the title and added touch access. Built Pages, passed typecheck, 173 tests and Chromium mouse, keyboard and touch link checks. Next, verify the published About links.

- 2026-12-19: Corrected the article before “.svg” in Help and the tracked Pages HTML. Next, push the change.

- 2026-12-19: Removed the illustrated manual, its two images and links from README and Help, including the tracked Pages HTML. Typecheck and diff checks passed, and no active manual links remain. Next, confirm Pages has removed the manual after pushing.

- 2026-12-19: Reproduced two extra leads and a four-step span on newly placed R, L and potentiometers on Pages. The source push 7b67834 still served pages.238174c1.js. Rebuilt with npm run pages and confirmed the root pages.a2b05816.js matches the previously tested dist bundle. On deployment, compare the live script to the fresh dist build and measure new placements. A successful Pages run alone can still publish older assets.

- 2026-12-19: Removed outer leads on new resistors, inductors and potentiometer tracks. Kept wipers, menu leads and saved wire endpoints through Variable changes. Build, typecheck, 173 tests and Chromium symbols, defaults, pins and design passed, including SVG reload and PNG export. Prior MOSFET release 69b8c59 deployed and passed live panels. New body connections await a publication request.

- 2026-12-19: Removed the outer NMOS and PMOS leads on placement, retaining picker leads and older wire groups. Added three explicit version 7 snap points and updated the manual and checks. Corrected the panel test for current annotation buttons. Typecheck, 173 tests, 57-file Pages build and Chromium panels, editing, design, symbols and picker passed, including arrow alignment, rotation, SVG reload and PNG export. Inspected the grid screenshot. Menu release 77af4ec deployed and live assets matched. Next, verify compact MOSFETs on Pages.

- 2026-12-19: Restored menu leads on impedance and stub, extended the potentiometer wiper and matched capacitor icon height to R and L. Placed geometry stays compact. Pages build, typecheck and Chromium picker passed for all 43 icons. R/L/C measured within 0.011 CSS px. Previous release aeaa1f1 deployed and passed live symbol checks. Next, confirm the menu update on Pages.

- 2026-12-19: Shortened SPST, capacitor, diode and potentiometer wiper leads. New vertical impedances and stubs connect directly at the body. Preserved older artwork and endpoints. Updated picker, manual and regression checks. Typecheck, 173 tests, 57-file Pages build and Chromium default, pins, symbols, picker, branches, defaults and design passed, including mixed versions, editable SVG and PNG. Next, verify the release on Pages.

- 2026-12-19: Set new impedance previews and placements to vertical and updated README and manual. Inspected the initial axis selection. No tests run. Publication is separate. Prior release c04404a deployed successfully in run 50553281462 and live JS and CSS matched local files. Next is print review.

- 2026-12-19: Disabled Parcel cache reuse because the launcher clears dist before building. After the missing index.html failure, npm run pages emitted 18 bundles and prepared 57 files with the existing cache present. Next, push the release and confirm the live script.

- 2026-12-19: Compacted the continuity log after the loaded instructions cut off mid-entry. Verified the guidance, current status and recent entries against bd717bb and checked the file size. Documentation only. Pin changes were pushed as bd717bb. Next is print review.

- 2026-12-19: Shortened new pins for five sources, battery, voltmeter and ammeter. Updated manual, README and browser lead checks. Fresh build, typecheck, 173 tests, diff check and Chromium pins and symbols passed, including grid endpoints, previous drawing connections, SVG reload and PNG export. Clear annotations was pushed as 461a594. Next is print review. Publication remains separate.

- 2026-12-19: Replaced Hide numbers with Clear annotations. Separate checkboxes clear numbered references and custom labels while preserving values and label positions. Updated Help and manual. Fresh Parcel build, typecheck, 173 tests and Chromium default, release and paste passed, including both categories, undo, SVG reload and PNG export. Next is print review. Publication remains separate.

- 2026-12-18: Auto junction dots now starts off even with a saved on preference. Added Keep dots and Erase all when disabling, including grouped and manual dots, with one-step undo and redo. Updated Help and manual. Build, typecheck, 173 tests, targeted formatting and Chromium default and branches passed, including reload, no-dot bypass, Esc, group preservation, editable SVG and PNG export. Prior manual annotation work was pushed as 7ccaab4. Next is print review. Publication remains separate.

- 2026-12-18: Made annotation manual only. Removed continuous and per-part switches. Run annotation keeps or resets numeric references by row or column. A separate unchecked option includes custom labels. Preserved values, layout and nonnumeric labels on hide, paste and history restore. Updated Help, README and manual. Build, typecheck, 173 tests, formatting, diff checks and Chromium default, pins, release, editing, defaults and paste passed, including four inductor orientations, older settings, custom source edits, cancellation, undo/redo, editable SVG and PNG. Pushed e069d53 and 7543d22 to main. Next is print review. Publication remains separate.

- 2026-12-18: Reproduced a voltage source drag swallowing the custom label edit. Toolbar Undo lost the label and keyboard Undo edited the still-focused field. Commit the property field on canvas pointer down before the SVG drag starts. Production build, typecheck, formatting, diff checks and Chromium editing passed, including keyboard and toolbar undo and redo. The preceding arrow change is committed as e069d53. Next, simplify circuit annotation and verify its history.

- 2026-12-18: Reproduced variable inductor arrows crossing labels and values. Centered the new arrow on the arches and adjusted automatic text placement on toggling or mirroring. Earlier drawings retain their artwork. After clearing stale Parcel cache, the build, typecheck, 172 tests, formatting, diff checks and Chromium default and defaults suites passed, including four orientations before and after editable SVG reload and PNG export. Publication remains separate. Next, verify the custom source label undo fix.

- 2026-12-16: Extended fixed pins to the standard grid with at least 2.5 mm of visible lead. Preserved older wired endpoints. All four Passive previews and placements start vertically, with the potentiometer wiper on the left. Reproduced stale snap markers on rotation, refreshed them on keyboard transforms and deferred preview selection measurements. Updated Help, manual and circuit screenshot. Typecheck, 171 tests, targeted formatting and the 57-file Pages build passed. Chromium passed the default suite plus pins, symbols, defaults, picker, release, branches, paste and editing, including all 15 fixed-pin parts, stationary-pointer rotation and a previous-release capacitor connection. Committed and pushed as e490ef3. Pages run 49903179422 succeeded. The live pins suite passed and the deployed script and manual image matched the local files. Removed generated caches, dependencies and local build output. Next is print review.

- 2026-12-06 through 2026-12-16: Earlier work covered symbol versions, editable SVG, labels, annotation, drawing tools, tabs, the manual and Pages. Read the full log and validation history with `git show bd717bb:AGENTS.md`. Earlier archives are in `a2b66ef:AGENTS.md` and `4a17e83:AGENTS.md`.
