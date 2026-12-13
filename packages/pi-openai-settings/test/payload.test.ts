/* eslint-disable unicorn/no-null -- Null is part of the payload and setting contracts. */
import { OpenAISettingsConfig, ReasoningSummary } from "#src/config";
import { ResponsesPayload } from "#src/payload";
import { Settings } from "#test/arbitraries";
import { Fixtures } from "#test/fixtures";
import { fc, it } from "@fast-check/vitest";
import { expect, test } from "vitest";

test.each([
	["openai", Fixtures.model.api, true],
	["github-copilot", Fixtures.model.api, true],
	["azure", "azure-openai-responses", true],
	["openai", "openai-completions", false],
	["azure", Fixtures.model.api, false],
	["github-copilot", "azure-openai-responses", false],
	["openai-codex", "openai-codex-responses", false],
	["custom", Fixtures.model.api, false],
])("checks the exact provider/API pair %s/%s", (provider, api, expected) => {
	expect.hasAssertions();

	// Arrange
	const model = { provider, api };

	// Act
	const supported = ResponsesPayload.supports(model);

	// Assert
	expect(supported).toBe(expected);
});

test("does not support a missing model", () => {
	expect.hasAssertions();

	// Arrange
	const model = undefined;

	// Act
	const supported = ResponsesPayload.supports(model);

	// Assert
	// eslint-disable-next-line vitest/prefer-to-be-falsy
	expect(supported).toBe(false);
});

const json = fc.jsonValue({ maxDepth: 2 });
const nonObjects = fc.oneof(
	fc.constant(undefined),
	fc.constant(null),
	fc.string(),
	fc.boolean(),
	fc.integer(),
	fc.array(json),
);

it.prop([nonObjects, Settings.config])(
	"ignores non-object payloads",
	(payload, config) => {
		expect.hasAssertions();
		// Arrange: generated payload cannot carry response settings.

		// Act
		const result = ResponsesPayload.apply(payload, config);

		// Assert
		expect(result).toBe(payload);
	},
);

// Normalize generated null-prototype records to the plain objects used by JSON requests.
const payloads = fc.record({
	text: fc.record({ format: json, verbosity: json }),
	reasoning: fc.record({ effort: json, summary: json }),
	service_tier: json,
	tools: json,
	input: json,
}).map((payload) => structuredClone(payload));

it.prop([payloads, Settings.config])(
	"overrides are idempotent and change only configured fields, never the input",
	(payload, config) => {
		expect.hasAssertions();

		// Arrange
		const original = structuredClone(payload);
		const summary = config.reasoningSummary.value ?? original.reasoning.summary;
		const reasoning = { effort: original.reasoning.effort, summary };
		if (config.reasoningSummary.value === ReasoningSummary.None) {
			Reflect.deleteProperty(reasoning, "summary");
		}

		// Act
		const result = ResponsesPayload.apply(payload, config);

		// Assert
		expect(result).toStrictEqual({
			...original,
			text: { ...original.text, verbosity: config.verbosity.value ?? original.text.verbosity },
			reasoning,
			service_tier: config.serviceTier.value ?? original.service_tier,
		});
		expect(payload).toStrictEqual(original);
		expect(ResponsesPayload.apply(result, config)).toStrictEqual(result);
	},
);

const partial = fc.record({ text: json, reasoning: json, service_tier: json }, { requiredKeys: [] }).map((payload) =>
	structuredClone(payload)
);

it.prop([partial])("null settings leave even missing or malformed fields untouched", (payload) => {
	expect.hasAssertions();

	// Arrange
	const original = structuredClone(payload);
	const config = OpenAISettingsConfig.defaults();

	// Act
	const result = ResponsesPayload.apply(payload, config);

	// Assert
	expect(result).toStrictEqual(original);
});

test.each([{}, { reasoning: null }])("none does not create reasoning in %j", async (payload) => {
	expect.hasAssertions();

	// Arrange
	const config = await Fixtures.config("reasoningSummary=none");
	const original = structuredClone(payload);

	// Act
	const result = ResponsesPayload.apply(payload, config);

	// Assert
	expect(result).toStrictEqual(original);
});

test.each([{}, { text: null, reasoning: [] }])("creates missing nested objects for %j", async (payload) => {
	expect.hasAssertions();

	// Arrange
	const config = await Fixtures.config("verbosity=medium,reasoningSummary=detailed,serviceTier=ultrafast");

	// Act
	const result = ResponsesPayload.apply(payload, config);

	// Assert
	expect(result).toStrictEqual({
		text: { verbosity: "medium" },
		reasoning: { summary: "detailed" },
		service_tier: "ultrafast",
	});
});
