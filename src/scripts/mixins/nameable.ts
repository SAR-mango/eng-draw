import { AbstractConstructor, CircuitComponent, ComponentSaveObject } from "../internal"

/** Preserve the optional component identifier in older editable drawings. */
export function Nameable<TBase extends AbstractConstructor<CircuitComponent>>(Base: TBase) {
	abstract class Nameable extends Base {
		private savedName?: string

		public toJson(): ComponentSaveObject {
			const data = super.toJson() as ComponentSaveObject & { name?: string }
			if (this.savedName) data.name = this.savedName
			return data
		}

		protected applyJson(saveObject: ComponentSaveObject & { name?: string }): void {
			super.applyJson(saveObject)
			this.savedName = saveObject.name
		}
	}
	return Nameable
}
