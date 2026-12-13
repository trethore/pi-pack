/* eslint-disable unicorn/no-null -- Null leaves the provider's setting unchanged. */
import type { OpenAISettingsConfig } from "#src/config";
import { SettingName } from "#src/constants";
import { fc } from "@fast-check/vitest";
import type { Arbitrary } from "fast-check";

const verbosity = fc.constantFrom("low", "medium", "high", null);
const reasoningSummary = fc.constantFrom("concise", "auto", "detailed", "none", null);
const serviceTier = fc.constantFrom("default", "priority", "ultrafast", null);

const change = fc.oneof(
	fc.tuple(fc.constant(SettingName.Enabled), fc.boolean()),
	fc.tuple(fc.constant(SettingName.Verbosity), verbosity),
	fc.tuple(fc.constant(SettingName.ReasoningSummary), reasoningSummary),
	fc.tuple(fc.constant(SettingName.ServiceTier), serviceTier),
);
export type Change = typeof change extends Arbitrary<infer Value> ? Value : never;

export const Settings = {
	config: fc.record({
		enabled: fc.boolean(),
		verbosity: fc.record({ value: verbosity, command: fc.boolean() }),
		reasoningSummary: fc.record({ value: reasoningSummary, command: fc.boolean() }),
		serviceTier: fc.record({ value: serviceTier, command: fc.boolean() }),
	}),
	change,
	updated(config: OpenAISettingsConfig, [name, value]: Change): OpenAISettingsConfig {
		const next = structuredClone(config);
		if (name === SettingName.Enabled) {
			next.enabled = value;
		} else {
			Object.assign(next[name], { value });
		}
		return next;
	},
	overrides: fc.record({ enabled: fc.boolean(), verbosity, reasoningSummary, serviceTier }, { requiredKeys: [] }),
};
