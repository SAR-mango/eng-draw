/**
 * @module snapCursorController
 */

import * as SVG from "@svgdotjs/svg.js"
import { CanvasController } from "../internal"

/**
 * Realizes an in canvas cursor. Can be used to visualize the point to snap to.
 * @class
 */
export class SnapCursorController {
	private static _instance: SnapCursorController
	public static get instance(): SnapCursorController {
		if (!SnapCursorController._instance) {
			SnapCursorController._instance = new SnapCursorController()
		}
		return SnapCursorController._instance
	}

	private cursorViewBox: SVG.Box
	private cursor: SVG.Use

	constructor() {
		const cursorSymbol = new SVG.Symbol(document.getElementById("snapCursor"))
		this.cursor = CanvasController.instance.canvas.use(cursorSymbol)
		this.cursor.id("snapCursorUse")
		this.cursor.attr({ "pointer-events": "none", "aria-hidden": "true" })
		this.cursorViewBox = cursorSymbol.viewbox()
		this.cursor.width(this.cursorViewBox.width)
		this.cursor.height(this.cursorViewBox.height)
		// CanvasController.instance.canvas.add(this.cursor);
		this.cursor.hide()
	}

	/**
	 * Moves the cursor to a new position.
	 *
	 * @param {SVG.Point} position - the new position
	 */
	moveTo(position: SVG.Point) {
		// Keep the editing cue small on screen, independently of the drawing's zoom.
		const zoom = CanvasController.instance.currentZoom
		this.cursor.size(this.cursorViewBox.width / zoom, this.cursorViewBox.height / zoom)
		this.cursor.center(position.x, position.y)
	}

	/**
	 * Show or hide the cursor.
	 *
	 * @param {boolean} b - the visibility
	 */
	set visible(b: boolean) {
		if (b) this.cursor.show()
		else this.cursor.hide()
	}

	/**
	 * Get the visibility.
	 *
	 * @returns {boolean} the visibility
	 */
	get visible(): boolean {
		return this.cursor.visible()
	}
}
