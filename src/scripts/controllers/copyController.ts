import { Point } from "@svgdotjs/svg.js"
import {
	ComponentSaveObject,
	MainController,
	preparePastedReferences,
	SaveController,
	SelectionController,
	SelectionMode,
	Undo,
} from "../internal"

type Clipboard = {
	components: ComponentSaveObject[]
	selectionPos: Point
}

export class CopyPaste {
	private static clipboard: Clipboard | null = null

	public static copy() {
		const selection = SelectionController.instance
		if (!selection.hasSelection()) return
		const components = selection.currentlySelectedComponents.map((component) => {
			const save = component.toJson()
			if ("name" in save) save.name = ""
			return save
		})

		// Some save records contain live arrays (wire directions) and points (scale).
		// Freeze the geometry and the point the user selected together at copy time.
		this.clipboard = structuredClone({ components, selectionPos: selection.selectionAnchor() })
		MainController.instance.sendBroadcastMessage("clipboard", this.clipboard)
	}

	public static setClipboard(clipboard: Clipboard) {
		this.clipboard = clipboard
	}

	public static paste(grab?: Point, clipboard = this.clipboard) {
		if (!clipboard?.components?.length) return
		const main = MainController.instance
		const selection = SelectionController.instance
		main.cancelPreview()
		const previous = [...selection.currentlySelectedComponents]
		const previousAnchor = selection.hasSelection() ? selection.selectionAnchor() : undefined
		const copies = structuredClone(clipboard.components).map(SaveController.fromJson).filter(Boolean)
		if (!copies.length) return
		preparePastedReferences(copies)

		selection.selectComponents(copies, SelectionMode.RESET)
		selection.startMoveMode({
			anchor: grab ?? new Point(clipboard.selectionPos),
			cancel: () => {
				for (const component of copies) main.removeComponent(component)
				selection.selectComponents(
					previous.filter((component) => main.circuitComponents.includes(component)),
					SelectionMode.RESET,
					previousAnchor
				)
			},
			// A clipboard update from another tab must not retarget a paste in progress.
			repeat: () => CopyPaste.paste(grab, clipboard),
		})
	}

	public static cut() {
		if (SelectionController.instance.hasSelection()) {
			CopyPaste.copy()
			SelectionController.instance.removeSelection()
			Undo.addState()
		}
	}
}
