import { isReference } from "#sandbox/format/builtins";
import { Inspector } from "#sandbox/format/inspector";
import { childPath, prefix, stringLiteral, UNINSPECTABLE } from "#sandbox/format/literals";

/** @import { Entry } from "#sandbox/format/builtins" */
/** @import { Group } from "#sandbox/format/inspector" */
/** @typedef {{path: string, absolutePath: string, indent: string}} Position */

const INDENT = "  ";
const EMPTY_FIELD_COUNT = 0;
const MIN_GROUP_FIELDS = 2;

export class Formatter {
	inspector = new Inspector();
	/** @type {Map<object, {path: string, kind: "Circular" | "Ref"}>} */
	references = new Map();
	/** @type {string[]} */
	lines = [];

	/** @param {unknown} value */
	format(value) {
		this.visit(value, { path: "", absolutePath: "$", indent: "" });
		return this.lines.join("\n");
	}

	/** @param {unknown} value @param {Position} position */
	visit(value, position) {
		const { path, indent } = position;
		if (typeof value === "string") {
			this.lines.push(stringLiteral(value, path, indent));
		} else if (!isReference(value)) {
			this.lines.push(prefix(path, indent) + this.inspector.scalar(value));
		} else {
			const target = this.references.get(value);
			if (target === undefined) {
				this.inspect(value, position);
			} else {
				this.lines.push(`${prefix(path, indent)}[${target.kind} ${target.path}]`);
			}
		}
	}

	/** @param {object} value @param {Position} position */
	inspect(value, position) {
		const start = this.lines.length;
		// Only a back edge into the active traversal is a cycle. Later visits reuse the first path.
		this.references.set(value, { path: position.absolutePath, kind: "Circular" });
		const checkpoint = this.references.size;
		try {
			this.writeShape(this.inspector.describe(value), position);
		} catch {
			// A revoked proxy (or throwing inspection trap) should not hide sibling values.
			this.lines.length = start;
			this.discardReferencesAfter(checkpoint);
			this.lines.push(prefix(position.path, position.indent) + UNINSPECTABLE);
		}
		this.references.set(value, { path: position.absolutePath, kind: "Ref" });
	}

	/** @param {number} checkpoint */
	discardReferencesAfter(checkpoint) {
		if (this.references.size === checkpoint) {
			return;
		}
		// Insertion order matches the traversal, even when a reference changes from active to complete.
		// Drop descendants whose printed paths disappeared with the failed group.
		let index = 0;
		for (const value of this.references.keys()) {
			if (index++ >= checkpoint) {
				this.references.delete(value);
			}
		}
	}

	/** @param {Group} shape @param {Position} position */
	writeShape(shape, position) {
		const { path, indent } = position;
		if (shape.header !== undefined) {
			this.writeGroup(shape.entries, position, prefix(path, indent) + shape.header);
		} else {
			this.writeFields(shape.entries, position);
		}
	}

	/** @param {Iterable<Entry>} entries @param {Position} position @param {string} heading */
	writeGroup(entries, position, heading) {
		this.lines.push(heading);
		let { indent } = position;
		if (position.path !== "") {
			indent += INDENT;
		}
		// A heading resets the printed path, not the target of a circular reference.
		this.writeEntries(entries, { path: "", absolutePath: position.absolutePath, indent });
	}

	/** @param {Iterable<Entry>} entries @param {Position} position */
	writeFields(entries, position) {
		const members = [...entries];
		const { path, indent } = position;
		const needsHeading = path !== "" && members.length >= MIN_GROUP_FIELDS;
		if (members.length === EMPTY_FIELD_COUNT) {
			this.lines.push(`${prefix(path, indent)}{}`);
		} else if (needsHeading) {
			this.writeGroup(members, position, `${indent}${path}:`);
		} else {
			this.writeEntries(members, position);
		}
	}

	/** @param {Iterable<Entry>} entries @param {Position} position */
	writeEntries(entries, position) {
		const { path, indent } = position;
		for (const entry of entries) {
			const child = childPath(path, entry.label);
			if ("literal" in entry) {
				this.lines.push(`${indent}${child}: ${entry.literal}`);
			} else {
				const absolutePath = childPath(position.absolutePath, entry.label);
				this.visit(entry.value, { path: child, absolutePath, indent });
			}
		}
	}
}
