import { type CodemodeTool, renderToolSignature } from "@earendil-works/pi-codemode";
import type { DiscoveryTool } from "@earendil-works/pi-codemode/discovery";
import type {
	ExtensionToolContext,
	ToolInfo,
	ToolLoadout,
	ToolLoadoutChanges,
	ToolNamespace,
} from "@earendil-works/pi-coding-agent";
import dedent from "dedent";

const NAME = "codemode";
const DIRECT = "direct";

const TEXT_TYPE = "text";
const EMPTY = 0;
const description = dedent`
	Run an async JavaScript body in QuickJS. No Node, filesystem or network globals.

	Call await tools.<name>(args). Use await api() for an overview or
	await api("name", "namespace", { query: "..." }) to discover tools and signatures.

	Use return, text(value), console.log(...) or image(block) for output.
	Values are formatted automatically. exit() ends execution.

	Use store(key, value) and load(key) to persist JSON across calls.

	Use await api("models") for model discovery, classification and image generation.

	Optional first line:
	// @options: {"max_output_tokens": 2000, "timeout_ms": 30000}
`;

type Callable = ExtensionToolContext["tools"][number];
type DocumentedTool = DiscoveryTool & { description: string };

function declaration(tool: Callable): DiscoveryTool {
	return {
		name: tool.name,
		inputSchema: { ...tool.parameters },
		outputSchema: { ...(tool.outputSchema ?? { type: "string" }) },
	};
}

function documentation(tool: Callable, info?: ToolInfo): string {
	const guidelines = info?.promptGuidelines?.map((line) => line.trim()).filter(Boolean) ?? [];
	if (guidelines.length === EMPTY) {
		return tool.description;
	}
	return `${tool.description.trim()}\n\n- ${guidelines.join("\n- ")}`;
}

function catalogEntry(
	tool: Callable,
	info: ToolInfo | undefined,
	namespaces: Map<string, ToolNamespace>,
): DocumentedTool {
	const namespace = info?.namespace;
	if (namespace) {
		namespaces.set(namespace.name, namespace);
	}
	return {
		...declaration(tool),
		description: documentation(tool, info),
		...(namespace && { namespace: namespace.name }),
	};
}

function bindTool(ctx: ExtensionToolContext, tool: Callable, entry: DocumentedTool): CodemodeTool {
	return {
		name: tool.name,
		description: `${entry.description}\n${renderToolSignature(entry)}`,
		async execute(args, { signal }) {
			const { result, isError } = await ctx.executeTool(tool.name, args, { signal });
			// Structured results can carry failure details, such as a shell exit code.
			const hasStructuredValue = tool.outputSchema !== undefined && result.structuredContent !== undefined;
			if (hasStructuredValue) {
				return result.structuredContent;
			}
			const text = result.content.filter((item) => item.type === TEXT_TYPE).map((item) => item.text).join("\n");
			if (isError) {
				throw new Error(text || `Tool ${tool.name} failed`);
			}
			return text;
		},
	};
}

function shouldList(exposure: string, hideDirect: boolean): boolean {
	return exposure === NAME || hideDirect;
}

export const Tools = {
	name: NAME,
	description,
	loadout(loadout: ToolLoadout, only: boolean): ToolLoadoutChanges {
		const hiddenDeclarations: string[] = [];
		const lines = [description];
		for (const tool of loadout.callable) {
			const exposure = loadout.getExposure(tool.name);
			const hideDirect = only && exposure === DIRECT;
			if (hideDirect) {
				hiddenDeclarations.push(tool.name);
			}
			if (shouldList(exposure, hideDirect)) {
				lines.push(renderToolSignature(declaration(tool)), ...loadout.getPromptGuidelines(tool.name));
			}
		}
		return { descriptions: { [NAME]: lines.join("\n") }, hiddenDeclarations };
	},
	bind(ctx: ExtensionToolContext, registered: readonly ToolInfo[]) {
		// Registration supplies documentation, never access to additional tools.
		const metadata = new Map(registered.map((tool) => [tool.name, tool]));
		const namespaces = new Map<string, ToolNamespace>();
		const declarations: DiscoveryTool[] = [];
		const tools: CodemodeTool[] = [];
		for (const tool of ctx.tools) {
			const entry = catalogEntry(tool, metadata.get(tool.name), namespaces);
			declarations.push(entry);
			tools.push(bindTool(ctx, tool, entry));
		}
		return { tools, catalog: { tools: declarations, namespaces: [...namespaces.values()] } };
	},
};
