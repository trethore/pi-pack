import codemode from "#src/index";
import {
	type ExtensionAPI,
	type ExtensionFactory,
	type ExtensionToolContext,
	SessionManager,
	type ToolLoadout,
} from "@earendil-works/pi-coding-agent";
import { vi } from "vitest";

const READ = "read";
const BASH = "bash";
const HIDDEN_SEARCH = "mcp__docs__search";
const CALL_ID = "call-1";

function tool(name: string): ExtensionToolContext["tools"][number] {
	return {
		name,
		label: name,
		description: name,
		parameters: {},
		execute: vi.fn<ExtensionToolContext["tools"][number]["execute"]>(),
	};
}

type Mode = "on" | "only";
function registrationHost(mode: Mode, sessionManager: SessionManager) {
	const registerTool = vi.fn<ExtensionAPI["registerTool"]>();
	const api = {
		registerTool,
		on: vi.fn<ExtensionAPI["on"]>(),
		getPendingNamespaces: () => [],
		getAllTools: () => [
			{
				name: HIDDEN_SEARCH,
				namespace: { name: "mcp__docs", aliases: ["docs"], instructions: "Search the manual." },
				promptGuidelines: ["Use a short query."],
			},
			{ name: "inactive", namespace: { name: "unavailable" } },
		],
		getSettings: () => ({ codemode: { mode } }),
		appendEntry: sessionManager.appendCustomEntry.bind(sessionManager),
	};
	return {
		// Only registration and the services read by the codemode extensions are needed here.
		// eslint-disable-next-line typescript/no-unsafe-type-assertion
		api: api as unknown as ExtensionAPI,
		definition() {
			const [definition] = registerTool.mock.lastCall ?? [];
			if (definition === undefined) {
				throw new Error("Missing tool registration");
			}
			return definition;
		},
	};
}
function createLoadout(tools: ExtensionToolContext["tools"]): ToolLoadout {
	return {
		callable: tools,
		registered: tools,
		declared: tools.filter((candidate) => candidate.name !== HIDDEN_SEARCH),
		getNamespace: () => undefined,
		getExposure(name) {
			if (name === HIDDEN_SEARCH) {
				return "deferred";
			}
			return "direct";
		},
		getPromptGuidelines: () => [],
	};
}
export const Harness = {
	create(mode: Mode = "on") {
		const sessionManager = SessionManager.inMemory();
		const host = registrationHost(mode, sessionManager);
		codemode(host.api);
		const definition = host.definition();
		const executeTool = vi.fn<ExtensionToolContext["executeTool"]>();
		const tools = [{ ...tool(READ), outputSchema: {} }, { ...tool(BASH), outputSchema: {} }, tool(HIDDEN_SEARCH)];
		const modelRegistry = {
			getModelsOfType: vi.fn<(...args: unknown[]) => unknown>(),
			getAvailableOfType: vi.fn<(...args: unknown[]) => unknown>(),
			getModelOfType: vi.fn<(...args: unknown[]) => unknown>(),
			classify: vi.fn<(...args: unknown[]) => unknown>(),
			generateImages: vi.fn<(...args: unknown[]) => unknown>(),
		};
		// These are the only session services available to the tool bridge.
		// eslint-disable-next-line typescript/no-unsafe-type-assertion
		const ctx = { modelRegistry, tools, sessionManager, executeTool } as unknown as ExtensionToolContext;

		return {
			modelRegistry,
			definition,
			loadout: createLoadout(tools),
			sessionManager,
			executeTool,
			async runExtension(factory: ExtensionFactory, code: string, registry = ctx.modelRegistry) {
				const extension = registrationHost(mode, sessionManager);
				await factory(extension.api);
				return extension.definition().execute(CALL_ID, { code }, undefined, undefined, {
					...ctx,
					modelRegistry: registry,
				});
			},
			run(this: void, code: string, signal?: AbortSignal) {
				return definition.execute(CALL_ID, { code }, signal, undefined, ctx);
			},
		};
	},
};
