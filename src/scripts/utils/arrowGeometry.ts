import { gridStep } from "./rfGeometry"

export type ArrowStyle = "stealth" | "current"

// Normalized heads with the tip at (1, 0.5). The MOS triangle matches the 0.9 × 0.6 current marker.
export function arrowGeometry(style: ArrowStyle, widthPt: number) {
	return style === "current" ?
			{ size: 0.9 * gridStep, path: "M0 .16666667L1 .5 0 .83333333Z" }
		:	{ size: widthPt * 4.5 + 2.8, path: "M0 0L1 .5 0 1 .3 .5Z" }
}
