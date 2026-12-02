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

| Command | What it does |
|---|---|
| `./eng-draw` | Build, then serve on http://127.0.0.1:8080/ |
| `./eng-draw --port 9000` | The same on another port |
| `./eng-draw build` | Build into `dist/` |
| `./eng-draw test` | Run the tests in `test/` |

## Drawing

The editor always uses light mode. Drawing files can be shared as ordinary editable SVG files.
Text defaults to the bundled LaTeX Computer Modern font. The Font property also offers Times,
Helvetica, and Courier equivalents (TeX Gyre). Every font supports 4–72 pt sizing in 0.5 pt steps,
alignment, wrapping, and export as vector paths. Font choice and size are saved with the drawing.
Older SVG drawings saved in dark mode are normalized for the light canvas when loaded.
Math rendering (MathJax) and toolbar icons (Google Material Symbols) currently need an internet connection;
the drawing fonts are bundled locally.

- Drawing tools in the top bar: line, wire, rectangle, text box, arrow, ellipse, and connected terminal. Component drawer on the left.
- Grid cell fixed at 1 cm; subdivisions 4, 8, or 10.
- Wires, lines, and arrows use stealth arrowheads. Labels sit on segments (double-click a segment). Vertical and slanted labels can be upright or in line with the segment.
- Save writes an `.svg` file. The picture is in the file, and the editable drawing is in its `<metadata>` element (`urn:eng-draw:drawing`). Load reads those files, and older `.json` component files.
- PNG export is 1200 dpi (Ctrl/⌘+Shift+P), transparent unless Background is checked.
- The property editor (sliders icon) lists properties of the drawing or of the selection and can change one value across the components that have it.

## Checks

```sh
./eng-draw test
```


## Keys

| Keys | Action |
|------|--------|
| Ctrl/⌘+S | Save as an `.svg` file |
| Ctrl/⌘+O | Load an `.svg` file this app saved, or an older `.json` file |
| Ctrl/⌘+Shift+E | Export SVG code |
| Ctrl/⌘+Shift+P | Export a PNG |
| Ctrl/⌘+Z, Ctrl/⌘+Y | Undo, redo |
| Ctrl/⌘+V | Paste; click to place it, or press Esc to cancel it |
| Esc | Cancel drawing or a paste not yet placed |
| Delete/Backspace | Delete the selection |

## Layout

| Path | Contents |
|------|----------|
| `eng-draw` | Build, run, and test |
| `src/pages/` | HTML entry (`index.html`), canvas, web manifest |
| `src/scripts/` | TypeScript |
| `src/styles/` | Sass |
| `src/data/symbols.svg` | Symbol database |
| `src/icons/`, `src/fonts/` | Icons and bundled drawing fonts with their licenses |
| `server/` | Static local server (`serve.py`) |
| `test/` | Tests |
| `scripts/` | Parcel build and inline SVG transformer |
| `dist/` | Build output (generated) |
| `node_modules/` | Installed packages (generated) |
