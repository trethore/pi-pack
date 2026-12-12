const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/u;
const FIRST_FENCE = '"""';
const UNINSPECTABLE = "[Uninspectable]";
const NEGATIVE_ZERO = -0;

/** @param {string} path @param {string} label */
function childPath(path, label) {
	const field = path !== "" && !label.startsWith("[");
	if (field) {
		return `${path}.${label}`;
	}
	return path + label;
}

/** @param {string} path @param {string} indent */
function prefix(path, indent) {
	if (path === "") {
		return indent;
	}
	return `${indent}${path}: `;
}

/** @param {string} label */
function labelText(label) {
	return singleLine(JSON.stringify(label).replace(/^"|"$/gu, ""));
}

/** @param {string} label */
function singleLine(label) {
	return label.replaceAll("\u2028", String.raw`\u2028`).replaceAll("\u2029", String.raw`\u2029`);
}

/** @param {string} value @param {string} path @param {string} indent */
function stringLiteral(value, path = "", indent = "") {
	if (!LINE_BREAK.test(value)) {
		return `${prefix(path, indent)}"${value}"`;
	}
	const fence = blockFence(value, indent);
	const block = `${indent}${fence}\n${value}\n${indent}${fence}`;
	if (path === "") {
		return block;
	}
	return `${indent}${path}:\n${block}`;
}

/** @param {string} value @param {string} indent */
function blockFence(value, indent) {
	const lines = new Set(value.split(LINE_BREAK));
	let fence = FIRST_FENCE;
	function collides() {
		return lines.has(fence) || lines.has(indent + fence);
	}
	while (collides()) {
		fence += '"';
	}
	return fence;
}

/** @param {unknown} value */
function scalar(value) {
	if (typeof value === "bigint") {
		return `${value}n`;
	}
	if (Object.is(value, NEGATIVE_ZERO)) {
		return "-0";
	}
	return String(value);
}

export { childPath, labelText, LINE_BREAK, prefix, scalar, singleLine, stringLiteral, UNINSPECTABLE };
