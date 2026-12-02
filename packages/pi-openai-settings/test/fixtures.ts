import { OpenAISettingsConfig } from "#src/config";

const TestCommand = {
	Enable: "enabled true",
	Disable: "enabled false",
	PriorityTier: "serviceTier priority",
	HighVerbosity: "verbosity high",
} as const;

const Fixtures = {
	async config(settings = ""): Promise<OpenAISettingsConfig> {
		const config = await OpenAISettingsConfig.read({
			PI_OPENAI_SETTINGS: ["readConfig=false", settings].filter(Boolean).join(","),
		});
		for (const feature of Object.values(config)) {
			if (typeof feature !== "boolean") {
				feature.command = true;
			}
		}
		return config;
	},
	model: { provider: "openai", api: "openai-responses" },
};

export { Fixtures, TestCommand };
