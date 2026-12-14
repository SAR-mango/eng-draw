// One coordinate system for the action rows, alignment choices and property editor.
const rotate = "M19.5 10A8 8 0 1 0 19 16M19.5 4.5V10H14"
const flip = "M12 2v2m0 3v2m0 3v2m0 3v2m0 3v-1M8 5H3v14h5ZM16 5h2m3 0v2m0 4v2m0 4v2m-3 0h-2V5"
const alignStart = "M3 3v18M7 8h14M7 16h9"
const alignCenter = "M12 3v18M3 8h18M7 16h10"
const centers = "M3 4v16m18-16v16M8 9v6m8-6v6"
const gaps = "M3 4v16m18-16v16M8 7v10m3-10v10m5-8v6"
const textLeft = "M3 4.5h18M3 9.5h12M3 14.5h18M3 19.5h9"
const top = "M4 4h16M12 21V8m-5 5 5-5 5 5"
const mirror = "translate(24 0) scale(-1 1)"
const quarterTurn = "rotate(90 12 12)"

const paths = {
	rotate_right: [rotate],
	rotate_left: [rotate, mirror],
	flip_horizontal: [flip],
	flip_vertical: [flip, quarterTurn],
	align_horizontal_left: [alignStart],
	align_horizontal_center: [alignCenter],
	align_horizontal_right: [alignStart, mirror],
	align_vertical_top: [alignStart, quarterTurn],
	align_vertical_center: [alignCenter, quarterTurn],
	align_vertical_bottom: [alignStart, "rotate(-90 12 12)"],
	horizontal_distribute: [centers],
	vertical_distribute: [centers, quarterTurn],
	align_justify_space_even: [gaps],
	align_space_even: [gaps, quarterTurn],
	format_align_left: [textLeft],
	format_align_center: ["M3 4.5h18M6 9.5h12M3 14.5h18M7 19.5h10"],
	format_align_right: [textLeft, mirror],
	format_align_justify: ["M3 4.5h18M3 9.5h18M3 14.5h18M3 19.5h18"],
	vertical_align_top: [top],
	vertical_align_center: ["M4 12h16M12 2v6m-3-3 3 3 3-3M12 22v-6m-3 3 3-3 3 3"],
	vertical_align_bottom: [top, "rotate(180 12 12)"],
}

export type PropertyIcon = keyof typeof paths

export function propertyIcon(name: PropertyIcon) {
	const [d, transform] = paths[name]
	const ns = "http://www.w3.org/2000/svg"
	const svg = document.createElementNS(ns, "svg")
	svg.setAttribute("viewBox", "0 0 24 24")
	svg.setAttribute("aria-hidden", "true")
	svg.classList.add("property-icon")
	const path = document.createElementNS(ns, "path")
	path.setAttribute("d", d)
	if (transform) path.setAttribute("transform", transform)
	svg.append(path)
	return svg
}
