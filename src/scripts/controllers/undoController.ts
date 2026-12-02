import {
	MainController,
	SelectionController,
	SaveController,
	SelectionMode,
	SaveFileFormat,
	currentSaveVersion,
	GlobalTikzSettings,
	EnvironmentVariableController,
} from "../internal"
import { invertMonochromeColorsInJson } from "../utils/utils"

/**
 * Class handling undo and redo via save states
 * @class
 */
export class Undo {
	private static states: SaveFileFormat[] = []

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

	//TODO discuss if selections should be remembered or not???
	public static addState() {
		let currentState = Undo.captureState()

		let shouldAddState = true
		if (Undo.states.length > 0) {
			let compareState = Undo.states.at(Undo.currentIndex)
			if (JSON.stringify(compareState) == JSON.stringify(currentState)) {
				// This and the last state are identical -> no new state
				// sometimes needed for more complicated scenarios
				shouldAddState = false
			}
		}

		// push state on stack
		if (shouldAddState) {
			Undo.states = Undo.states.slice(0, Undo.currentIndex + 1)
			Undo.states.push(currentState)
			Undo.currentIndex = Undo.states.length - 1
			Undo.notifyChange()
		}
	}

	public static getCurrentState() {
		return Undo.states[Undo.currentIndex]
	}

	/** Swap pure white and pure black inside every stored undo and redo snapshot. */
	public static invertMonochromeColors() {
		for (const state of Undo.states) {
			invertMonochromeColorsInJson(state)
		}
	}

	/** Replace the current snapshot with the drawing as it is now, without adding a step. */
	public static syncCurrentState() {
		if (Undo.currentIndex < 0 || Undo.currentIndex >= Undo.states.length) {
			return
		}
		Undo.states[Undo.currentIndex] = Undo.captureState()
	}

	private static captureState(): SaveFileFormat {
		let components = []
		for (const component of MainController.instance.circuitComponents) {
			let componentObject = component.toJson()
			componentObject.selected = component.isSelected
			components.push(componentObject)
		}
		return {
			version: currentSaveVersion,
			tikzSettings: EnvironmentVariableController.instance.toJson(),
			components: components,
		}
	}

	public static undo() {
		Undo.currentIndex -= 1
		if (Undo.currentIndex < 0) {
			Undo.currentIndex = 0
			return
		}
		Undo.loadState()
		Undo.notifyChange()
	}

	public static redo() {
		Undo.currentIndex += 1
		if (Undo.currentIndex >= Undo.states.length) {
			Undo.currentIndex = Undo.states.length - 1
			return
		}
		Undo.loadState()
		Undo.notifyChange()
	}

	private static loadState() {
		// remove all components
		while (MainController.instance.circuitComponents.length > 0) {
			MainController.instance.removeComponent(MainController.instance.circuitComponents[0])
		}

		// load state
		let state = Undo.states[Undo.currentIndex].components

		EnvironmentVariableController.instance.fromJson(Undo.states[Undo.currentIndex].tikzSettings)
		let components = []

		for (const component of state) {
			let initalializedComponenent = SaveController.fromJson(component)
			if (component.selected && initalializedComponenent) {
				components.push(initalializedComponenent)
			}
		}

		if (components.length > 0) {
			SelectionController.instance.selectComponents(components, SelectionMode.RESET)
		}
	}
}
