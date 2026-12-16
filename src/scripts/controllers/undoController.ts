import { pruneWireJunctions } from "../components/wireJunctions"
import {
	MainController,
	ComponentPlacer,
	refreshAnnotations,
	SelectionController,
	SaveController,
	SelectionMode,
	SaveFileFormat,
	currentSaveVersion,
	EnvironmentVariableController,
} from "../internal"

type HistoryState = SaveFileFormat & { designName: string }

/**
 * Class handling undo and redo via save states
 * @class
 */
export class Undo {
	private static states: HistoryState[] = []

	private static currentIndex = -1

	private static changeListeners: (() => void)[] = []

	/** Run `listener` after each new state, undo, and redo. */
	public static addChangeListener(listener: () => void) {
		Undo.changeListeners.push(listener)
	}

	private static notifyChange() {
		for (const listener of Undo.changeListeners) {
			listener()
		}
	}

	// Save the selection for restoration, but changing selection alone is not a drawing edit.
	private static drawingKey(state: SaveFileFormat) {
		return JSON.stringify(state, (key, value) => (key === "selected" ? undefined : value))
	}

	public static addState(renumber = false) {
		const preview = ComponentPlacer.instance.component
		if (SelectionController.instance.isInMoveMode() || (preview && !preview.isPlaced)) return
		pruneWireJunctions()
		// Numbers update only after a whole part is added, removed, or moved. Positions stay as they were.
		if (renumber) refreshAnnotations()
		const currentState = Undo.captureState()
		const previous = Undo.getCurrentState()
		if (previous && Undo.drawingKey(previous) === Undo.drawingKey(currentState)) return

		Undo.states.length = Undo.currentIndex + 1
		Undo.states.push(currentState)
		Undo.currentIndex++
		Undo.notifyChange()
	}

	public static getCurrentState() {
		return Undo.states[Undo.currentIndex]
	}

	private static captureState(): HistoryState {
		let components = []
		for (const component of MainController.instance.circuitComponents) {
			if (component.annotationHost) continue
			let componentObject = component.toJson()
			componentObject.selected = component.isSelected
			components.push(componentObject)
		}
		return {
			version: currentSaveVersion,
			designName: MainController.instance.designName.value,
			tikzSettings: EnvironmentVariableController.instance.toJson(),
			components: structuredClone(components),
			annotationMode: MainController.instance.annotationMode,
			continuousAnnotation: MainController.instance.continuousAnnotation ? undefined : false,
		}
	}

	public static undo() {
		Undo.restore(-1)
	}

	public static redo() {
		Undo.restore(1)
	}

	private static restore(delta: -1 | 1) {
		MainController.instance.cancelPreview()
		const index = Undo.currentIndex + delta
		const target = Undo.states[index]
		if (!target) return
		Undo.currentIndex = index
		const main = MainController.instance
		while (main.circuitComponents.length) main.removeComponent(main.circuitComponents[0])

		main.annotationMode = target.annotationMode
		main.continuousAnnotation = target.continuousAnnotation !== false
		main.designName.updateValue(target.designName, true)
		EnvironmentVariableController.instance.fromJson(target.tikzSettings)
		const selected = []
		for (const record of structuredClone(target.components)) {
			const component = SaveController.fromJson(record)
			if (record.selected && component) selected.push(component)
		}
		SelectionController.instance.selectComponents(selected, SelectionMode.RESET)
		Undo.notifyChange()
	}
}
