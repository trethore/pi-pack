import type { CodemodeTool } from "@earendil-works/pi-codemode";
import {
	codemodeSection,
	discover,
	DISCOVERY_GLOBALS,
	type DiscoveryCatalog,
} from "@earendil-works/pi-codemode/discovery";
import dedent from "dedent";

const EMPTY = 0;
const NAMES_ONLY = 0;
const API = "api";
const OVERVIEW = dedent`
	Look up tools and namespaces by name, or search by task. Batch requests in one call:
	return await api("read", { query: "search files" })
	Search accepts optional namespace and limit fields.
	Sandbox topics: tools, output, image, store, options, models, models.classify, models.generateImages.
	For a tool or namespace sharing a topic name, use await describeTool(name) or await describeNamespace(name).
`;
const TOOLS = dedent`
	await tools.<name>(args) returns a structured value or text. Failures without a structured result throw.
	Check exit_code on bash results and isError on MCP results.
	ALL_TOOLS lists names and declarations. Use await searchTools(query, { namespace?, limit? }) for ranked matches.
`;
const OUTPUT = dedent`
	return value, text(value) and console.log(...values) format JavaScript values automatically.
	Top-level multiline strings print verbatim. Single-line strings stay quoted. exit() ends execution.
`;
const IMAGE = dedent`
	image(block) displays an image block with type, data and mimeType, or a base64 data URL.
	For a local image use image(await tools.read({ path })). Remote URLs are not supported.
`;
const STORE = dedent`
	store(key, value) saves a JSON value under a string key. load(key) reads it or returns undefined.
	Use store(key, undefined) to delete it. Writes persist on this session branch only after success.
`;
const OPTIONS = dedent`
	Optional first line: // @options: {"max_output_tokens": 2000, "timeout_ms": 30000}
	Use either or both fields. max_output_tokens is a non-negative estimate for text output.
	timeout_ms is a positive integer in milliseconds.
`;
const CATALOG = dedent`
	await models.getAvailableOfType(type, provider?) lists available models.
	await models.getModelsOfType(type, provider?) and await models.getModelOfType(type, provider, id) query the catalog.
	Types: "classifier", "image", "chat". Chat models are listed only. Pass a model or { provider, id } to run it.
`;
const CLASSIFY = dedent`
	await models.classify(model, { state, images?, questions }) returns result.answers keyed by question ID.
	state is a JSON object. images is an array of image blocks. Each question has type, instructions and criteria.
	choice maps labels to meanings, score lists levels lowest first, bool maps true and false to meanings.
	Check result.stopReason and result.errorMessage before reading result.answers.
`;
const GENERATE = dedent`
	await models.generateImages(model, { input: [{ type: "text", text: prompt }, ...imageBlocks] }, { aspectRatio?, size? }).
	Check result.stopReason and result.errorMessage. Call image(block) for each image block in result.output.
`;
const MODELS = [CATALOG, CLASSIFY, GENERATE].join("\n\n");
const topics: ReadonlyMap<unknown, string> = new Map([
	[API, OVERVIEW],
	["tools", TOOLS],
	["ALL_TOOLS", TOOLS],
	["searchTools", TOOLS],
	["describeTool", OVERVIEW],
	["describeNamespace", OVERVIEW],
	["output", OUTPUT],
	["text", OUTPUT],
	["console", OUTPUT],
	["console.log", OUTPUT],
	["return", OUTPUT],
	["exit", OUTPUT],
	["image", IMAGE],
	["store", STORE],
	["load", STORE],
	["options", OPTIONS],
	["models", MODELS],
	["models.classify", CLASSIFY],
	["models.generateImages", GENERATE],
	["models.getAvailableOfType", CATALOG],
	["models.getModelsOfType", CATALOG],
	["models.getModelOfType", CATALOG],
]);

function splitTopics(args: readonly unknown[]) {
	const lookups: unknown[] = [];
	const pages = new Set<string>();
	for (const arg of args.flat()) {
		const page = topics.get(arg);
		if (page !== undefined) {
			pages.add(page);
		} else {
			lookups.push(arg);
		}
	}
	return { lookups, pages };
}

function api(catalog: DiscoveryCatalog, args: readonly unknown[]) {
	if (args.length === EMPTY) {
		return [OVERVIEW, codemodeSection(catalog, NAMES_ONLY)].filter(Boolean).join("\n\n");
	}
	// Keep Pi lookups in one batch so it can share type declarations across signatures.
	const { lookups, pages } = splitTopics(args);
	if (pages.size === EMPTY) {
		return discover(catalog, API, args);
	}
	const results = [...pages];
	if (lookups.length > EMPTY) {
		results.push(String(discover(catalog, API, lookups)));
	}
	return results.join("\n\n");
}

export const Discovery = {
	bind(catalog: DiscoveryCatalog): CodemodeTool[] {
		return DISCOVERY_GLOBALS.map((name) => ({
			name,
			spread: true,
			execute(args) {
				if (!Array.isArray(args)) {
					throw new Error("Expected discovery arguments");
				}
				if (name === API) {
					return api(catalog, args);
				}
				return discover(catalog, name, args);
			},
		}));
	},
};
