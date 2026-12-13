import { Store } from "#src/runtime/store";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { fc, it } from "@fast-check/vitest";
import { expect } from "vitest";

// A small key space makes overwrites and deletions frequent.
const key = fc.constantFrom("version", "other", "", "constructor", "__proto__");
const write = fc.tuple(key, fc.option(fc.jsonValue({ maxDepth: 2 }), { nil: undefined }));

function batch(name: string, value: unknown) {
	if (value === undefined) {
		return { set: {}, delete: [name] };
	}
	return { set: { [name]: value }, delete: [] };
}

it.prop([fc.array(write, { minLength: 1, maxLength: 40, size: "medium" })])(
	"replaying a branch retains only the last valid write to each key",
	(writes) => {
		expect.hasAssertions();

		// Arrange
		const session = SessionManager.inMemory();
		for (const [name, value] of writes) {
			session.appendCustomEntry(Store.entryType, batch(name, value));
		}

		session.appendCustomEntry("other-extension", { set: { ignored: true }, delete: [] });
		session.appendCustomEntry(Store.entryType, { set: { malformed: true } });

		// Act
		const result = Store.read(session.getBranch());

		// Assert
		const latest = new Map(writes);
		const present = [...latest].filter(([, value]) => value !== undefined);

		expect(result).toStrictEqual(Object.fromEntries(present));
	},
);
