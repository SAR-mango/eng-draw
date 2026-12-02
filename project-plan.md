# eng-draw and MarkEdit project plan

This is a coherent project. I’d organize it around **two applications and one document-building tool**, with ordinary files connecting them. That lets you improve each piece independently and keep MarkEdit close to upstream.

I would also change the order slightly: **prove Markdown → your template → vector PDF before investing heavily in desktop integration.** That is the most consequential part of the workflow.

A few findings from inspecting your files:

- `../eng-draw` already saves **SVGs containing editable drawing metadata**. That is an excellent foundation.
- It currently has **no Git repository**, so preserving its present state should be the first implementation step.
- Its sharelinks use a Python server; your website is a static Jekyll site in `../sar-mango.github.io`.
- Your existing `../latex-templates` repository already contains useful starting points, especially the homework template.

**1. Make eng-draw the canonical drawing project**

Use eng-draw’s current behavior as the baseline. Import only the redesigned **NPN, PNP, NMOS, PMOS, signal-ground, and VCC symbols**, plus whatever minimal placement support those require.

I would port these deliberately rather than cherry-pick whole commits: this repository implements several redesigned symbols as groups of wires, and those commits also touch behavior you do not want to import.

For the first web release:

- Make drawing, saving, loading, and exporting work on static hosting.
- Make server sharing optional and hide unavailable sharing controls.
- Finish the cosmetic fixes you identify.
- Bundle required assets locally where practical, preparing for offline desktop use.
- Verify existing drawings still load and save correctly.

GitHub Pages serves static HTML, CSS, and JavaScript, so the Python sharing service cannot run there. File-based sharing is enough for the first release; a sharing backend can remain a separate optional feature. [GitHub Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)

Publish a versioned eng-draw build at `/eng-draw/` on your website. Keep application source in its own repository, with a repeatable build/deployment process supplying the website’s static assets.

**2. Decide what “native desktop” means**

This choice changes the project substantially.

MarkEdit uses Swift/AppKit around a **WKWebView-based editor**, with CodeMirror providing editing functionality. Its native feel does not require every editing operation to use native drawing APIs. [MarkEdit source](https://github.com/MarkEdit-app/MarkEdit/blob/main/MarkEditMac/Sources/Editor/Views/EditorWebView.swift), [MarkEdit architecture and customization](https://github.com/MarkEdit-app/MarkEdit)

My recommendation is the same general approach for eng-draw:

- Swift/AppKit application with native windows, menus, file dialogs, recent documents, and clipboard integration.
- Existing TypeScript/SVG canvas bundled inside WKWebView.
- Local files and bundled resources; no running Python server required.
- A small bridge between native document handling and the canvas.

That preserves one drawing implementation across web and desktop. Keep both versions in the **same eng-draw repository**.

If you mean a canvas implemented entirely with AppKit/Core Graphics, treat that as a later rewrite. It would require rebuilding selection, snapping, geometry, text layout, undo, and rendering. I would first establish the document format and reference behavior so the rewrite has a clear compatibility target.

**3. Build the publishing tool independently of MarkEdit**

I would initially implement this pipeline as a command-line tool:

```text
Markdown + math + editable SVG drawings
                    ↓
       Pandoc + template adapter
                    ↓
          LaTeX + vector figures
                    ↓
       latexmk using pdfLaTeX
                    ↓
                   PDF
```

For your LaTeX templates, I’m interpreting “pdftex” as **pdfLaTeX**, which uses the pdfTeX engine. Pandoc already supports Markdown-to-LaTeX conversion, custom templates, and filters; those are a better foundation than writing a converter ourselves. [Pandoc documentation](https://pandoc.org/MANUAL.html)

The framework should own:

- Template selection and document metadata.
- Markdown/math parsing conventions.
- Mapping document structures into your template’s commands.
- SVG-to-vector-PDF conversion.
- Compilation, dependency checks, and useful error reporting.
- Exporting a complete `.tex` project as well as the finished PDF.

Your homework template has concepts such as `\prob`, `pp`, and `spart`. We should explicitly decide how those appear in Markdown—for example, designated heading levels or structured blocks—rather than infer them from arbitrary formatting.

KaTeX should remain the editing preview. The publishing tool should pass the underlying math into LaTeX, with a documented set of supported commands and shared macros. Browser preview and final typesetting will need compatibility checks, especially for your custom quantity commands.

**4. Use SVG as the connection between writing and drawing**

Keep one authoritative editable drawing file:

```text
report/
  report.md
  figures/
    amplifier.svg
```

The Markdown contains an ordinary image reference:

```markdown
![Amplifier circuit](figures/amplifier.svg)
```

That SVG displays in Markdown previews and opens for editing in eng-draw. During publication, the builder converts it to vector PDF and uses that figure in the generated LaTeX.

This keeps the source portable and avoids maintaining separate editable and presentation copies by hand. The generated PDFs are derived assets.

Before choosing the SVG-to-PDF renderer, test it against actual eng-draw output: text/fonts, math, arrowheads, transparency, cropping, and physical dimensions. **A figure should retain its intended size and appearance without rasterizing.**

The eventual integration can offer:

- **Insert Drawing:** create or select an eng-draw file and insert its relative link.
- **Edit Drawing:** open the linked source in eng-draw.
- Saving the drawing updates the Markdown preview.
- Building the document refreshes any derived vector figures.

We can prove this with normal file opening first, then add convenient commands.

**5. Keep the MarkEdit fork small**

Start with your chosen MarkEdit configuration and extensions. Implement integration commands as extensions wherever its API permits; add native functionality only where required.

MarkEdit already exposes extension APIs for editor access and native menu entries. Whether those APIs can support the entire local-build workflow needs a focused prototype; we should not assume an extension can launch arbitrary local tools. [MarkEdit API](https://github.com/MarkEdit-app/MarkEdit-api)

For the custom fork:

- Keep `origin` pointing to your fork and `upstream` to MarkEdit.
- Keep your changes in small, focused commits.
- Put conversion/template logic in the external builder.
- Preserve upstream extension interfaces and ordinary Markdown behavior.
- Give the custom app its own bundle identifier and release/update configuration so it can coexist with stock MarkEdit.
- Merge upstream regularly and run a small compatibility check against your selected extensions.

Compatibility can be maintained deliberately, but cannot be guaranteed automatically across future upstream changes.

**Repository organization**

| Repository | Responsibility |
|---|---|
| `eng-draw` | Web editor, symbols, drawing format, future macOS app |
| `engineering-publish` *(new)* | CLI builder, Pandoc filters, figure conversion, MarkEdit integration extension |
| Your `MarkEdit` fork *(when needed)* | Minimal native integration and personal application distribution |
| Existing `latex-templates` | Templates and macros, referenced at explicit versions |
| Existing `sar-mango.github.io` | Website and deployed eng-draw assets |

Keep `CircuiTikZ-Designer` as historical/reference material. Avoid making it an ongoing dependency.

**Recommended milestones**

1. **Preserve and stabilize eng-draw:** establish Git history, port only the symbols, complete cosmetic fixes.
2. **Release the static web app:** verify save/load/export on your website.
3. **Prove publication:** one representative Markdown document, one real template, math, and one vector drawing produce both usable TeX and PDF.
4. **Build desktop eng-draw:** native document handling around the chosen canvas architecture.
5. **Integrate with MarkEdit:** insert/edit drawings and build documents; introduce the fork only for demonstrated native requirements.
6. **Polish releases:** installation, updates, upstream synchronization, and regression examples.

The first useful end-to-end target is small: **write one homework problem in MarkEdit, edit its drawing in eng-draw, and generate a PDF using your homework template with the drawing preserved as vectors.** That will validate the architecture before the project expands.
