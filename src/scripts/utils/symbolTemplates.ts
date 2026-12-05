/** The six redesigned symbols, stored as ordinary editable wire groups. */
export type TemplateWire = {
	type: string
	points: { x: number; y: number }[]
	directions: string[]
	startArrow?: string
	endArrow?: string
	stroke?: { width: { value: number; unit: string } }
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
		...extra,
	})

	if (name === "npn" || name === "pnp") {
		// A symmetric body with a centered base lead; the emitter arrow sets the polarity.
		return {
			type: "group",
			components: [
				makeWire([makePoint(-14.173, 0), makePoint(0, 0)], [WireDirection.Straight]),
				makeWire([makePoint(0, -9.449), makePoint(0, 9.449)], [WireDirection.Straight]),
				makeWire(
					[makePoint(0, 4.724), makePoint(14.173, 14.173)],
					[WireDirection.Straight],
					name === "npn" ? { endArrow: "stealth" } : {}
				),
				makeWire(
					[makePoint(0, -4.724), makePoint(14.173, -14.173)],
					[WireDirection.Straight],
					name === "pnp" ? { startArrow: "stealth" } : {}
				),
				makeWire([makePoint(14.173, -14.173), makePoint(14.173, -18.898)], [WireDirection.Straight]),
				makeWire([makePoint(14.173, 14.173), makePoint(14.173, 18.898)], [WireDirection.Straight]),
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
							makePoint(88.189, -68.031),
							makePoint(94.488, -68.031),
							makePoint(100.787, -68.031),
							makePoint(94.488, -61.732),
							makePoint(88.189, -68.031),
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
		: name === "nmos" ?
			{
				type: "group",
				components: [
					makeWire([makePoint(-14.173, 0), makePoint(-0.945, 0)], [WireDirection.HV]),
					makeWire([makePoint(-0.945, -7.559), makePoint(-0.945, 7.559)], [WireDirection.Straight]),
					makeWire([makePoint(2.835, -7.559), makePoint(2.835, 7.559)], [WireDirection.Straight]),
					makeWire([makePoint(2.835, -7.559), makePoint(14.173, -7.559)], [WireDirection.Straight]),
					makeWire([makePoint(14.173, -7.559), makePoint(14.173, -18.898)], [WireDirection.Straight]),
					makeWire([makePoint(2.835, 7.559), makePoint(14.173, 7.559)], [WireDirection.Straight], {
						endArrow: "stealth",
					}),
					makeWire([makePoint(14.173, 7.559), makePoint(14.173, 18.898)], [WireDirection.Straight]),
				],
			}
		:	{
				type: "group",
				components: [
					makeWire([makePoint(-14.173, 0), makePoint(-0.945, 0)], [WireDirection.HV]),
					makeWire([makePoint(-0.945, -7.559), makePoint(-0.945, 7.559)], [WireDirection.Straight]),
					makeWire([makePoint(2.835, -7.559), makePoint(2.835, 7.559)], [WireDirection.Straight]),
					makeWire([makePoint(2.835, -7.559), makePoint(14.173, -7.559)], [WireDirection.Straight], {
						startArrow: "stealth",
					}),
					makeWire([makePoint(14.173, -7.559), makePoint(14.173, -18.898)], [WireDirection.Straight]),
					makeWire([makePoint(2.835, 7.559), makePoint(14.173, 7.559)], [WireDirection.Straight]),
					makeWire([makePoint(14.173, 7.559), makePoint(14.173, 18.898)], [WireDirection.Straight]),
				],
			}

	return saveObject
}
