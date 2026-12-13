import { Duration } from "#src/duration";
import { fc, it } from "@fast-check/vitest";
import { expect, test } from "vitest";

test.each([
	{ milliseconds: 0, expected: "0s" },
	{ milliseconds: 999, expected: "0s" },
	{ milliseconds: 60_000, expected: "1m0s" },
	{ milliseconds: 3_600_000, expected: "1h0m0s" },
])("formats $milliseconds milliseconds as $expected", ({ milliseconds, expected }) => {
	expect.hasAssertions();
	// Arrange: duration and expected text come from the table.

	// Act
	const text = Duration.format(milliseconds);

	// Assert
	expect(text).toBe(expected);
});

const SECOND = 1000;
const MINUTE = 60_000;
const HOUR = 3_600_000;

it.prop({
	hours: fc.integer({ min: 1, max: 1000 }),
	minutes: fc.integer({ min: 1, max: 59 }),
	seconds: fc.nat({ max: 59 }),
	fraction: fc.nat({ max: 999 }),
})("keeps whole hours beyond a day and discards fractional seconds", ({ hours, minutes, seconds, fraction }) => {
	expect.hasAssertions();

	// Arrange
	const subMinute = seconds * SECOND + fraction;
	const subHour = minutes * MINUTE + subMinute;
	const duration = hours * HOUR + subHour;

	// Act
	const text = Duration.format(duration);

	// Assert
	expect(text).toBe(`${hours}h${minutes}m${seconds}s`);
	expect(Duration.format(subHour)).toBe(`${minutes}m${seconds}s`);
	expect(Duration.format(subMinute)).toBe(`${seconds}s`);
	expect(Duration.format(-duration)).toBe("0s");
});
