import { Formatter } from "#sandbox/format/formatter";
import { LINE_BREAK, UNINSPECTABLE } from "#sandbox/format/literals";

/** @param {unknown} value */
function format(value) {
	const multiline = typeof value === "string" && LINE_BREAK.test(value);
	if (multiline) {
		return value;
	}
	return new Formatter().format(value);
}

// Only top-level console errors include frames. Omit the sandbox prelude, as QuickJS does.
function formatConsoleArgument(/** @type {unknown} */ value) {
	try {
		if (value instanceof Error) {
			const { stack } = value;
			if (typeof stack === "string") {
				const frames = stack.split("\n").filter((line) => line.trim() !== "" && !line.includes("codemode-prelude.js"));
				return [format(value), ...frames].join("\n");
			}
		}
	} catch {
		return UNINSPECTABLE;
	}
	return format(value);
}

const sandbox = { format, formatConsoleArgument };
export default sandbox;
