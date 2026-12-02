/* eslint-disable unicorn/no-null -- Null explicitly leaves provider settings unchanged. */
import { configFilename, SettingName } from "#src/constants";
import { SettingsFile } from "#src/settings-file";
import { ConfigScope, readConfig } from "@pi-pack/config";
import { z } from "zod";

const ENVIRONMENT_NAME = "PI_OPENAI_SETTINGS";

const InputLiteral = {
	True: "true",
	False: "false",
	Null: "null",
} as const;

const Verbosity = { Low: "low", Medium: "medium", High: "high" } as const;
const ReasoningSummary = Object.freeze(
	{
		Concise: "concise",
		Auto: "auto",
		Detailed: "detailed",
		None: "none",
	} as const,
);
const ServiceTier = {
	Default: "default",
	Priority: "priority",
	Ultrafast: "ultrafast",
} as const;

const Feature = {
	override<Value>(feature: { value: Value }, value: Value | undefined): void {
		if (value !== undefined) {
			feature.value = value;
		}
	},
	schema<Value extends z.ZodType>(value: Value) {
		return z.object({ value: value.nullable().default(null), command: z.boolean().default(false) }).prefault({});
	},
};

const schema = z.object({
	enabled: z.boolean().default(true),
	verbosity: Feature.schema(z.enum(Verbosity)),
	reasoningSummary: Feature.schema(z.enum(ReasoningSummary)),
	serviceTier: Feature.schema(z.enum(ServiceTier)),
});

type OpenAISettingsConfig = z.infer<typeof schema>;

const SettingValue = {
	enabled(raw: string): boolean {
		const enabled = z.boolean().safeParse(SettingValue.parse(raw));
		if (!enabled.success) {
			throw new Error(`Invalid ${SettingName.Enabled}: expected ${InputLiteral.True} or ${InputLiteral.False}.`);
		}
		return enabled.data;
	},
	parse(raw: string): unknown {
		switch (raw) {
			case InputLiteral.True: {
				return true;
			}
			case InputLiteral.False: {
				return false;
			}
			case InputLiteral.Null: {
				return null;
			}
			default: {
				return raw;
			}
		}
	},
};

const environmentSchema = z.strictObject({
	readConfig: z.boolean().optional(),
	enabled: z.boolean().optional(),
	verbosity: z.enum(Verbosity).nullable().optional(),
	reasoningSummary: z.enum(ReasoningSummary).nullable().optional(),
	serviceTier: z.enum(ServiceTier).nullable().optional(),
});

const Environment = {
	addEntry(entries: Map<string, unknown>, entry: string): void {
		const [key = "", value = "", extra] = entry.split("=").map((part) => part.trim());
		const malformed = key === "" || value === "" || extra !== undefined;
		if (malformed) {
			throw new Error(`Invalid ${ENVIRONMENT_NAME}: expected key=value, got "${entry}".`);
		}
		if (!Object.hasOwn(environmentSchema.shape, key)) {
			throw new Error(`Invalid ${ENVIRONMENT_NAME}: unknown key "${key}".`);
		}
		if (entries.has(key)) {
			throw new Error(`Invalid ${ENVIRONMENT_NAME}: duplicate key "${key}".`);
		}
		entries.set(key, SettingValue.parse(value));
	},
	read(raw = ""): z.infer<typeof environmentSchema> {
		const entries = new Map<string, unknown>();
		if (raw.trim() === "") {
			return {};
		}
		for (const entry of raw.split(",")) {
			Environment.addEntry(entries, entry);
		}
		const result = environmentSchema.safeParse(Object.fromEntries(entries));
		if (!result.success) {
			throw new Error(`Invalid ${ENVIRONMENT_NAME}: ${z.prettifyError(result.error)}`);
		}
		return result.data;
	},
};

const OpenAISettingsConfig = {
	commandValues(config: OpenAISettingsConfig): Map<string, string[]> {
		const booleans = [InputLiteral.True, InputLiteral.False];
		const values = new Map<string, string[]>([[SettingName.Enabled, booleans]]);
		const features = [
			[SettingName.Verbosity, config.verbosity, Object.values(Verbosity)],
			[SettingName.ReasoningSummary, config.reasoningSummary, Object.values(ReasoningSummary)],
			[SettingName.ServiceTier, config.serviceTier, Object.values(ServiceTier)],
		] as const;
		for (const [name, feature, options] of features) {
			if (feature.command) {
				values.set(name, [...options, InputLiteral.Null]);
			}
		}
		return values;
	},
	feature(config: OpenAISettingsConfig, name: string) {
		const [, feature] = Object.entries(config).find(([key]) => key === name) ?? [];
		const isFeature = feature !== undefined && typeof feature !== "boolean";
		if (!isFeature) {
			throw new Error(`Unknown setting: ${name}.`);
		}
		if (!feature.command) {
			throw new Error(`The ${name} command is disabled in the global config.`);
		}
		return feature;
	},
	defaults(): OpenAISettingsConfig {
		return schema.parse({});
	},
	async read(this: void, env: NodeJS.ProcessEnv = process.env): Promise<OpenAISettingsConfig> {
		const overrides = Environment.read(env[ENVIRONMENT_NAME]);
		let config = OpenAISettingsConfig.defaults();
		if (overrides.readConfig !== false) {
			config = await readConfig(configFilename, { scope: ConfigScope.Global }, schema) ?? config;
		}
		config.enabled = overrides.enabled ?? config.enabled;
		Feature.override(config.verbosity, overrides.verbosity);
		Feature.override(config.reasoningSummary, overrides.reasoningSummary);
		Feature.override(config.serviceTier, overrides.serviceTier);
		return config;
	},
	save(this: void, name: string, raw: string): Promise<void> {
		return SettingsFile.save(name, SettingValue.parse(raw));
	},
	update(config: OpenAISettingsConfig, name: string, raw: string): OpenAISettingsConfig {
		if (name === SettingName.Enabled) {
			return { ...config, enabled: SettingValue.enabled(raw) };
		}
		const feature = OpenAISettingsConfig.feature(config, name);
		const result = schema.safeParse({ ...config, [name]: { ...feature, value: SettingValue.parse(raw) } });
		if (!result.success) {
			throw new Error(`Invalid ${name}: ${z.prettifyError(result.error)}`);
		}
		return result.data;
	},
};

export { OpenAISettingsConfig, ReasoningSummary };
