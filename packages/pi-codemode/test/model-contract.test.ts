import codemode from "#src/index";
import { Fixtures } from "#test/fixtures";
import { Harness } from "#test/harness";
import { InMemoryCredentialStore, InMemoryModelsStore } from "@earendil-works/pi-ai";
import {
	createCodemodeExtension,
	type ExtensionFactory,
	ModelRegistry,
	ModelRuntime,
} from "@earendil-works/pi-coding-agent";
import { expect, test } from "vitest";

const PROVIDER = "offline-contract";
const API_KEY = "fixture-key";
const BASE_URL = "https://offline.invalid";
const CLASSIFIER = "contract-classifier";
const PAINTER = "contract-images";
const base = {
	provider: PROVIDER,
	baseUrl: BASE_URL,
	headers: { "X-Private": "fixture-header" },
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
};
const usage = { ...base.cost, totalTokens: 3, input: 2, output: 1, cost: { ...base.cost, total: 0 } };

async function offlineRegistry() {
	const runtime = await ModelRuntime.create({
		credentials: new InMemoryCredentialStore(),
		modelsStore: new InMemoryModelsStore(),
		// A null path disables Pi's user models.json.
		// eslint-disable-next-line unicorn/no-null
		modelsPath: null,
		allowModelNetwork: false,
		refreshOnCreate: false,
	});
	const requests: unknown[] = [];
	runtime.registerProvider(PROVIDER, {
		apiKey: API_KEY,
		models: [
			{
				...base,
				type: "classifier",
				id: "judge",
				name: "Judge",
				api: CLASSIFIER,
				input: ["text"],
				contextWindow: 1000,
			},
			{ ...base, type: "image", id: "painter", name: "Painter", api: PAINTER, input: ["text"], output: ["image"] },
		],
		classifiers: {
			[CLASSIFIER]: {
				async classify(model, context, options) {
					requests.push({ id: model.id, baseUrl: model.baseUrl, apiKey: options?.apiKey, state: context.state });
					return {
						api: model.api,
						provider: model.provider,
						model: model.id,
						timestamp: 0,
						stopReason: "stop",
						answers: { approved: { type: "bool", probability: 1 } },
						usage,
					};
				},
			},
		},
		images: {
			[PAINTER]: {
				async generateImages(model, context, options) {
					requests.push({ id: model.id, apiKey: options?.apiKey, input: context.input, size: options?.size });
					return {
						api: model.api,
						provider: model.provider,
						model: model.id,
						timestamp: 0,
						stopReason: "stop",
						output: [Fixtures.png],
						usage,
					};
				},
			},
		},
	});
	return { registry: new ModelRegistry(runtime), requests };
}

// Capture model results without comparing tool-result formatting or image rendering.
const SCRIPT = `
	const [judge] = await models.getAvailableOfType("classifier", "${PROVIDER}");
	const painter = await models.getModelOfType("image", "${PROVIDER}", "painter");
	const answer = await models.classify({ ...judge, baseUrl: "https://ignored.invalid" }, {
		state: { message: "ready" }, questions: {
			approved: { type: "bool", instructions: "Approved?", criteria: { true: "yes", false: "no" } }
		}
	});
	const drawing = await models.generateImages(painter, { input: [{ type: "text", text: "draw" }] }, { size: "1K" });
	store("contract", {
		privateHeaders: "headers" in judge, answer: answer.answers.approved, image: drawing.output[0],
		stops: [answer.stopReason, drawing.stopReason]
	});
`;

const implementations: { implementation: string; factory: ExtensionFactory }[] = [
	{ implementation: "custom", factory: codemode },
	{ implementation: "Pi", factory: createCodemodeExtension() },
];

test.each(implementations)(
	"$implementation codemode resolves and dispatches model calls through Pi's registry",
	async ({ factory }) => {
		expect.hasAssertions();

		// Arrange
		const { registry, requests } = await offlineRegistry();
		const harness = Harness.create();

		// Act
		const result = await harness.runExtension(factory, registry, SCRIPT);

		// Assert
		expect(requests).toStrictEqual([
			{ id: "judge", baseUrl: BASE_URL, apiKey: API_KEY, state: { message: "ready" } },
			{ id: "painter", apiKey: API_KEY, input: [{ type: "text", text: "draw" }], size: "1K" },
		]);
		expect(result.usage).toMatchObject({ input: 4, output: 2, totalTokens: 6 });
		expect(harness.sessionManager.getBranch()).toContainEqual(expect.objectContaining({
			data: {
				set: {
					contract: {
						privateHeaders: false,
						answer: { type: "bool", probability: 1 },
						image: Fixtures.png,
						stops: ["stop", "stop"],
					},
				},
				delete: [],
			},
		}));
	},
);
