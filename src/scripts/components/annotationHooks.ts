import type { CircuitComponent } from "./circuitComponent"

export type AnnotationRole = "label" | "value"

export type AnnotationApi = {
	strip(): void
	follow(): void
	write(save: object, includeLayout?: boolean): void
	read(save: object): void
	setText(role: AnnotationRole, text: string, generated?: boolean): void
	suspendLabel(): void
	detach(role: AnnotationRole): void
}

let installer: ((host: CircuitComponent) => void) | null = null

export function setAnnotationInstaller(fn: (host: CircuitComponent) => void) {
	installer = fn
}

export function installAnnotations(host: CircuitComponent) {
	installer?.(host)
}

export function stripAnnotations(host: CircuitComponent) {
	host.annotations?.strip()
	host.annotations = undefined
}

export function writeAnnotations(host: CircuitComponent, save: object) {
	host.annotations?.write(save)
}

export function readAnnotations(host: CircuitComponent, save: object) {
	host.annotations?.read(save)
}

export function showAnnotationLeader(host: CircuitComponent & { showLeader?: () => void }) {
	host.showLeader?.()
}

export function hideAnnotationLeader(host: CircuitComponent & { hideLeader?: () => void }) {
	host.hideLeader?.()
}
