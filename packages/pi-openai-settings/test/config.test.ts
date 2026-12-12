/* eslint-disable unicorn/no-null -- Null is a supported configuration value. */
import { ConfigFixture } from "#shared-test/config-fixture";
import { OpenAISettingsConfig } from "#src/config";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { readFile, writeFile } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";

vi.mock(import("@earendil-works/pi-coding-agent"), () => ({ getAgentDir: vi.fn<typeof getAgentDir>() }));

const fixture = ConfigFixture.use("pi-openai-settings.jsonc");

afterEach(() => {
	vi.unstubAllEnvs();
});

test("defaults to enabled with unchanged values and disabled feature commands", async () => {
	expect.hasAssertions();
	// Arrange: no global config exists.

	// Act
	const config = await OpenAISettingsConfig.read({});

	// Assert
	expect(config).toStrictEqual({
		enabled: true,
		verbosity: { value: null, command: false },
		reasoningSummary: { value: null, command: false },
		serviceTier: { value: null, command: false },
	});
	expect(getAgentDir).toHaveBeenCalledExactlyOnceWith();
});

test("reads the shipped JSONC example from the global agent directory", async () => {
	expect.hasAssertions();

	// Arrange
	await writeFile(
		fixture.path,
		await readFile(new URL("../pi-openai-settings.example.jsonc", import.meta.url), "utf8"),
	);

	// Act
	const config = await OpenAISettingsConfig.read({ PI_OPENAI_SETTINGS: "" });

	// Assert
	expect(config).toStrictEqual({
		enabled: true,
		verbosity: { value: "low", command: true },
		reasoningSummary: { value: "none", command: true },
		serviceTier: { value: "priority", command: true },
	});
});

test("fills partial features and preserves the disabled master switch", async () => {
	expect.hasAssertions();

	// Arrange
	await writeFile(
		fixture.path,
		JSON.stringify({ enabled: false, verbosity: { command: true }, webSearch: { value: false } }),
	);

	// Act
	const config = await OpenAISettingsConfig.read({});

	// Assert
	expect(config).toMatchObject({ enabled: false });
	expect(config.verbosity).toStrictEqual({ value: null, command: true });
	expect(config).not.toHaveProperty("webSearch");
});

test("environment overrides file values without changing command permissions", async () => {
	expect.hasAssertions();

	// Arrange
	await writeFile(fixture.path, JSON.stringify({ enabled: false, verbosity: { value: "high", command: true } }));

	// Act
	const config = await OpenAISettingsConfig.read({
		PI_OPENAI_SETTINGS:
			" readConfig=true, enabled = true,verbosity=low,reasoningSummary=detailed,serviceTier=ultrafast",
	});

	// Assert
	expect(config).toStrictEqual({
		enabled: true,
		verbosity: { value: "low", command: true },
		reasoningSummary: { value: "detailed", command: false },
		serviceTier: { value: "ultrafast", command: false },
	});
});

test("explicit null environment values override configured settings", async () => {
	expect.hasAssertions();

	// Arrange
	await writeFile(
		fixture.path,
		await readFile(new URL("../pi-openai-settings.example.jsonc", import.meta.url), "utf8"),
	);

	// Act
	const config = await OpenAISettingsConfig.read({
		PI_OPENAI_SETTINGS: "verbosity=null,reasoningSummary=null,serviceTier=null",
	});

	// Assert
	for (const feature of [config.verbosity, config.reasoningSummary, config.serviceTier]) {
		expect(feature).toMatchObject({ value: null, command: true });
	}
});

test("readConfig=false skips even malformed global config while applying environment", async () => {
	expect.hasAssertions();

	// Arrange
	await writeFile(fixture.path, "invalid json");

	// Act
	const config = await OpenAISettingsConfig.read({ PI_OPENAI_SETTINGS: "readConfig=false,enabled=false" });

	// Assert
	expect(getAgentDir).not.toHaveBeenCalled();
	expect(config).toMatchObject({ enabled: false });
});

test("reads process environment by default", async () => {
	expect.hasAssertions();

	// Arrange
	vi.stubEnv("PI_OPENAI_SETTINGS", "readConfig=false,enabled=false");

	// Act
	const config = await OpenAISettingsConfig.read();

	// Assert
	expect(config).toMatchObject({ enabled: false });
});

test.each([
	"readConfig=null",
	"enabled=1",
	"verbosity=verbose",
	"reasoningSummary=false",
	"serviceTier=auto",
	"verbosity=",
	"unknown=true",
	"enabled=true,enabled=false",
	"enabled",
	"enabled=true,",
	"=true",
	"enabled=true=false",
])("rejects invalid environment settings %s", async (settings) => {
	expect.hasAssertions();

	// Arrange
	const env = { PI_OPENAI_SETTINGS: settings };

	// Act
	function read(): Promise<OpenAISettingsConfig> {
		return OpenAISettingsConfig.read(env);
	}

	// Assert
	await expect(read()).rejects.toThrow("Invalid PI_OPENAI_SETTINGS:");
});

test.each([
	{ enabled: null },
	{ verbosity: null },
	{ verbosity: { value: "auto" } },
	{ reasoningSummary: { value: false } },
	{ serviceTier: { value: "flex" } },
	[],
	null,
])("rejects invalid config %j", async (value) => {
	expect.hasAssertions();

	// Arrange
	await writeFile(fixture.path, JSON.stringify(value));

	// Act
	const { read } = OpenAISettingsConfig;

	// Assert
	await expect(read()).rejects.toThrow(`Invalid config ${fixture.path}:`);
});

test("reports malformed JSONC", async () => {
	expect.hasAssertions();

	// Arrange
	await writeFile(fixture.path, '{"enabled":');

	// Act
	const { read } = OpenAISettingsConfig;

	// Assert
	await expect(read()).rejects.toThrow(`Invalid JSONC in ${fixture.path}:`);
});
