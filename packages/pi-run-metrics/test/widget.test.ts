import { RunMetricsWidget } from "#src/widget";
import { visibleWidth } from "@earendil-works/pi-tui";
import { fc, it } from "@fast-check/vitest";
import { expect, test } from "vitest";

const STANDARD_WIDTH = 10;
const MULTILINE_WIDTH = 5;

test("right-aligns text using terminal columns and reads fresh values", () => {
	expect.hasAssertions();

	// Arrange
	let text = "↑ 12";
	const widget = new RunMetricsWidget(() => text);

	// Act
	const first = widget.render(STANDARD_WIDTH);
	text = "界 42";
	widget.invalidate();
	const second = widget.render(STANDARD_WIDTH);

	// Assert
	expect(first).toStrictEqual(["      ↑ 12"]);
	expect(second).toStrictEqual(["     界 42"]);
});

const terminalText = fc.array(
	fc.constantFrom("abc", " ", "↑", "界", "👩‍💻", "e\u0301", "\n", "\r", "\u001b[36m42\u001b[39m"),
).map((parts) => parts.join(""));

const terminalWidth = fc.oneof(fc.nat({ max: 3 }), fc.nat({ max: 120 }));

it.prop([terminalWidth, terminalText])(
	"renders exactly one line at the available terminal width",
	(width, text) => {
		expect.hasAssertions();

		// Arrange
		const widget = new RunMetricsWidget(() => text);

		// Act
		const lines = widget.render(width);

		// Assert
		const [line = ""] = lines;

		expect(lines).toStrictEqual([line]);
		expect(line).not.toMatch(/[\r\n]/u);
		expect(visibleWidth(line)).toBe(width);
	},
);

test("keeps custom multiline formats on a single widget line", () => {
	expect.hasAssertions();

	// Arrange
	const widget = new RunMetricsWidget(() => "a\nb\rc");

	// Act
	const lines = widget.render(MULTILINE_WIDTH);

	// Assert
	expect(lines).toStrictEqual(["a b c"]);
});
