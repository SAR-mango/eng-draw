/**
 * Interface scale. At 100% browser zoom the interface has the sizes it had at 90%.
 * Matches $font-size-root (90%) and the 0.9-scaled breakpoints in styles.scss.
 */
export const uiScale = 0.9

const fallbackBreakpoints = { sm: 518, md: 691, lg: 893, xl: 1080, xxl: 1260 }

export type BreakpointName = keyof typeof fallbackBreakpoints

/** A layout breakpoint in px, as compiled into the stylesheet (--eng-breakpoint-*). */
export function breakpointPx(name: BreakpointName): number {
	const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--eng-breakpoint-${name}`))
	return Number.isFinite(value) ? value : fallbackBreakpoints[name]
}

/** True when the window is at least as wide as the breakpoint, like Bootstrap's media-breakpoint-up. */
export function atLeastBreakpoint(name: BreakpointName): boolean {
	return window.matchMedia(`(min-width: ${breakpointPx(name)}px)`).matches
}
