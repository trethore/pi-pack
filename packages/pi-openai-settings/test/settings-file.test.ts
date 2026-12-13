import { SettingsFile } from "#src/settings-file";
import { Settings } from "#test/arbitraries";
import { fc, it } from "@fast-check/vitest";
import { parse, type ParseError } from "jsonc-parser";
import { expect } from "vitest";

const COMMENT = "// keep";

it.prop({
	config: Settings.config,
	change: Settings.change,
	custom: fc.array(fc.string()),
	indent: fc.constantFrom("", " ", "\t"),
})(
	"editing JSONC preserves comments, command permissions and unrelated fields",
	({ config, change, custom, indent }) => {
		expect.hasAssertions();

		// Arrange
		const source = JSON.stringify({ ...config, custom }, undefined, indent)
			.replace(/^\{/u, `{\n${indent}${COMMENT}\n`).replace(/\}$/u, ",\n}");
		const [name, value] = change;
		const errors: ParseError[] = [];
		const expected = { ...Settings.updated(config, change), custom };

		// Act
		const edited = SettingsFile.edit(source, name, value);

		// Assert
		expect(parse(edited, errors, { allowTrailingComma: true })).toStrictEqual(expected);
		expect(errors).toStrictEqual([]);
		expect(edited).toContain(COMMENT);
		expect(SettingsFile.edit(edited, name, value)).toBe(edited);
	},
);
