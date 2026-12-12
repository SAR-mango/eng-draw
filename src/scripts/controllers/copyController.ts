import { Point } from "@svgdotjs/svg.js"
import {
	ComponentSaveObject,
	MainController,
	SaveController,
	SelectionController,
	SelectionMode,
	Undo,
} from "../internal"

type Clipboard = {
	components: ComponentSaveObject[]
	selectionPos: Point
}

/**
 * Class handling copy, paste and cut
 * @class
 */
export class CopyPaste {
	private static clipboard: Clipboard | null = null

	public static copy() {
		if (SelectionController.instance.hasSelection()) {
			let components: ComponentSaveObject[] = []
			for (const component of SelectionController.instance.currentlySelectedComponents) {
				const componentObject = component.toJson()
				// Keep the original offsets on the moving preview until the copy is placed.
				component.annotations?.write(componentObject, true)
				if ("name" in componentObject) {
					componentObject.name = ""
				}

				components.push(componentObject)
			}

			let bbox = SelectionController.instance.getOverallBoundingBox()

			CopyPaste.clipboard = {
				components: components,
				selectionPos: new Point(bbox.cx, bbox.cy),
			}

			MainController.instance.sendBroadcastMessage("clipboard", CopyPaste.clipboard)
		}
	}

	public static setClipboard(clipboard: Clipboard) {
		this.clipboard = clipboard
	}

	public static paste(grabOffset?: Point) {
		if (CopyPaste.clipboard && Object.keys(CopyPaste.clipboard).length === 0) {
			return
		}

		if (!CopyPaste.clipboard) {
			return
		}

		MainController.instance.cancelPreview()
		// restored when Esc cancels this paste (deactivating the selection clears it)
		const previousSelection = MainController.instance.circuitComponents.filter((component) => component.isSelected)
		SelectionController.instance.deactivateSelection()
		SelectionController.instance.activateSelection()

		let allComponents = []

		for (const component of CopyPaste.clipboard.components) {
			allComponents.push(SaveController.fromJson(structuredClone(component)))
		}

		if (allComponents.length > 0) {
			SelectionController.instance.selectComponents(allComponents, SelectionMode.RESET)
			// the undo step is added when the click places the paste; Esc before that click pastes nothing
			SelectionController.instance.startMoveMode({
				grabOffset,
				cancel: () => {
					for (const component of allComponents) {
						MainController.instance.removeComponent(component)
					}
					SelectionController.instance.selectComponents(
						previousSelection.filter((component) =>
							MainController.instance.circuitComponents.includes(component)
						),
						SelectionMode.RESET
					)
				},
				repeat: () => CopyPaste.paste(grabOffset),
			})
		}
	}

	public static cut() {
		if (SelectionController.instance.hasSelection()) {
			CopyPaste.copy()

			SelectionController.instance.removeSelection()
			Undo.addState(true)
		}
	}
}
