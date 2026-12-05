/** Pick the same initial artwork direction whichever lead was drawn first. */
export function reverseInitialArtwork(dx: number, dy: number, positiveAtTop = false): boolean {
	return (
		Math.abs(dx) >= Math.abs(dy) ? dx < 0
		: positiveAtTop ? dy < 0
		: dy > 0
	)
}
