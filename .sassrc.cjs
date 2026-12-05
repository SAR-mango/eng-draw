// Bootstrap 5 still requires Sass's global @import API. Keep its compatibility
// deprecations quiet until Bootstrap migrates, while reporting other warnings.
module.exports = {
	silenceDeprecations: ["import"],
	logger: {
		warn(message, options) {
			if (options.deprecation && options.span?.url?.pathname.includes("/node_modules/bootstrap/")) return
			if (message.includes("repetitive deprecation warnings omitted")) return
			console.warn(options.span ? `${options.span.url}:${options.span.start.line + 1}: ${message}` : message)
		},
	},
}
