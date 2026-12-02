/**
 * New drawing orders for the Ordering buttons (Foreground, Background, Forward, Backward). Lists run from the back
 * (first, drawn first) to the front (last, drawn on top). The chosen items keep their order among themselves, and
 * so do the other items.
 */

/** The chosen items in front of all other items. */
export function toFront<T>(items: readonly T[], chosen: ReadonlySet<T>): T[] {
	return [...items.filter((item) => !chosen.has(item)), ...items.filter((item) => chosen.has(item))]
}

/** The chosen items behind all other items. */
export function toBack<T>(items: readonly T[], chosen: ReadonlySet<T>): T[] {
	return [...items.filter((item) => chosen.has(item)), ...items.filter((item) => !chosen.has(item))]
}

/**
 * Each chosen item one step toward the front: it changes places with the item just in front of it. A chosen item
 * at the front, or just behind a chosen item that cannot move, stays where it is.
 */
export function oneStepForward<T>(items: readonly T[], chosen: ReadonlySet<T>): T[] {
	const next = items.slice()
	// place of the nearest chosen item in front, after its own step
	let blocked = next.length
	for (let index = next.length - 1; index >= 0; index--) {
		if (!chosen.has(next[index])) {
			continue
		}
		if (index + 1 < blocked) {
			;[next[index], next[index + 1]] = [next[index + 1], next[index]]
			blocked = index + 1
		} else {
			blocked = index
		}
	}
	return next
}

/**
 * Each chosen item one step toward the back: it changes places with the item just behind it. A chosen item at the
 * back, or just in front of a chosen item that cannot move, stays where it is.
 */
export function oneStepBackward<T>(items: readonly T[], chosen: ReadonlySet<T>): T[] {
	const next = items.slice()
	// place of the nearest chosen item behind, after its own step
	let blocked = -1
	for (let index = 0; index < next.length; index++) {
		if (!chosen.has(next[index])) {
			continue
		}
		if (index - 1 > blocked) {
			;[next[index], next[index - 1]] = [next[index - 1], next[index]]
			blocked = index - 1
		} else {
			blocked = index
		}
	}
	return next
}
