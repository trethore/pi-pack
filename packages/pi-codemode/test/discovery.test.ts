import { Harness } from "#test/harness";
import { createCodemodeExtension } from "@earendil-works/pi-coding-agent";
import { expect, test } from "vitest";

const SEARCH = "mcp__docs__search";
const TEXT = "text";
const CUSTOM = "custom";

async function lookup(code: string) {
	const { run } = Harness.create();
	const result = await run(code);
	const [block] = result.content;
	const failed = result.isError === true || block?.type !== TEXT;
	if (failed) {
		throw new Error("Expected discovery to return text");
	}
	return block.text;
}

test.each(["on", "only"] as const)("the %s prompt points to help instead of embedding model schemas", (mode) => {
	expect.hasAssertions();

	// Arrange
	const { definition, loadout } = Harness.create(mode);

	// Act
	const prompt = definition.prepareLoadout?.(loadout)?.descriptions?.["codemode"];

	// Assert
	expect(prompt).toContain("await api()");
	expect(prompt).toContain('await api("models")');
	expect(prompt).not.toContain("models.classify");
});

test("api() lists sandbox topics and only callable tools and namespaces", async () => {
	expect.hasAssertions();

	// Arrange
	const code = "return await api()";

	// Act
	const overview = await lookup(code);

	// Assert
	expect(overview).toContain("models.classify");
	expect(overview).toContain("read");
	expect(overview).toContain("mcp__docs");
	expect(overview).not.toContain("unavailable");
	expect(overview).not.toContain("inactive");
});

test("tool, namespace and ranked discovery match the Pi extension", async () => {
	expect.hasAssertions();

	// Arrange
	const harness = Harness.create();
	const code = `
		store("lookup", {
			batch: await api("read", "docs", { query: "search", namespace: "docs" }),
			details: await describeTool("mcp__docs__search"),
			group: await describeNamespace("docs"),
			matches: await searchTools("search", { namespace: "docs" })
		});
	`;

	// Act
	await harness.run(code);
	await harness.runExtension(createCodemodeExtension(), code);

	// Assert
	const [custom, upstream] = harness.sessionManager.getBranch().filter((entry) => entry.type === CUSTOM);

	expect(custom?.data).toMatchObject({
		set: {
			lookup: {
				group: { instructions: "Search the manual.", tools: [SEARCH] },
				matches: [{ name: SEARCH }],
			},
		},
	});
	expect(custom?.data).toStrictEqual(upstream?.data);
});

test("batches sandbox documentation with tool lookups", async () => {
	expect.hasAssertions();

	// Arrange
	const code = 'return await api(["store", "load"], "image", "output", "options", "tools", "docs.search")';

	// Act
	const answer = await lookup(code);

	// Assert
	expect(answer).toContain("store(key, undefined)");
	expect(answer).toContain("image(await tools.read");
	expect(answer).toContain("timeout_ms");
	expect(answer).toContain("exit_code");
	expect(answer).toContain(SEARCH);
});

test("api exposes both a complete model reference and individual pages", async () => {
	expect.hasAssertions();

	// Arrange
	const overview = 'return await api("models")';
	const topic = 'return await api("models.classify")';

	// Act
	const docs = await lookup(overview);
	const page = await lookup(topic);

	// Assert
	expect(docs).toContain(page);
	expect(docs).toContain("generateImages");
	expect(docs).toContain("getAvailableOfType");
	expect(page).toContain("criteria");
	expect(page).not.toContain("generateImages");
});
