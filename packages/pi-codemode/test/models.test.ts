import { Fixtures } from "#test/fixtures";
import { Harness } from "#test/harness";
import { expect, test } from "vitest";

const MAX_ACTIVE = 4;
const LAST = -1;
const model = { provider: "local", id: "example", headers: { authorization: "secret" } };
const usage = {
	input: 1,
	output: 2,
	cacheRead: 0,
	cacheWrite: 0,
	reasoning: 1,
	totalTokens: 3,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, totalFromProvider: true },
};
const CLASSIFICATION =
	'models.classify(ref, { state: {}, questions: { rating: { type: "score", instructions: "Rate", criteria: ["low", "high"] } } })';

test("catalogs expose model references without registry headers", async () => {
	expect.hasAssertions();

	// Arrange
	const { run, modelRegistry } = Harness.create();
	modelRegistry.getModelsOfType.mockReturnValue([model]);
	modelRegistry.getModelOfType.mockReturnValue(model);
	modelRegistry.getAvailableOfType.mockResolvedValue([model]);

	// Act
	const result = await run(`
		const [known] = await models.getModelsOfType("image", "local");
		const [available] = await models.getAvailableOfType("image");
		const entry = await models.getModelOfType("image", known.provider, known.id);
		return [known, available, entry].every(m => m.id === "example" && !("headers" in m));
	`);

	// Assert
	expect(result.content).toStrictEqual([{ type: "text", text: "true" }]);
	expect(modelRegistry.getAvailableOfType).toHaveBeenCalledWith("image", undefined, {
		signal: expect.any(AbortSignal) as unknown,
	});
});

function holdModelCallsUntilLookup(modelRegistry: ReturnType<typeof Harness.create>["modelRegistry"]) {
	const dispatched = Promise.withResolvers<void>();
	const calls = { active: 0, peak: 0 };
	modelRegistry.classify.mockImplementation(async () => {
		calls.active++;
		calls.peak = Math.max(calls.peak, calls.active);
		await dispatched.promise;
		calls.active--;
		return { answers: { rating: { score: 1 } }, usage };
	});

	modelRegistry.getModelsOfType.mockImplementation(() => {
		dispatched.resolve();
		return [];
	});
	return calls;
}

test("resolves classifier references on the host and accounts for concurrent calls before a script error", async () => {
	expect.hasAssertions();

	// Arrange
	const { run, modelRegistry } = Harness.create();
	modelRegistry.getModelOfType.mockReturnValue(model);
	const calls = holdModelCallsUntilLookup(modelRegistry);

	// Act
	const result = await run(`
		const ref = { provider: "local", id: "example", baseUrl: "untrusted" };
		const pending = Array.from({length: 6}, () => ${CLASSIFICATION});
		await models.getModelsOfType("classifier");
		const results = await Promise.all(pending);
		text(results.at(-1).answers.rating.score);
		throw Error("after calls");
	`);

	// Assert
	expect(calls.peak).toBe(MAX_ACTIVE);
	expect(modelRegistry.classify).toHaveBeenCalledWith(model, expect.objectContaining({ state: {} }), {
		signal: expect.any(AbortSignal) as unknown,
	});
	expect(result).toMatchObject({
		isError: true,
		usage: { totalTokens: 18, reasoning: 6, cost: { totalFromProvider: true } },
		content: [{ text: "1" }, { text: "after calls" }],
	});
});

test("routes generated blocks through image output", async () => {
	expect.hasAssertions();

	// Arrange
	const { run, modelRegistry } = Harness.create();
	modelRegistry.getModelOfType.mockReturnValue(model);
	modelRegistry.generateImages.mockResolvedValue({ output: [Fixtures.png], stopReason: "stop" });

	// Act
	const result = await run(`
		const painter = await models.getModelOfType("image", "local", "example");
		const result = await models.generateImages(painter, { input: [{type: "text", text: "draw"}] }, {size: "1K"});
		image(result.output[0]);
	`);

	// Assert
	expect(result.content).toStrictEqual([Fixtures.png]);
	expect(modelRegistry.generateImages).toHaveBeenCalledWith(
		model,
		{ input: [{ type: "text", text: "draw" }] },
		{ size: "1K", signal: expect.any(AbortSignal) as unknown },
	);
});

test.each([
	['models.classify({provider: "local", id: "missing"}, {})', "Unknown classifier model"],
	["models.generateImages(ref, {input: []})", "Invalid image context"],
	['models.generateImages(ref, {input: [{type: "text", text: "draw"}]}, {apiKey: "bad"})', "Invalid image options"],
	["models.classify(ref, {state: {}, questions: {}})", "Invalid classifier context"],
])("rejects invalid calls before dispatch: %s", async (call, error) => {
	expect.hasAssertions();

	// Arrange
	const { run, modelRegistry } = Harness.create();
	modelRegistry.getModelOfType.mockImplementation((_type, _provider, id) => id === model.id && model);

	// Act
	const result = await run(`const ref = {provider: "local", id: "example"}; await ${call}`);

	// Assert
	expect(result).toMatchObject({ isError: true });
	expect(result.content.at(LAST)).toHaveProperty("text", expect.stringContaining(error));
	expect(modelRegistry.classify).not.toHaveBeenCalled();
	expect(modelRegistry.generateImages).not.toHaveBeenCalled();
});
