/**
 * The About card under the title. It opens once the pointer has rested on the title for
 * the time a tooltip takes, and stays open while the pointer is on the title or the card,
 * so its links can be clicked. Keyboard focus on the title opens it at once; Escape or a press
 * outside the title and the card closes it.
 */
const ABOUT_OPEN_MS = 500
const ABOUT_CLOSE_MS = 250

export function setUpAboutCard(): void {
	const brand = document.getElementById("brand")
	const aboutCard = document.getElementById("about-card")
	const brandWrap = brand?.parentElement
	if (!brand || !aboutCard || !brandWrap) {
		return
	}
	let aboutTimer = 0

	const setAbout = (open: boolean, delay = 0) => {
		window.clearTimeout(aboutTimer)
		if (delay) {
			aboutTimer = window.setTimeout(() => {
				aboutCard.hidden = !open
			}, delay)
		} else {
			aboutCard.hidden = !open
		}
	}

	brand.addEventListener("pointerenter", () => {
		if (aboutCard.hidden) {
			setAbout(true, ABOUT_OPEN_MS)
		} else {
			window.clearTimeout(aboutTimer)
		}
	})
	brand.addEventListener("pointerdown", (event) => {
		// Touchscreens cannot hover over the title.
		if (event.pointerType === "touch") {
			event.preventDefault()
			setAbout(aboutCard.hidden)
		}
	})
	aboutCard.addEventListener("pointerenter", () => window.clearTimeout(aboutTimer))
	brandWrap.addEventListener("pointerleave", (event) => {
		// Lifting a finger fires pointerleave even when the tap opened the card.
		if (event.pointerType === "touch") return
		if (!brandWrap.contains(document.activeElement)) {
			setAbout(false, ABOUT_CLOSE_MS)
		} else {
			window.clearTimeout(aboutTimer)
		}
	})
	brandWrap.addEventListener("focusin", () => setAbout(true))
	brandWrap.addEventListener("focusout", (event) => {
		if (!brandWrap.contains(event.relatedTarget as Node | null)) {
			setAbout(false)
		}
	})
	// Presses on the canvas and on components call preventDefault, so they do not move the focus
	// away from a clicked link in the card. A press anywhere else closes the card and drops that focus.
	document.addEventListener(
		"pointerdown",
		(event) => {
			if (brandWrap.contains(event.target as Node | null)) {
				return
			}
			if (document.activeElement instanceof HTMLElement && brandWrap.contains(document.activeElement)) {
				document.activeElement.blur()
			}
			setAbout(false)
		},
		true
	)
	document.addEventListener("keydown", (event) => {
		if (event.key !== "Escape" || aboutCard.hidden) {
			return
		}
		setAbout(false)
		if (document.activeElement instanceof HTMLElement && brandWrap.contains(document.activeElement)) {
			document.activeElement.blur()
		}
	})
}
