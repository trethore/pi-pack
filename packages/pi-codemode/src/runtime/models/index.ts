import { ModelInput } from "#src/runtime/models/input";
import type { AnyModel, ModelTypeMap, Usage } from "@earendil-works/pi-ai";
import type { CodemodeTool } from "@earendil-works/pi-codemode";
import type { ExtensionToolContext } from "@earendil-works/pi-coding-agent";

type Registry = ExtensionToolContext["modelRegistry"];
type Call = (args: readonly unknown[], signal: AbortSignal) => unknown;
const NO_SLOTS = 0;
const MAX_ACTIVE = 4;
const CLASSIFIER = "classifier";
const IMAGE = "image";

function global(name: string, call: Call): CodemodeTool {
	return {
		name: `models.${name}`,
		spread: true,
		execute(args, { signal }) {
			if (!Array.isArray(args)) {
				throw new Error("Expected model call arguments");
			}
			return call(args, signal);
		},
	};
}

function info(model: AnyModel) {
	const safe = { ...model };
	delete safe.headers;
	return safe;
}

function modelType(value: unknown) {
	return ModelInput.parse(ModelInput.type, value, "model type");
}

function provider(value: unknown) {
	if ((value ?? undefined) === undefined) {
		return undefined;
	}
	return ModelInput.parse(ModelInput.provider, value, "provider");
}

function resolve<Kind extends "classifier" | "image">(
	registry: Registry,
	type: Kind,
	ref: unknown,
): ModelTypeMap[Kind] {
	const model = ModelInput.parse(ModelInput.ref, ref, "model reference (expected provider and id)");
	const resolved = registry.getModelOfType(type, model.provider, model.id);
	if (!resolved) {
		throw new Error(`Unknown ${type} model: ${model.provider}/${model.id}`);
	}
	return resolved;
}

export const Models = {
	bind(registry: Registry, addUsage: (usage: Usage) => void): CodemodeTool[] {
		let available = MAX_ACTIVE;
		const waiters: (() => void)[] = [];
		async function acquire() {
			if (available === NO_SLOTS) {
				const slot = Promise.withResolvers<void>();
				waiters.push(slot.resolve);
				await slot.promise;
			} else {
				available--;
			}
		}
		function release() {
			const grant = waiters.shift();
			if (grant) {
				grant();
			} else {
				available++;
			}
		}
		async function run<Result extends { usage?: Usage }>(signal: AbortSignal, call: () => Promise<Result>) {
			await acquire();
			try {
				signal.throwIfAborted();
				const result = await call();
				if (result.usage) {
					addUsage(result.usage);
				}
				return result;
			} finally {
				release();
			}
		}
		return [
			global(
				"getModelsOfType",
				([type, source]) => registry.getModelsOfType(modelType(type), provider(source)).map(info),
			),
			global(
				"getAvailableOfType",
				async ([type, source], signal) => {
					const availableModels = await registry.getAvailableOfType(modelType(type), provider(source), { signal });
					return availableModels.map(info);
				},
			),
			global("getModelOfType", ([type, source, id]) => {
				const ref = ModelInput.parse(ModelInput.ref, { provider: source, id }, "provider or id");
				const model = registry.getModelOfType(modelType(type), ref.provider, ref.id);
				return model && info(model);
			}),
			global("classify", ([ref, input], signal) => {
				const model = resolve(registry, CLASSIFIER, ref);
				const context = ModelInput.parse(
					ModelInput.classification,
					input,
					"classifier context (expected state and questions)",
				);
				return run(signal, () => registry.classify(model, context, { signal }));
			}),
			global("generateImages", ([ref, input, options], signal) => {
				const model = resolve(registry, IMAGE, ref);
				const context = ModelInput.parse(ModelInput.generation, input, "image context (expected input blocks)");
				const checked = ModelInput.parse(
					ModelInput.options,
					options ?? {},
					"image options (expected size or aspectRatio)",
				);
				return run(signal, () => registry.generateImages(model, context, { ...checked, signal }));
			}),
		];
	},
};
