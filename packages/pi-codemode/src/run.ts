import { Discovery } from "#src/runtime/discovery";
import { Models } from "#src/runtime/models/index";
import { ModelUsage } from "#src/runtime/models/usage";
import { Output } from "#src/runtime/output";
import { Script } from "#src/runtime/script";
import { Store } from "#src/runtime/store";
import { Tools } from "#src/runtime/tools";
import { type CodemodeResult, CodemodeSandbox, parseCodemodeSource } from "@earendil-works/pi-codemode";
import type { ExtensionAPI, ExtensionToolContext } from "@earendil-works/pi-coding-agent";

const MEMORY_LIMIT_BYTES = 134_217_728; // 128 MiB

interface RunRequest {
	code: string;
	signal: AbortSignal | undefined;
	ctx: ExtensionToolContext;
	pi: Pick<ExtensionAPI, "appendEntry" | "getAllTools">;
}

function abortOptions(signal?: AbortSignal): { signal?: AbortSignal } {
	if (signal !== undefined) {
		return { signal };
	}
	return {};
}

function shouldPersist(result: CodemodeResult, outputError: boolean): result is Extract<CodemodeResult, { ok: true }> {
	return result.ok && !outputError && Store.changed(result.storeWrites);
}
function createSandbox(ctx: ExtensionToolContext, pi: RunRequest["pi"], usage: ModelUsage) {
	const { tools, catalog } = Tools.bind(ctx, pi.getAllTools());
	return new CodemodeSandbox({
		globals: [
			...Discovery.bind(catalog),
			...Models.bind(ctx.modelRegistry, (reported) => usage.add(reported)),
		],
		tools,
		memoryLimitBytes: MEMORY_LIMIT_BYTES,
	});
}

export const Run = {
	async execute({ code, signal, ctx, pi }: RunRequest) {
		const source = parseCodemodeSource(code);
		const usage = new ModelUsage();
		const sandbox = createSandbox(ctx, pi, usage);
		try {
			const result = await sandbox.execute(Script.wrap(source.code), {
				store: Store.read(ctx.sessionManager.getBranch()),
				...abortOptions(signal),
				...source.options,
			});
			const output = await Output.result(result, source.options.maxOutputTokens);
			if (shouldPersist(result, output.isError)) {
				pi.appendEntry(Store.entryType, result.storeWrites);
			}
			return { ...output, ...(usage.total && { usage: usage.total }) };
		} finally {
			await sandbox.close();
		}
	},
};
