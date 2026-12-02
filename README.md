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

The first run installs packages with `npm ci`. Later runs build the site into `dist/` and serve it.
Sharelinks copied on this machine are saved in `~/.local/share/eng-draw/shares`.
After a source change, stop the server and run `./eng-draw` again.

| Command | What it does |
|---|---|
| `./eng-draw` | Build, then serve on http://127.0.0.1:8080/ |
| `./eng-draw --port 9000` | The same on another port |
| `./eng-draw build` | Build into `dist/` |
| `./eng-draw test` | Run the tests in `test/` |

## Drawing

- Drawing tools in the top bar: line, wire, rectangle, text box, arrow, ellipse, and connected terminal. Component drawer on the left.
- Grid cell fixed at 1 cm; subdivisions 4, 8, or 10.
- Wires, lines, and arrows use stealth arrowheads. Labels sit on segments (double-click a segment). Vertical and slanted labels can be upright or in line with the segment.
- Save writes an `.svg` file. The picture is in the file, and the editable drawing is in its `<metadata>` element (`urn:eng-draw:drawing`). Load reads those files, and older `.json` component files.
- PNG export is 1200 dpi (Ctrl/⌘+Shift+P), transparent unless Background is checked.
- The property editor (sliders icon) lists properties of the drawing or of the selection and can change one value across the components that have it.

## Sharelinks

Copy sharelink saves the drawing in a local folder and copies a link such as `http://127.0.0.1:8080/?share=AbCdEfGhIjKlMnOp`.
Opening the link shows that drawing in a tab of its own.

Optional Postgres storage uses `PG_HOST`, `PG_PORT`, `PG_DATABASE`, `PG_USER`, `PG_PASSWORD`, and optional `PG_SSLMODE`.
Without those settings, `./eng-draw` uses the local folder.

A reverse proxy may pass the signed-in name in `X-Auth-Request-User` and the email in `X-Auth-Request-Email`.
My sharelinks is shown for that person. `SHARE_ADMINS` is a comma-separated list of names that can open All sharelinks. Nobody is an admin when it is unset.

## Checks

```sh
./eng-draw test
```

The server tests also use Postgres when `SHARE_TEST_PG_HOST`, `SHARE_TEST_PG_PORT`, `SHARE_TEST_PG_USER`, `SHARE_TEST_PG_PASSWORD`, and `SHARE_TEST_PG_DATABASE` name a test database. That check needs `pg8000` (`python -m pip install -r server/requirements.txt`).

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
| `src/pages/` | HTML entries (`index.html`, `sharelinks.html`), canvas, web manifest |
| `src/scripts/` | TypeScript |
| `src/styles/` | Sass |
| `src/data/symbols.svg` | Symbol database |
| `src/icons/`, `src/fonts/` | Icons and the D-DIN font |
| `server/` | `serve.py`, `share_store.py`, `requirements.txt` |
| `test/` | Tests |
| `scripts/inlineSVG.mjs` | Parcel transformer for inlined SVG addresses |
| `dist/` | Build output (generated) |
| `node_modules/` | Installed packages (generated) |
