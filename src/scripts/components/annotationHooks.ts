import type { CircuitComponent } from "./circuitComponent"

export type AnnotationRole = "label" | "value"

export type AnnotationApi = {
	strip(): void
	follow(bodyChanged?: boolean): void
	resizeGate(): void
	write(save: object): void
	read(save: object): void
	readonly override: boolean | undefined
	readonly hasLayout: boolean
	readonly hasValue: boolean
	readonly manualReference: string | undefined
	configure(clearOverride: boolean, reset: boolean): void
	number(reference?: string): void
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
