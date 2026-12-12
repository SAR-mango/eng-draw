/** The six redesigned symbols, stored as ordinary editable wire groups. */
export type TemplateWire = {
	type: string
	points: { x: number; y: number }[]
	directions: string[]
	startArrow?: string
	endArrow?: string
	stroke?: { width: { value: number; unit: string } }
	arrowControls?: boolean
}
const WireDirection = { Straight: "--", HV: "-|" }

export function symbolTemplate(name: string): { type: string; components: TemplateWire[] } | null {
	if (
		name !== "npn" &&
		name !== "pnp" &&
		name !== "nmos" &&
		name !== "pmos" &&
		name !== "sground" &&
		name !== "vcc"
	) {
		return null
	}

	const makePoint = (x: number, y: number) => ({ x, y })
	const makeWire = (
		points: { x: number; y: number }[],
		directions: string[],
		extra: Partial<TemplateWire> = {}
	): TemplateWire => ({
		type: "wire",
		points,
		directions,
		// Legacy wire saves without a width load at 1 pt, so templates must be explicit.
		stroke: { width: { value: 0.4, unit: "pt" } },
		// The transistor arrow is part of the symbol. End checkboxes would add heads to every lead.
		arrowControls: false,
		...extra,
	})

	const g = 96 / 2.54 / 4
	// Two minor-grid squares: gate/base at −g, collector/emitter or drain/source at (g, ±g).
	const span = g
	if (name === "npn" || name === "pnp") {
		// Compact CircuiTikZ-style BJT: 0.4 pt bar and bent collector/emitter leads in the 2-square box.
		return {
			type: "group",
			components: [
				makeWire([makePoint(-span, 0), makePoint(0, 0)], [WireDirection.Straight]),
				makeWire([makePoint(0, -span / 2), makePoint(0, span / 2)], [WireDirection.Straight]),
				makeWire(
					[makePoint(0, span / 4), makePoint(span, 0.75 * span)],
					[WireDirection.Straight],
					name === "npn" ? { endArrow: "stealth" } : {}
				),
				makeWire(
					[makePoint(0, -span / 4), makePoint(span, -0.75 * span)],
					[WireDirection.Straight],
					name === "pnp" ? { startArrow: "stealth" } : {}
				),
				makeWire([makePoint(span, -0.75 * span), makePoint(span, -span)], [WireDirection.Straight]),
				makeWire([makePoint(span, 0.75 * span), makePoint(span, span)], [WireDirection.Straight]),
			],
		}
	}

	const saveObject: { type: string; components: TemplateWire[] } =
		name === "sground" ?
			{
				type: "group",
				components: [
					makeWire(
						[
							makePoint(89.764, -68.031),
							makePoint(94.488, -68.031),
							makePoint(99.212, -68.031),
							makePoint(94.488, -63.307),
							makePoint(89.764, -68.031),
						],
						[WireDirection.Straight, WireDirection.Straight, WireDirection.Straight, WireDirection.Straight]
					),
				],
			}
		: name === "vcc" ?
			{
				type: "group",
				components: [
					makeWire(
						[makePoint(109.606, -83.15), makePoint(113.386, -86.929), makePoint(117.165, -83.15)],
						[WireDirection.Straight, WireDirection.Straight]
					),
					makeWire([makePoint(113.386, -86.929), makePoint(113.386, -75.591)], [WireDirection.Straight]),
				],
			}
		:	(() => {
				const gateBarX = -0.05 * span
				const channelX = 0.15 * span
				const armY = 0.4 * span
				return {
					type: "group",
					components: [
						makeWire([makePoint(-span / 2, 0), makePoint(gateBarX, 0)], [WireDirection.Straight]),
						makeWire([makePoint(gateBarX, -armY), makePoint(gateBarX, armY)], [WireDirection.Straight]),
						makeWire([makePoint(channelX, -armY), makePoint(channelX, armY)], [WireDirection.Straight]),
						makeWire(
							[makePoint(channelX, -armY), makePoint(span, -armY)],
							[WireDirection.Straight],
							name === "pmos" ? { startArrow: "stealth" } : {}
						),
						makeWire([makePoint(span, -armY), makePoint(span, -span)], [WireDirection.Straight]),
						makeWire(
							[makePoint(channelX, armY), makePoint(span, armY)],
							[WireDirection.Straight],
							name === "nmos" ? { endArrow: "stealth" } : {}
						),
						makeWire([makePoint(span, armY), makePoint(span, span)], [WireDirection.Straight]),
					],
				}
			})()

	return saveObject
}
