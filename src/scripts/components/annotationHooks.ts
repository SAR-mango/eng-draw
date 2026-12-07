import type { CircuitComponent } from "./circuitComponent"

export type AnnotationRole = "label" | "value"

type Host = CircuitComponent & {
	_annotation?: {
		strip: () => void
		shift: (dx: number, dy: number) => void
		write: (save: object) => void
		read: (save: object) => void
		showLeader?: () => void
		hideLeader?: () => void
	}
	annotationRole?: AnnotationRole
}

let installer: ((host: CircuitComponent) => void) | null = null

export function setAnnotationInstaller(fn: (host: CircuitComponent) => void) {
	installer = fn
}

export function installAnnotations(host: CircuitComponent) {
	const name = host.constructor.name
	if (name === "GroupComponent" || name === "AnnotationText" || name === "ScissorsComponent") return
	installer?.(host)
}

export function stripAnnotations(host: Host) {
	host._annotation?.strip()
	host._annotation = undefined
}

export function shiftAnnotations(host: Host, dx: number, dy: number) {
	if (!dx && !dy) return
	host._annotation?.shift(dx, dy)
}

export function writeAnnotations(host: Host, save: object) {
	host._annotation?.write(save)
}

export function readAnnotations(host: Host, save: object) {
	host._annotation?.read(save)
}

export function showAnnotationLeader(host: Host) {
	host._annotation?.showLeader?.()
}

export function hideAnnotationLeader(host: Host) {
	host._annotation?.hideLeader?.()
}
