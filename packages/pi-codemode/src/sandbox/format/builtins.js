/// <reference lib="esnext.disposable" />
import { labelText, stringLiteral } from "#sandbox/format/literals";

/** @typedef {{ label: string, value: unknown } | { label: string, literal: string }} Entry */

const OBJECT_TYPE = "Object";

/** @param {unknown} value @returns {value is object} */
function isReference(value) {
	return value !== null && (typeof value === "object" || typeof value === "function");
}

/** @param {object} value */
function typeName(value) {
	// Use data tags directly; never invoke a user-defined toStringTag getter.
	for (let owner = /** @type {unknown} */ (value); isReference(owner); owner = Reflect.getPrototypeOf(owner)) {
		const tag = Object.getOwnPropertyDescriptor(owner, Symbol.toStringTag);
		if (tag !== undefined) {
			if (owner === Object.getPrototypeOf(Uint8Array.prototype)) {
				break;
			}
			return dataTag(tag);
		}
	}
	return Object.prototype.toString.call(value).replace(/^\[object |\]$/gu, "");
}

/** @param {PropertyDescriptor} tag */
function dataTag(tag) {
	const name = /** @type {unknown} */ (tag.value);
	const named = tag.enumerable !== true && typeof name === "string";
	if (named) {
		return name;
	}
	return OBJECT_TYPE;
}

/** @param {object} value */
function className(value) {
	const prototype = Reflect.getPrototypeOf(value);
	const plain = prototype === null || prototype === Object.prototype;
	if (plain) {
		return undefined;
	}
	// Look up the prototype's constructor without reading a shadowing instance field or invoking a getter.
	/** @type {unknown} */
	const constructor = Object.getOwnPropertyDescriptor(prototype, "constructor")?.value;
	if (typeof constructor !== "function") {
		return undefined;
	}
	return functionName(constructor);
}

/** @param {Function} value */
function functionName(value) {
	/** @type {unknown} */
	const name = Object.getOwnPropertyDescriptor(value, "name")?.value;
	const named = typeof name === "string" && name !== "";
	if (named) {
		return labelText(name);
	}
	return undefined;
}

/** @param {Function} value @param {string} type */
function functionLabel(value, type) {
	if (/^class\b/u.test(Function.prototype.toString.call(value))) {
		type = "Class";
	}
	const name = functionName(value);
	if (name !== undefined) {
		return `[${type}: ${name}]`;
	}
	return `[${type}]`;
}

const ERROR_HEADING = ["name", "message"];
const ERROR_DETAILS = [...ERROR_HEADING, "cause", "errors"];
const ERROR_METADATA = new Set(["stack", ...ERROR_DETAILS]);

// The sandbox hardens built-in prototypes, replacing name and constructor with accessors.
const BUILTIN_ERRORS = [
	Error,
	TypeError,
	RangeError,
	SyntaxError,
	ReferenceError,
	URIError,
	EvalError,
	AggregateError,
	SuppressedError,
];

const ErrorDescription = {
	/** @param {Error} error */
	heading(error) {
		// Error.prototype.toString normally reads both properties, which may be getters.
		const prototype = Reflect.getPrototypeOf(error);
		const builtin = BUILTIN_ERRORS.find((type) => type.prototype === prototype);
		const name = this.string(error, "name") ?? builtin?.name ?? className(error) ?? "Error";
		const message = this.string(error, "message") ?? "";
		return Error.prototype.toString.call({ name, message });
	},

	/** @param {Error} error @param {string} key */
	string(error, key) {
		const prototype = Reflect.getPrototypeOf(error);
		const descriptor = Object.getOwnPropertyDescriptor(error, key)
			?? Object.getOwnPropertyDescriptor(prototype, key);
		if (typeof descriptor?.value === "string") {
			return descriptor.value;
		}
		return undefined;
	},

	/** @param {Error} error @param {Iterable<Entry>} fields @returns {Generator<Entry>} */
	*entries(error, fields) {
		for (const entry of fields) {
			if (!ERROR_METADATA.has(entry.label)) {
				yield entry;
			}
		}
		// Error.cause and AggregateError.errors are normally non-enumerable.
		for (const key of ERROR_DETAILS) {
			const descriptor = Object.getOwnPropertyDescriptor(error, key);
			const inHeading = ERROR_HEADING.includes(key) && typeof descriptor?.value === "string";
			const visible = descriptor !== undefined && !inHeading;
			if (visible) {
				yield fieldEntry(key, descriptor);
			}
		}
	},
};

/** @param {string} label @param {PropertyDescriptor} descriptor @returns {Entry} */
function fieldEntry(label, descriptor) {
	if ("value" in descriptor) {
		return { label, value: /** @type {unknown} */ (descriptor.value) };
	}
	if (descriptor.get === undefined) {
		return { label, literal: "[Setter]" };
	}
	if (descriptor.set === undefined) {
		return { label, literal: "[Getter]" };
	}
	return { label, literal: "[Getter/Setter]" };
}

const BufferDescription = {
	/** @param {object} value */
	describe(value) {
		if (value instanceof DataView) {
			return this.view(value);
		}
		const buffer = value instanceof ArrayBuffer || value instanceof SharedArrayBuffer;
		if (buffer) {
			const type = typeName(value);
			if (isDetached(value)) {
				return { header: `${type} { <detached> }` };
			}
			const bytes = new Uint8Array(value);
			return { header: `${type}(${bytes.length})`, bytes };
		}
		return undefined;
	},

	/** @param {DataView} value */
	view(value) {
		/** @type {ArrayBufferLike} */
		const buffer = Reflect.get(DataView.prototype, "buffer", value);
		if (isDetached(buffer)) {
			return { header: "DataView { <detached> }" };
		}
		const length = builtinSize(DataView.prototype, "byteLength", value);
		const offset = builtinSize(DataView.prototype, "byteOffset", value);
		const bytes = new Uint8Array(buffer, offset, length);
		return {
			header: `DataView { byteLength: ${length}, byteOffset: ${offset} }`,
			bytes,
		};
	},
};

/** @param {ArrayBufferLike} buffer */
function isDetached(buffer) {
	return buffer instanceof ArrayBuffer && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true;
}

const UNKNOWN_ENTRIES = "<entries unknown>";
const opaqueStates = new Map([
	["WeakMap", UNKNOWN_ENTRIES],
	["WeakSet", UNKNOWN_ENTRIES],
	["FinalizationRegistry", UNKNOWN_ENTRIES],
	["WeakRef", "<state unknown>"],
	["Promise", "<state unknown>"],
]);

/** @param {object} value @param {string} type @param {(value: unknown) => string} scalar */
function builtinLabel(value, type, scalar) {
	const state = opaqueStates.get(type);
	if (state !== undefined) {
		return `${type} { ${state} }`;
	}
	if (value instanceof Date) {
		return dateLabel(value);
	}
	if (value instanceof RegExp) {
		return RegExp.prototype.toString.call(value);
	}
	return boxedLabel(value, type, scalar) ?? `[${labelText(type)}]`;
}

/** @param {Date} value */
function dateLabel(value) {
	if (Number.isNaN(Date.prototype.getTime.call(value))) {
		return "Invalid Date";
	}
	return Date.prototype.toISOString.call(value);
}

/** @param {object} value @param {string} type @param {(value: unknown) => string} scalar */
function boxedLabel(value, type, scalar) {
	for (const wrapper of [Boolean, Number, String, BigInt, Symbol]) {
		if (value instanceof wrapper) {
			/** @type {() => unknown} */
			const unbox = wrapper.prototype.valueOf;
			const primitive = unbox.call(value);
			if (typeof primitive === "string") {
				return `${type}(${stringLiteral(primitive)})`;
			}
			return `${type}(${scalar(primitive)})`;
		}
	}
	return undefined;
}

// Read built-in metadata from its prototype, not from potentially shadowing accessors.
/** @param {object} prototype @param {string} key @param {object} receiver */
function builtinSize(prototype, key, receiver) {
	return Number(Reflect.get(prototype, key, receiver));
}

export {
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
};
