// Use Parcel's filesystem cache so builds also work where LMDB is unavailable.
const path = require("node:path")
const { Parcel } = require("@parcel/core")
const { FSCache } = require("@parcel/cache")
const { NodeFS } = require("@parcel/fs")

async function build() {
	const root = path.resolve(__dirname, "..")
	const bundler = new Parcel({
		entries: path.join(root, "src/pages/index.html"),
		defaultConfig: require.resolve("@parcel/config-default"),
		mode: "production",
		// eng-draw removes dist before each build, so Parcel must emit every bundle again.
		shouldDisableCache: true,
		cache: new FSCache(new NodeFS(), path.join(root, ".cache/parcel")),
		defaultTargetOptions: { publicUrl: "./", sourceMaps: false },
	})
	try {
		const { bundleGraph } = await bundler.run()
		console.log(`Built ${bundleGraph.getBundles().length} bundles into dist/.`)
	} catch (error) {
		console.error(error.diagnostics ?? error)
		process.exitCode = 1
	}
}
build()
