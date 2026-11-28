import dedent from "dedent";

export const Fixtures = {
	png: {
		type: "image" as const,
		mimeType: "image/png",
		data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==",
	},

	consoleFormatting(level: string): string {
		return dedent`
			const value = { at: new Date(0), counts: new Map([["ok", new Set([2n])]]) };
			value.self = value;
			console.${level}("result", value);
			text(value);
			return value;
		`;
	},
};
