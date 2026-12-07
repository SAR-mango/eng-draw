/** Stored under the historical tikzSettings key in editable drawings. */
export type DrawingSettings = {
	voltages: string
	voltageConvention: string
	labelOrientation: string
}

const defaults: DrawingSettings = {
	voltages: "american",
	voltageConvention: "noold",
	labelOrientation: "smart",
}

export class EnvironmentVariableController {
	public static readonly instance = new EnvironmentVariableController()
	private settings = { ...defaults }

	public getGlobalSettings(): Readonly<DrawingSettings> {
		return this.settings
	}

	public toJson(): DrawingSettings {
		return { ...this.settings }
	}

	public fromJson(saved: Partial<DrawingSettings> = {}) {
		this.settings = {
			voltages: saved.voltages ?? defaults.voltages,
			voltageConvention: saved.voltageConvention ?? defaults.voltageConvention,
			labelOrientation: saved.labelOrientation ?? defaults.labelOrientation,
		}
	}
}
