import type { JsonValue } from "@earendil-works/pi-ai";
import { type Static, type TSchema, Type } from "typebox";
import { Check as check } from "typebox/value";

const {
	Unsafe: unsafe,
	Object: object,
	Array: array,
	Record: record,
	String: string,
	Literal: literal,
	Union: union,
	Optional: optional,
} = Type;
const image = object({ type: literal("image"), data: string(), mimeType: string() });
const instructions = string();
const nonEmpty = { minItems: 1 };
const choices = record(string(), string(), { minProperties: 1 });
const levels = array(string(), nonEmpty);
const meanings = object({ true: string(), false: string() });
const inputBlock = union([image, object({ type: literal("text"), text: string() })]);
const question = union([
	object({ type: literal("choice"), instructions, criteria: choices }),
	object({ type: literal("score"), instructions, criteria: levels }),
	object({ type: literal("bool"), instructions, criteria: meanings }),
]);
const option = optional(string({ pattern: String.raw`\S` }));

export const ModelInput = {
	type: union([literal("classifier"), literal("image"), literal("chat")]),
	ref: object({ provider: string(), id: string() }),
	provider: string(),
	classification: object({
		state: record(string(), unsafe<JsonValue>({})),
		images: optional(array(image)),
		questions: record(string(), question, { minProperties: 1 }),
	}),
	generation: object({ input: array(inputBlock, nonEmpty) }),
	options: object({ size: option, aspectRatio: option }, { additionalProperties: false }),
	parse<Schema extends TSchema>(schema: Schema, value: unknown, label: string): Static<Schema> {
		if (!check(schema, value)) {
			throw new Error(`Invalid ${label}`);
		}
		return value;
	},
};
