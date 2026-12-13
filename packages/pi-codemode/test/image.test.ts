import { Fixtures } from "#test/fixtures";
import { Harness } from "#test/harness";
import { fc, it } from "@fast-check/vitest";
import { expect, test } from "vitest";

const { png } = Fixtures;
const imageCall = `image("data:image/png;base64,${png.data}");`;

test("shows a structured read result as an image in only mode", async () => {
	expect.hasAssertions();

	// Arrange
	const { run, executeTool } = Harness.create("only");
	executeTool.mockResolvedValue({
		toolCall: { type: "toolCall", name: "read", id: "child", arguments: {} },
		isError: false,
		result: { details: {}, content: [png], structuredContent: { ...png, note: "screenshot" } },
	});

	// Act
	const result = await run('image(await tools.read({ path: "shot.png" }));');

	// Assert
	expect(result.content).toStrictEqual([png]);
});

const CHARS_PER_TOKEN = 4;
const START = 0;

it.prop([fc.stringMatching(/^[a-z]{0,40}$/u), fc.integer({ min: 1, max: 10 })], { numRuns: 10 })(
	"truncates text across images without dropping or reordering images",
	async (first, extraTokens) => {
		expect.hasAssertions();

		// Arrange: make the first block fit, then exceed the remaining budget in the second.
		const { run } = Harness.create();
		const prefix = JSON.stringify(first);
		const tokens = Math.ceil(prefix.length / CHARS_PER_TOKEN) + extraTokens;
		const limit = tokens * CHARS_PER_TOKEN;
		const second = JSON.stringify("x".repeat(limit));
		const code =
			`// @options: {"max_output_tokens": ${tokens}}\ntext(${prefix}); ${imageCall} text(${second}); ${imageCall} text("after");`;

		// Act
		const result = await run(code);

		// Assert
		expect(result.content).toStrictEqual([
			{ type: "text", text: prefix },
			png,
			{ type: "text", text: `${second.slice(START, limit - prefix.length)}\n[output truncated]` },
			png,
		]);
	},
);

test("keeps an emitted image before a later script error", async () => {
	expect.hasAssertions();

	// Arrange
	const { run } = Harness.create();

	// Act
	const result = await run(`${imageCall} throw Error("stop");`);

	// Assert
	expect(result).toMatchObject({ isError: true, content: [png, { type: "text", text: "stop" }] });
});

test("returns text instead of persisting an undecodable image", async () => {
	expect.hasAssertions();

	// Arrange
	const { run } = Harness.create();
	const signatureOnly = "data:image/png;base64,iVBORw0KGgo=";

	// Act
	const result = await run(`text("before"); store("seen", true); image("${signatureOnly}");`);
	const saved = await run('return typeof load("seen");');

	// Assert
	expect(result).toMatchObject({ isError: true });
	expect(result.content).toStrictEqual([
		{ type: "text", text: '"before"' },
		{ type: "text", text: "Cannot decode or resize image. For a local file, use image(await tools.read({ path }))." },
	]);
	expect(saved.content).toStrictEqual([{ type: "text", text: '"undefined"' }]);
});
