import { ChoiceEntry, ChoiceProperty, MainController } from "../internal"

export type StylePreset = "default" | "american" | "european"

type TikzSetting = {
	environment: string[]
	ctikzset: string[]
}

export type GlobalTikzSettings = Record<OptionsChoice, string>

// export type GlobalSettings = {
// 	voltageStyle?: "american" | "european" | "straight" | "raised"
// 	currentStyle?: "american" | "european"
// 	voltageConvention?: "old" |"noold" |"RP" |"EF"
// }

type OptionsChoice =
	| "voltages"
	// | "currents"
	// | "resistors"
	// | "inductors"
	// | "logic"
	| "voltageConvention"
	| "labelOrientation"

type GlobalOption = {
	key: OptionsChoice
	name: string
	tikz: "environment" | "ctikzset"
	choices: { key: string; name: string; tikz: string }[]
}

// const globalSettings:Record<OptionsChoice, GlobalOption> = {} as any

const voltageOption: GlobalOption = {
	key: "voltages",
	name: "Voltage Style",
	tikz: "environment",
	choices: [
		{ key: "american", name: "American Voltages", tikz: "american voltages" },
		{ key: "european", name: "European Voltages", tikz: "european voltages" },
		{ key: "straight", name: "Straight Voltages", tikz: "straight voltages" },
		{ key: "raised", name: "Raised Voltages", tikz: "raised voltages" },
	],
}

// const currentOption: GlobalOption = {
// 	key: "currents",
// 	name: "Current Style",
// 	tikz: "environment",
// 	choices: [
// 		{ key: "american", name: "American Currents", tikz: "american currents" },
// 		{ key: "european", name: "European Currents", tikz: "european currents" },
// 	],
// }

// const resistorOption: GlobalOption = {
// 	key: "resistors",
// 	name: "Resistor Style",
// 	tikz: "environment",
// 	choices: [
// 		{ key: "american", name: "American Resistors", tikz: "american resistors" },
// 		{ key: "european", name: "European Resistors", tikz: "european resistors" },
// 	],
// }

// const inductorOption: GlobalOption = {
// 	key: "inductors",
// 	name: "Inductor Style",
// 	tikz: "environment",
// 	choices: [
// 		{ key: "cute", name: "Cute Inductors", tikz: "cute inductors" },
// 		{ key: "american", name: "American Inductors", tikz: "american inductors" },
// 		{ key: "european", name: "European Inductors", tikz: "european inductors" },
// 	],
// }

// const logicOption: GlobalOption = {
// 	key: "logic",
// 	name: "Logic Style",
// 	tikz: "environment",
// 	choices: [
// 		{ key: "american", name: "American Logic Gates", tikz: "american ports" },
// 		{ key: "european", name: "European Logic Gates", tikz: "european ports" },
// 		{ key: "ieeestd", name: "IEEE Std Logic Gates", tikz: "ieeestd ports" },
// 	],
// }

const voltageConventionOption: GlobalOption = {
	key: "voltageConvention",
	name: "Voltage Convention",
	tikz: "environment",
	choices: [
		{ key: "old", name: "Old Voltage Direction Convention", tikz: "voltage dir=old" },
		{ key: "RP", name: "RP Voltage Direction Convention", tikz: "voltage dir=RP" },
		{ key: "EF", name: "EF Voltage Direction Convention", tikz: "voltage dir=EF" },
		{ key: "noold", name: "No Old Voltage Direction Convention", tikz: "voltage dir=nold" },
	],
}

const labelOrientationOption: GlobalOption = {
	key: "labelOrientation",
	name: "Label Orientation",
	tikz: "ctikzset",
	choices: [
		{ key: "smart", name: "Smart Label Orientation", tikz: "label/align=smart" },
		{ key: "rotate", name: "Rotated Label Orientation", tikz: "label/align=rotate" },
		{ key: "straight", name: "Straight Label Orientation", tikz: "label/align=straight" },
	],
}

const STYLE_PRESETS: Record<StylePreset, Partial<Record<OptionsChoice, string>>> = {
	default: {
		voltages: "european",
		// currents: "european",
		// resistors: "american",
		// inductors: "cute",
		// logic: "american",
		voltageConvention: "noold",
		labelOrientation: "smart",
	},
	american: {
		// currents: "american",
		voltages: "american",
		// resistors: "american",
		// inductors: "american",
		// logic: "american",
	},
	european: {
		// currents: "european",
		voltages: "european",
		// resistors: "european",
		// inductors: "european",
		// logic: "european",
	},
}

/** Starting values for a new drawing. Voltage style is American. */
const applicationDefaults: GlobalTikzSettings = {
	voltages: "american",
	voltageConvention: "noold",
	labelOrientation: "smart",
}

export class EnvironmentVariableController {
	private static _instance: EnvironmentVariableController

	private globalSettings: GlobalTikzSettings

	private propertyMap: Map<OptionsChoice, ChoiceProperty<ChoiceEntry>> = new Map()
	private optionsMap: Map<OptionsChoice, GlobalOption> = new Map()

	public static get instance(): EnvironmentVariableController {
		if (!EnvironmentVariableController._instance) {
			EnvironmentVariableController._instance = new EnvironmentVariableController()
		}
		return EnvironmentVariableController._instance
	}

	private constructor() {
		// Initialization code here

		const allOptions = [
			voltageOption,
			// currentOption,
			// resistorOption,
			// inductorOption,
			// logicOption,
			voltageConventionOption,
			labelOrientationOption,
		]

		let defaults = applicationDefaults

		this.globalSettings = {} as GlobalTikzSettings

		for (const option of allOptions) {
			let choiceProperty = new ChoiceProperty(
				option.name,
				option.choices,
				option.choices.find((choice) => choice.key === defaults[option.key])
			)
			this.propertyMap.set(option.key, choiceProperty)

			this.globalSettings[option.key] = defaults[option.key]

			choiceProperty.addChangeListener((ev) => {
				this.globalSettings[option.key] = ev.value.key
				this.updateComponents()
			})

			this.optionsMap.set(option.key, option)
		}
	}

	public getGlobalSettings(): GlobalTikzSettings {
		return this.globalSettings
	}

	private updateComponents() {
		for (const key of this.propertyMap.keys()) {
			this.globalSettings[key as OptionsChoice] = this.propertyMap.get(key as OptionsChoice).value.key
		}
		MainController.instance.circuitComponents.forEach((component) => {
			component.update()
		})
	}

	public getTikzSettings(): TikzSetting {
		let environment: string[] = []
		let ctikzset: string[] = []

		// Package baseline. American voltage style differs from this, so the export includes it.
		let defaults = STYLE_PRESETS["default"]
		for (const key of Object.keys(defaults)) {
			if (defaults[key] !== this.globalSettings[key as OptionsChoice]) {
				if (this.optionsMap.get(key as OptionsChoice).tikz === "environment") {
					environment.push(
						this.optionsMap
							.get(key as OptionsChoice)
							.choices.find((choice) => choice.key === this.globalSettings[key as OptionsChoice])!.tikz
					)
				} else {
					ctikzset.push(
						this.optionsMap
							.get(key as OptionsChoice)
							.choices.find((choice) => choice.key === this.globalSettings[key as OptionsChoice])!.tikz
					)
				}
			}
		}

		return { environment, ctikzset }
	}

	public toJson() {
		let saveSettings: GlobalTikzSettings = {} as GlobalTikzSettings
		let defaults = STYLE_PRESETS["default"]
		for (const key of Object.keys(this.globalSettings)) {
			if (this.globalSettings[key as OptionsChoice] !== defaults[key as OptionsChoice]) {
				saveSettings[key as OptionsChoice] = this.globalSettings[key as OptionsChoice]
			}
		}
		return saveSettings
	}

	public fromJson(saveSettings: GlobalTikzSettings) {
		Object.assign(this.globalSettings, applicationDefaults)
		if (saveSettings) {
			Object.assign(this.globalSettings, saveSettings)
		}
		for (const key of Object.keys(this.globalSettings)) {
			const property = this.propertyMap.get(key as OptionsChoice)
			if (!property) {
				continue
			}
			const entry = property.entries.find((choice) => choice.key === this.globalSettings[key as OptionsChoice])
			if (entry) {
				property.updateValue(entry, true, false)
			}
		}
	}
}
