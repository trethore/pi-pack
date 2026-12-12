import {
	BufferDescription,
	builtinLabel,
	builtinSize,
	className,
	ErrorDescription,
	fieldEntry,
	functionLabel,
	isReference,
	OBJECT_TYPE,
	typeName,
} from "#sandbox/format/builtins";
import { childPath, labelText, scalar, singleLine } from "#sandbox/format/literals";

/** @import { Entry } from "#sandbox/format/builtins" */
// Collections always supply a heading (type and size). Plain objects let the layout choose one.
/** @typedef {{ header?: string, entries: Iterable<Entry> }} Group */

const FIRST_ID = 1;
const STRING_TYPE = "String";
const EMPTY_FIELD_COUNT = 0;

class Inspector {
	/** @type {Map<object | symbol, string>} */
	labels = new Map();

	/** @param {unknown} value */
	scalar(value) {
		if (typeof value === "symbol") {
			return this.identityLabel(value);
		}
		return scalar(value);
	}

	/** @param {object} value @returns {Group} */
	describe(value) {
		if (value instanceof Error) {
			return { header: ErrorDescription.heading(value), entries: ErrorDescription.entries(value, this.fields(value)) };
		}
		if (Array.isArray(value)) {
			return { header: `Array(${value.length})`, entries: this.fields(value) };
		}
		if (typeof value === "function") {
			return { header: functionLabel(value, typeName(value)), entries: this.fields(value) };
		}
		return this.collection(value) ?? this.object(value);
	}

	/** @param {object} value @returns {Group} */
	object(value) {
		const type = typeName(value);
		if (type !== OBJECT_TYPE) {
			return { header: builtinLabel(value, type, (primitive) => this.scalar(primitive)), entries: this.fields(value) };
		}
		const name = className(value);
		if (name === undefined) {
			return { entries: this.fields(value) };
		}
		const entries = [...this.fields(value)];
		if (entries.length === EMPTY_FIELD_COUNT) {
			return { header: `${name} {}`, entries };
		}
		return { header: name, entries };
	}

	/** @param {object} value @returns {Group | undefined} */
	collection(value) {
		if (value instanceof Map) {
			const size = builtinSize(Map.prototype, "size", value);
			return { header: `Map(${size})`, entries: this.mapEntries(value) };
		}
		if (value instanceof Set) {
			const size = builtinSize(Set.prototype, "size", value);
			return { header: `Set(${size})`, entries: this.indexedEntries(value, Set.prototype.values.call(value)) };
		}
		if (isTypedArray(value)) {
			const length = builtinSize(Uint8Array.prototype, "length", value);
			return { header: `${typeName(value)}(${length})`, entries: this.fields(value) };
		}
		return this.buffer(value);
	}

	/** @param {object} value @returns {Group | undefined} */
	buffer(value) {
		const buffer = BufferDescription.describe(value);
		if (buffer === undefined) {
			return undefined;
		}
		return { header: buffer.header, entries: this.indexedEntries(value, buffer.bytes ?? []) };
	}

	/** @param {object} value @param {Iterable<unknown>} items @returns {Generator<Entry>} */
	*indexedEntries(value, items) {
		let index = 0;
		for (const item of items) {
			yield { label: String(index++), value: item };
		}
		yield* this.fields(value);
	}

	/** @param {string | symbol} key */
	fieldLabel(key) {
		if (typeof key === "symbol") {
			return `[${this.identityLabel(key)}]`;
		}
		if (/^[A-Za-z_$][\w$]*$/u.test(key)) {
			return key;
		}
		return `[${singleLine(JSON.stringify(key))}]`;
	}

	/** @param {object} value @param {string | symbol} key */
	propertyLabel(value, key) {
		// A Map can hold an entry and an own property with the same string or symbol key.
		const collision = value instanceof Map && Map.prototype.has.call(value, key);
		if (collision) {
			return childPath("[Own]", this.fieldLabel(key));
		}
		const index = typeof key === "string" && /^(?:0|[1-9]\d*)$/u.test(key);
		if (index) {
			return this.numericPropertyLabel(value, key);
		}
		return this.fieldLabel(key);
	}

	/** @param {object} value @param {string} key */
	numericPropertyLabel(value, key) {
		const arrayIndex = Array.isArray(value) && Number(key) < value.length;
		const indexedValue = arrayIndex || isTypedArray(value);
		if (indexedValue) {
			return key;
		}
		// A boxed string's characters are already present in its heading.
		const character = typeName(value) === STRING_TYPE && Number(key) < String.prototype.valueOf.call(value).length;
		if (character) {
			return undefined;
		}
		return this.fieldLabel(key);
	}

	/** @param {object} value @returns {Generator<Entry>} */
	*fields(value) {
		for (const key of Reflect.ownKeys(value)) {
			const descriptor = Object.getOwnPropertyDescriptor(value, key);
			if (descriptor?.enumerable === true) {
				const label = this.propertyLabel(value, key);
				if (label !== undefined) {
					yield fieldEntry(label, descriptor);
				}
			}
		}
	}

	/** @param {unknown} key @param {unknown} value @returns {Entry} */
	mapEntry(key, value) {
		if (isReference(key)) {
			return { label: this.identityLabel(key), value: { key, value } };
		}
		const property = typeof key === "string" || typeof key === "symbol";
		if (property) {
			return { label: this.fieldLabel(key), value };
		}
		return { label: `[${this.scalar(key)}]`, value };
	}

	/** @param {object | symbol} key */
	identityLabel(key) {
		const prior = this.labels.get(key);
		if (prior !== undefined) {
			return prior;
		}
		let label = `#${this.labels.size + FIRST_ID}`;
		if (typeof key === "symbol") {
			label = labelText(String(key)) + label;
		}
		this.labels.set(key, label);
		return label;
	}

	/** @param {Map<unknown, unknown>} map @returns {Generator<Entry>} */
	*mapEntries(map) {
		for (const [key, value] of Map.prototype.entries.call(map)) {
			yield this.mapEntry(key, value);
		}
		yield* this.fields(map);
	}
}

/** @param {object} value @returns {value is { length: number } & Iterable<number | bigint>} */
function isTypedArray(value) {
	return ArrayBuffer.isView(value) && !(value instanceof DataView);
}

export { Inspector };
