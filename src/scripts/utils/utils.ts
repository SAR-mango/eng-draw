import * as SVG from "@svgdotjs/svg.js"
import { basicDirections, DirectionInfo } from "../internal"

export type AbstractConstructor<T = {}> = abstract new (...args: any[]) => T

// utility values

export const defaultStroke = "var(--bs-emphasis-color)"
export const defaultFill = "var(--bs-body-bg)"

/** Default black ink for the light canvas. */
export function themeInkColor(): SVG.Color {
	return new SVG.Color("#000000")
}

/** A chosen ink color, or the theme stroke when the color row is empty. */
export function resolvedInk(color: SVG.Color | null | undefined): string {
	return color ? color.toRgb() : defaultStroke
}

/** Set CSS `color` so `currentColor` strokes and fills in a symbol follow the instance. */
export function applyCurrentColor(element: { node: HTMLElement | SVGElement } | null | undefined, color: string) {
	if (element) element.node.style.color = color
}

/**
 * Keep Computer Modern plus/minus glyphs screen-upright at their artwork centers.
 * The parent already maps those centers; this undoes rotation and reflection while keeping scale.
 */
export function keepPolarityUpright(marks: SVG.Element[], parent: SVG.Matrix, scaleX: number, scaleY: number): void {
	const linear = new SVG.Matrix({ a: parent.a, b: parent.b, c: parent.c, d: parent.d, e: 0, f: 0 })
	const upright = linear.inverse().multiply(
		new SVG.Matrix({
			scaleX: Math.abs(scaleX),
			scaleY: Math.abs(scaleY),
		})
	)
	for (const mark of marks) {
		const cx = Number(mark.node.getAttribute("data-cx"))
		const cy = Number(mark.node.getAttribute("data-cy"))
		mark.transform(new SVG.Matrix({ a: 1, b: 0, c: 0, d: 1, e: cx, f: cy }).multiply(upright))
	}
}

/**
 * If `color` is pure white or pure black, return the other one.
 * The returned string keeps rgb(), hex, or the color name, matching how the value was stored.
 */
export function invertPureMonochromeString(color: string): string | null {
	const compact = color.trim().toLowerCase().replace(/\s+/g, "")
	const white = compact === "#fff" || compact === "#ffffff" || compact === "rgb(255,255,255)" || compact === "white"
	const black = compact === "#000" || compact === "#000000" || compact === "rgb(0,0,0)" || compact === "black"
	if (!white && !black) {
		return null
	}
	const toWhite = black
	if (compact.startsWith("rgb(")) {
		return toWhite ? "rgb(255,255,255)" : "rgb(0,0,0)"
	}
	if (compact === "white" || compact === "black") {
		return toWhite ? "white" : "black"
	}
	return toWhite ? "#ffffff" : "#000000"
}

export function invertPureMonochromeColor(color: SVG.Color): SVG.Color | null {
	const rgb = color.rgb()
	const r = Math.round(rgb.r)
	const g = Math.round(rgb.g)
	const b = Math.round(rgb.b)
	if (r === 255 && g === 255 && b === 255) {
		return new SVG.Color("#000000")
	}
	if (r === 0 && g === 0 && b === 0) {
		return new SVG.Color("#ffffff")
	}
	return null
}

/** Swap pure white and pure black on every `color` field in a save object. */
export function invertMonochromeColorsInJson(value: unknown): void {
	if (Array.isArray(value)) {
		for (const item of value) {
			invertMonochromeColorsInJson(item)
		}
		return
	}
	if (!value || typeof value !== "object") {
		return
	}
	for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
		if (key === "color" && typeof child === "string") {
			const inverted = invertPureMonochromeString(child)
			if (inverted) {
				;(value as Record<string, unknown>)[key] = inverted
			}
		} else {
			invertMonochromeColorsInJson(child)
		}
	}
}

// Utility functions for components

/**
 * Simplifies the rotation and scale of a component for better consistency and human readability.
 */
export function simpifyRotationAndScale(rotation: number, scale: SVG.Point): [number, SVG.Point] {
	let s = new SVG.Point(scale)
	rotation = rotation == -180 ? 180 : rotation
	if (s.y < 0) {
		if (rotation == 180) {
			rotation = 0
			s.y *= -1
			s.x *= -1
		} else if (s.x < 0) {
			s.x *= -1
			s.y *= -1
			rotation = rotation + 180
		}
	} else if (rotation == 180) {
		rotation = 0
		s.x *= -1
		s.y *= -1
	}
	return [rotation, s]
}

export function approxCompare(value1: number, value2: number, eps: number = 1e-7) {
	return (
		value1 > value2 + eps ? 1
		: value1 < value2 - eps ? -1
		: 0
	)
}

export function interpolate(a: SVG.Point, b: SVG.Point, t: number) {
	return a.add(b.sub(a).mul(t))
}

export function closestBasicDirection(direction: SVG.Point): DirectionInfo {
	return basicDirections
		.map((val) => {
			return { dirInfo: val, distsq: val.direction.distanceSquared(direction) }
		})
		.reduce(
			(prev, current) => {
				if (current.distsq < prev.distsq) {
					return current
				} else {
					return prev
				}
			},
			{ dirInfo: { key: "", name: "", direction: new SVG.Point() }, distsq: Number.MAX_VALUE }
		).dirInfo
}

/**
 * Clamps a value between a minimum and maximum value.
 * @param value The value to clamp
 * @param min The minimum value
 * @param max The maximum value
 */
export function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value))
}

export function memorySizeOf(obj) {
	var bytes = 0

	function sizeOf(obj) {
		if (obj !== null && obj !== undefined) {
			switch (typeof obj) {
				case "number":
					bytes += 8
					break
				case "string":
					bytes += obj.length * 2
					break
				case "boolean":
					bytes += 4
					break
				case "object":
					var objClass = Object.prototype.toString.call(obj).slice(8, -1)
					if (objClass === "Object" || objClass === "Array") {
						for (var key in obj) {
							if (!obj.hasOwnProperty(key)) continue
							sizeOf(obj[key])
						}
					} else bytes += obj.toString().length * 2
					break
			}
		}
		return bytes
	}
	return sizeOf(obj)
}

export function bboxFromPoints(points: SVG.Point[]): SVG.Box {
	let minX = Number.MAX_VALUE
	let maxX = -Number.MAX_VALUE
	let minY = Number.MAX_VALUE
	let maxY = -Number.MAX_VALUE
	for (const point of points) {
		if (point.x < minX) minX = point.x
		if (point.y < minY) minY = point.y
		if (point.x > maxX) maxX = point.x
		if (point.y > maxY) maxY = point.y
	}
	return new SVG.Box(minX, minY, maxX - minX, maxY - minY)
}
