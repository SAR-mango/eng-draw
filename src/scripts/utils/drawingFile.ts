/**
 * Drawing files. Save (Ctrl/⌘+S) writes an .svg file: the picture, with the drawing itself in its <metadata> element,
 * so the same file opens anywhere as a picture and loads back into eng-draw as an editable drawing. Load reads those
 * files, and the .json save files of earlier versions. Pure functions only, so test/drawingFile.test.ts runs them under
 * Node; the page passes in the SVG reading (DOMParser), which Node does not have.
 */

/** The namespace of the element in <metadata> that holds the drawing. */
export const drawingNamespace = "urn:eng-draw:drawing"
/** Its local name; the prefix in eng-draw's own files. */
export const drawingElement = "drawing"
export const drawingPrefix = "eng-draw"
export const drawingKind = "eng-draw-drawing"

export type DrawingTheme = "dark" | "light"

/** The save data of a drawing (the components; structural, so this module needs no app imports). */
export type DrawingData = {
	annotationMode?: "rows" | "columns"
	continuousAnnotation?: boolean
	version: string
	tikzSettings: unknown
	components: Record<string, unknown>[]
}

/** What an .svg file holds besides the picture. `theme`: the theme its colors were drawn in. */
export type DrawingFile = {
	kind: typeof drawingKind
	version: 1
	drawing: DrawingData
	designName: string
	theme: DrawingTheme
}

export function buildDrawingFile(drawing: DrawingData, designName: string, theme: DrawingTheme): DrawingFile {
	return { kind: drawingKind, version: 1, drawing, designName: designName ?? "", theme }
}

/** Text as XML element content. */
export function escapeXmlText(text: string): string {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

/** The <metadata> element that carries `file`. */
export function drawingMetadata(file: DrawingFile): string {
	return (
		`<metadata><${drawingPrefix}:${drawingElement} xmlns:${drawingPrefix}="${drawingNamespace}">` +
		escapeXmlText(JSON.stringify(file)) +
		`</${drawingPrefix}:${drawingElement}></metadata>`
	)
}

/** SVG markup with `file` added as the last child of the root element. */
export function embedDrawing(svgMarkup: string, file: DrawingFile): string {
	const end = svgMarkup.lastIndexOf("</svg>")
	if (end < 0) {
		throw new Error("The picture has no closing svg tag.")
	}
	return svgMarkup.slice(0, end) + drawingMetadata(file) + svgMarkup.slice(end)
}

/** An .svg file to save: the XML declaration, then the markup. */
export function svgFileText(svgMarkup: string): string {
	return svgMarkup.startsWith("<?xml") ? svgMarkup : '<?xml version="1.0" encoding="UTF-8"?>\n' + svgMarkup
}

/** Element content as text: the entities XML and HTML serializers write. */
export function unescapeXmlText(text: string): string {
	return text.replace(/&(#x[0-9a-f]+|#[0-9]+|lt|gt|amp|quot|apos);/gi, (entity, name: string) => {
		const lower = name.toLowerCase()
		if (lower.startsWith("#x")) {
			return String.fromCodePoint(parseInt(lower.slice(2), 16))
		}
		if (lower.startsWith("#")) {
			return String.fromCodePoint(parseInt(lower.slice(1), 10))
		}
		return { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }[lower] ?? entity
	})
}

/**
 * The text of the drawing element as eng-draw writes it (its own prefix), found without an XML parser: for a file
 * whose picture an XML parser refuses. Null when there is none.
 */
export function ownDrawingText(svgMarkup: string): string | null {
	const tag = drawingPrefix + ":" + drawingElement
	const match = new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + "\\s*>").exec(svgMarkup)
	return match ? unescapeXmlText(match[1]) : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function notADrawing(): never {
	throw new LoadError("This file is not an eng-draw drawing.")
}

/** A file that cannot be loaded; the message is shown in the Load dialog. */
export class LoadError extends Error {}

/** The drawing in the data of an .svg file, checked before the page uses any of it. */
export function parseDrawingFile(data: unknown): DrawingFile {
	if (!isRecord(data) || data.kind !== drawingKind || data.version !== 1) {
		notADrawing()
	}
	const drawing = data.drawing
	if (!isRecord(drawing) || !Array.isArray(drawing.components) || !drawing.components.every(isRecord)) {
		notADrawing()
	}
	return {
		kind: drawingKind,
		version: 1,
		drawing: {
			version: typeof drawing.version === "string" ? drawing.version : "",
			tikzSettings: isRecord(drawing.tikzSettings) ? drawing.tikzSettings : {},
			...(drawing.continuousAnnotation === false ? { continuousAnnotation: false } : {}),
			...(drawing.annotationMode === "rows" || drawing.annotationMode === "columns" ?
				{ annotationMode: drawing.annotationMode }
			:	{}),
			components: drawing.components as Record<string, unknown>[],
		},
		designName: typeof data.designName === "string" ? data.designName : "",
		theme: data.theme === "light" ? "light" : "dark",
	}
}

/**
 * What Load reads from a file. An .svg file: its drawing, design name, and theme. An .json save file of an earlier
 * version: the save data as it is (null design name and theme: those files keep the name on screen and their colors).
 */
export type LoadedFile =
	| { svg: true; file: DrawingFile }
	| { svg: false; saveData: unknown }

/**
 * Reads a file the Load dialog was given. `embedded` returns the text of the drawing element in SVG markup, or null
 * when there is none (the page reads it with DOMParser).
 */
export function readDrawingFile(text: string, embedded: (svgMarkup: string) => string | null): LoadedFile {
	const content = text.replace(/^\uFEFF/, "").trimStart()
	if (content.startsWith("<")) {
		const data = embedded(content)
		if (data == null) {
			throw new LoadError(
				"This SVG file holds no eng-draw drawing. eng-draw loads the .svg files it saves (Save, Ctrl/⌘+S) and its exported SVG code; " +
					"a program that optimizes SVG files can remove the drawing from them."
			)
		}
		let parsed: unknown
		try {
			parsed = JSON.parse(data)
		} catch {
			notADrawing()
		}
		return { svg: true, file: parseDrawingFile(parsed) }
	}
	try {
		return { svg: false, saveData: JSON.parse(content) }
	} catch {
		notADrawing()
	}
}
