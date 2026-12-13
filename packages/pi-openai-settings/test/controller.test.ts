import { OpenAISettingsConfig } from "#src/config";
import { SettingName } from "#src/constants";
import { OpenAISettingsController } from "#src/controller";
import { ResponsesPayload } from "#src/payload";
import { type Change, Settings } from "#test/arbitraries";
import { Fixtures, TestCommand } from "#test/fixtures";
import { fc, it } from "@fast-check/vitest";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const serviceTierPrefix = `${SettingName.ServiceTier} `;
const verbosityPrefix = `${SettingName.Verbosity} `;

beforeEach(() => {
	vi.spyOn(OpenAISettingsConfig, "save").mockResolvedValue(undefined);
});

afterEach(() => {
	vi.restoreAllMocks();
});

test.each([
	[SettingName.Verbosity, "low", { text: { verbosity: "low" } }],
	[SettingName.ReasoningSummary, "auto", { reasoning: { summary: "auto" } }],
	[SettingName.ServiceTier, "priority", { service_tier: "priority" }],
])("command %s %s overrides startup settings", async (name, value, expected) => {
	expect.hasAssertions();

	// Arrange
	const controller = new OpenAISettingsController(await Fixtures.config());

	// Act
	const message = await controller.command(`  ${name}\t${value}  `);
	const payload = controller.apply({}, Fixtures.model);

	// Assert
	expect(message).toContain(`${name} = ${value}`);
	expect(payload).toStrictEqual(expected);
});

test("setting verbosity to null preserves the request's verbosity", async () => {
	expect.hasAssertions();

	// Arrange
	const controller = new OpenAISettingsController(await Fixtures.config("verbosity=low"));

	// Act
	await controller.command("verbosity null");
	const payload = controller.apply({ text: { verbosity: "high" } }, Fixtures.model);

	// Assert
	expect(payload).toStrictEqual({ text: { verbosity: "high" } });
});

function checkCompletion(controller: OpenAISettingsController, model: OpenAISettingsConfig, change: Change) {
	const [name, value] = change;
	const command = `${name} ${String(value)}`;
	const completions = controller.complete(`${name} `).map((item) => item.value);
	const allowed = name === SettingName.Enabled || model[name].command;

	expect(completions.includes(command)).toBe(allowed);

	return { command, allowed };
}

async function applyChange(controller: OpenAISettingsController, model: OpenAISettingsConfig, change: Change) {
	const { command, allowed } = checkCompletion(controller, model, change);
	vi.mocked(OpenAISettingsConfig.save).mockClear();

	if (!allowed) {
		await expect(controller.command(command)).rejects.toThrow("command is disabled in the global config");
		expect(OpenAISettingsConfig.save).not.toHaveBeenCalled();

		return model;
	}

	await controller.command(command);

	const [name, value] = change;

	expect(OpenAISettingsConfig.save).toHaveBeenCalledExactlyOnceWith(name, String(value));

	return Settings.updated(model, change);
}

const commands = fc.array(Settings.change, { minLength: 1, maxLength: 20, size: "medium" });

it.prop([Settings.config, commands], {
	numRuns: 50,
	examples: [[await Fixtures.config("enabled=false,verbosity=low"), [
		[SettingName.Verbosity, "high"],
		[SettingName.Enabled, true],
		[SettingName.Enabled, false],
		[SettingName.Enabled, true],
	]]],
})(
	"command permissions, completions, persistence and requests agree across setting changes",
	async (initial, changes) => {
		expect.hasAssertions();

		// Arrange
		const controller = new OpenAISettingsController(structuredClone(initial));
		let model: OpenAISettingsConfig = initial;

		for (const change of changes) {
			// Act
			// Each command must observe the previous command's applied settings.
			// eslint-disable-next-line no-await-in-loop
			model = await applyChange(controller, model, change);

			// Assert
			const payload = controller.apply({}, Fixtures.model);
			if (model.enabled) {
				expect(payload).toStrictEqual(ResponsesPayload.apply({}, model));
			} else {
				expect(payload).toBeUndefined();
			}
		}
	},
);

test("master switch works when every feature command is disabled", async () => {
	expect.hasAssertions();

	// Arrange
	const controller = new OpenAISettingsController(OpenAISettingsConfig.defaults());

	// Act
	await controller.command(TestCommand.Disable);
	await controller.command(TestCommand.Enable);

	// Assert
	await expect(controller.command("")).resolves.toContain("enabled = true");
	await expect(controller.command("")).resolves.toContain("verbosity = null (command false)");
});

test.each([
	"unknown true",
	"constructor true",
	SettingName.Verbosity,
	"verbosity low extra",
	"verbosity false",
	"reasoningSummary off",
	"serviceTier auto",
	"enabled null",
])("rejects invalid command %s without changing settings", async (command) => {
	expect.hasAssertions();

	// Arrange
	const controller = new OpenAISettingsController(await Fixtures.config());
	const before = await controller.command("");

	// Act
	function execute(): Promise<string> {
		return controller.command(command);
	}

	// Assert
	await expect(execute()).rejects.toThrow(/Unknown setting|Usage:|Invalid/u);
	await expect(controller.command("")).resolves.toBe(before);
	expect(OpenAISettingsConfig.save).not.toHaveBeenCalled();
});

test("ignores unsupported providers even with settings enabled", async () => {
	expect.hasAssertions();

	// Arrange
	const controller = new OpenAISettingsController(await Fixtures.config("verbosity=low"));

	// Act
	const result = controller.apply({}, { provider: "custom", api: "openai-responses" });

	// Assert
	expect(result).toBeUndefined();
});

test.each([
	["", ["enabled ", verbosityPrefix, "reasoningSummary ", serviceTierPrefix]],
	["  ver", [verbosityPrefix]],
	["enabled ", [TestCommand.Enable, TestCommand.Disable]],
	[verbosityPrefix, ["verbosity low", "verbosity medium", TestCommand.HighVerbosity, "verbosity null"]],
	["reasoningSummary ", [
		"reasoningSummary concise",
		"reasoningSummary auto",
		"reasoningSummary detailed",
		"reasoningSummary none",
		"reasoningSummary null",
	]],
	[serviceTierPrefix, ["serviceTier default", TestCommand.PriorityTier, "serviceTier ultrafast", "serviceTier null"]],
	["  verbosity\t h", [TestCommand.HighVerbosity]],
	["reasoningSummary n", ["reasoningSummary none", "reasoningSummary null"]],
	["unknown ", []],
	["constructor ", []],
	["enabled n", []],
	["verbosity invalid", []],
	["verbosity low extra", []],
	["verbosity low ", []],
])("completes argument prefix %j", async (prefix, expected) => {
	expect.hasAssertions();

	// Arrange
	const controller = new OpenAISettingsController(await Fixtures.config());
	const before = await controller.command("");

	// Act
	const items = controller.complete(prefix);

	// Assert
	expect(items.map((item) => item.value)).toStrictEqual(expected);
	await expect(controller.command("")).resolves.toBe(before);
	expect(OpenAISettingsConfig.save).not.toHaveBeenCalled();
});

test("completion respects feature permissions but remains available while disabled", () => {
	expect.hasAssertions();

	// Arrange
	const config = OpenAISettingsConfig.defaults();
	config.enabled = false;
	config.serviceTier.command = true;
	const controller = new OpenAISettingsController(config);

	// Act
	const completions = ["", verbosityPrefix, "serviceTier p", "enabled t"].map((prefix) => controller.complete(prefix));

	// Assert
	expect(completions).toStrictEqual([
		[{ value: "enabled ", label: SettingName.Enabled }, { value: serviceTierPrefix, label: SettingName.ServiceTier }],
		[],
		[{ value: TestCommand.PriorityTier, label: "priority" }],
		[{ value: TestCommand.Enable, label: "true" }],
	]);
});
