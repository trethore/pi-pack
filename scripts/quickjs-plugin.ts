import { build } from "rolldown";
import type { Plugin } from "vite";

const QUERY = "?quickjs";
const START = 0;

// QuickJS needs a single script. Bundle imports without evaluating any sandbox code on the host.
export const quickjsPlugin: Plugin = {
	name: "quickjs-source",
	enforce: "pre",
	async resolveId(source, importer) {
		if (!source.endsWith(QUERY)) {
			return undefined;
		}
		// Resolve package imports without letting the package resolver discard the query.
		const entry = await this.resolve(source.slice(START, -QUERY.length), importer);
		if (!entry) {
			throw new Error(`Cannot resolve ${source}`);
		}
		return entry.id + QUERY;
	},
	async load(id) {
		if (!id.endsWith(QUERY)) {
			return undefined;
		}
		const { output: [chunk] } = await build({
			input: id.slice(START, -QUERY.length),
			write: false,
			output: { format: "iife", name: "quickjsModule" },
		});
		for (const file of chunk.moduleIds) {
			this.addWatchFile(file);
		}
		return `export default ${JSON.stringify(chunk.code)};`;
	},
};
