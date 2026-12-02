import { Point } from "@svgdotjs/svg.js"
import {
	ComponentSaveObject,
	MainController,
	MessageData,
	SaveController,
	SelectionController,
	SelectionMode,
	Undo,
} from "../internal"
import { invertMonochromeColorsInJson } from "../utils/utils"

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
				let componentObject = component.toJson()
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

	/** Swap pure white and pure black in the copied objects so a later paste matches the theme. */
	public static invertMonochromeColors() {
		if (CopyPaste.clipboard) {
			invertMonochromeColorsInJson(CopyPaste.clipboard)
		}
	}

	public static paste() {
		if (CopyPaste.clipboard && Object.keys(CopyPaste.clipboard).length === 0) {
			return
		}

		if (!CopyPaste.clipboard) {
			return
		}

		// restored when Esc cancels this paste (deactivating the selection clears it)
		const previousSelection = MainController.instance.circuitComponents.filter((component) => component.isSelected)
		// a paste still following the pointer is placed (with its undo step) before the next one starts
		SelectionController.instance.deactivateSelection()
		SelectionController.instance.activateSelection()

		let allComponents = []

		for (const component of CopyPaste.clipboard.components) {
			allComponents.push(SaveController.fromJson(component))
		}

		if (allComponents.length > 0) {
			SelectionController.instance.selectComponents(allComponents, SelectionMode.RESET)
			// the undo step is added when the click places the paste; Esc before that click pastes nothing
			SelectionController.instance.startMoveMode({
				cancel: () => {
					for (const component of allComponents) {
						MainController.instance.removeComponent(component)
					}
					SelectionController.instance.selectComponents(
						previousSelection.filter((component) => MainController.instance.circuitComponents.includes(component)),
						SelectionMode.RESET
					)
				},
				trackWhenInterrupted: true,
			})
		}
	}

	public static cut() {
		if (SelectionController.instance.hasSelection()) {
			CopyPaste.copy()

			for (const component of SelectionController.instance.currentlySelectedComponents) {
				MainController.instance.removeComponent(component)
			}
			Undo.addState()
		}
	}
}
