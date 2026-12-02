import { type OpenAISettingsConfig, ReasoningSummary } from "#src/config";

const Provider = {
	OpenAI: "openai",
	Azure: "azure",
	GitHubCopilot: "github-copilot",
} as const;

const Api = {
	OpenAIResponses: "openai-responses",
	AzureOpenAIResponses: "azure-openai-responses",
} as const;

interface ResponsesPayload extends Record<string, unknown> {
	text?: unknown;
	reasoning?: unknown;
	service_tier?: unknown;
}

const ResponsesPayload = {
	isObject(value: unknown): value is ResponsesPayload {
		return typeof value === "object" && value !== null && !Array.isArray(value);
	},
	object(value: unknown): ResponsesPayload {
		if (ResponsesPayload.isObject(value)) {
			return value;
		}
		return {};
	},
	supports(model: { provider: string; api: string } | undefined): boolean {
		if (model === undefined) {
			return false;
		}
		if (model.api === Api.OpenAIResponses) {
			return model.provider === Provider.OpenAI || model.provider === Provider.GitHubCopilot;
		}
		return model.api === Api.AzureOpenAIResponses && model.provider === Provider.Azure;
	},
	apply(payload: unknown, config: OpenAISettingsConfig): unknown {
		if (!ResponsesPayload.isObject(payload)) {
			return payload;
		}
		const result = { ...payload };
		if (config.verbosity.value !== null) {
			result.text = { ...ResponsesPayload.object(payload.text), verbosity: config.verbosity.value };
		}
		ResponsesPayload.reasoning(result, config.reasoningSummary.value);
		if (config.serviceTier.value !== null) {
			result.service_tier = config.serviceTier.value;
		}
		return result;
	},
	reasoning(payload: ResponsesPayload, summary: OpenAISettingsConfig["reasoningSummary"]["value"]): void {
		if (summary === null) {
			return;
		}
		if (summary !== ReasoningSummary.None) {
			payload.reasoning = { ...ResponsesPayload.object(payload.reasoning), summary };
			return;
		}
		if (ResponsesPayload.isObject(payload.reasoning)) {
			const reasoning = { ...payload.reasoning };
			delete reasoning["summary"];
			payload.reasoning = reasoning;
		}
	},
};

export { ResponsesPayload };
