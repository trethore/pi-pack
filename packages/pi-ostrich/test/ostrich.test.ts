import ostrich from "#src/index";
import {
	type ExtensionAPI,
	type ExtensionContext,
	type ExtensionEvent,
	getAgentDir,
	initTheme,
	type SessionStartEvent,
	ToolExecutionComponent,
} from "@earendil-works/pi-coding-agent";
import {
	Container,
	getKeybindings,
	KeybindingsManager,
	ProcessTerminal,
	setKeybindings,
	Text,
	TuiMainScreen,
} from "@earendil-works/pi-tui";
import { Events } from "@pi-pack/events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";

const WIDTH = 80;
const DEFAULT_KEY = "alt+o";
const TOGGLE = "pi-ostrich.toggle";
const MESSAGE = "assistant message";
const RESULT = "tool result";
const RELOAD = "reload";
const PREFERENCE_FILE = "pi-ostrich.json";

beforeEach(async () => {
	const agentDir = await mkdtemp(join(homedir(), "ostrich-"));
	vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});
});

type Handler = (event: ExtensionEvent, ctx: ExtensionContext) => void | Promise<void>;

function useKeybindings(bindings: KeybindingsManager): void {
	const previous = getKeybindings();
	setKeybindings(bindings);
	onTestFinished(() => setKeybindings(previous));
}

async function load(
	bindings = new KeybindingsManager({}),
	reason: SessionStartEvent["reason"] = "startup",
	mode: ExtensionContext["mode"] = "tui",
) {
	useKeybindings(bindings);
	const handlers = new Map<string, Handler>();

	const registerShortcut = vi.fn<ExtensionAPI["registerShortcut"]>();
	const notify = vi.fn<ExtensionContext["ui"]["notify"]>();
	// Only the session mode, notifications, event handlers and shortcut registrations are needed.
	// eslint-disable-next-line typescript/no-unsafe-type-assertion
	const ctx = { mode, ui: { notify } } as unknown as ExtensionContext;
	// eslint-disable-next-line typescript/no-unsafe-type-assertion
	ostrich({ on: handlers.set.bind(handlers), registerShortcut } as unknown as ExtensionAPI);

	async function shutdown(): Promise<void> {
		await handlers.get(Events.SessionShutdown)?.({ type: Events.SessionShutdown, reason: RELOAD }, ctx);
	}

	onTestFinished(shutdown);
	await handlers.get(Events.SessionStart)?.({ type: Events.SessionStart, reason }, ctx);

	return {
		keys: registerShortcut.mock.calls.map(([key]) => key),
		notify,
		shutdown,
		async toggle(): Promise<void> {
			const [shortcut] = registerShortcut.mock.calls;
			if (!shortcut) {
				throw new Error("Missing toggle shortcut");
			}
			const [, options] = shortcut;
			await options.handler(ctx);
		},
	};
}

function toolCall(): ToolExecutionComponent {
	initTheme("dark");
	const ui = new TuiMainScreen(new ProcessTerminal());
	return new ToolExecutionComponent("example", "call", {}, {}, undefined, ui, ".");
}

function complete(call: ToolExecutionComponent): void {
	call.updateResult({ content: [{ type: "text", text: RESULT }], isError: false });
}

function conversation() {
	const call = toolCall();
	complete(call);
	const chat = new Container();
	const message = new Text(MESSAGE);
	chat.addChild(call);
	chat.addChild(message);
	return { chat, message };
}

test("registers only Alt+O by default", async () => {
	expect.hasAssertions();

	// Arrange
	const bindings = new KeybindingsManager({});

	// Act
	const extension = await load(bindings);

	// Assert
	expect(extension.keys).toStrictEqual([DEFAULT_KEY]);
});

test("announces tool visibility only when the shortcut is pressed", async () => {
	expect.hasAssertions();

	// Arrange
	const extension = await load();

	// Act
	await extension.toggle();
	await extension.toggle();
	await extension.toggle();
	await extension.shutdown();

	// Assert
	expect(extension.notify.mock.calls).toStrictEqual([
		["Tool calls: hidden"],
		["Tool calls: visible"],
		["Tool calls: hidden"],
	]);
});

test.each(["startup", RELOAD] as const)("restores hidden tool calls silently on %s", async (reason) => {
	expect.hasAssertions();

	// Arrange
	const extension = await load();
	await extension.toggle();
	await extension.shutdown();

	// Act
	const restarted = await load(new KeybindingsManager({}), reason);
	const { chat, message } = conversation();

	// Assert
	expect(chat.render(WIDTH)).toStrictEqual(message.render(WIDTH));
	expect(restarted.notify).not.toHaveBeenCalled();
});

test("saves the last of two rapid toggles without waiting for shutdown", async () => {
	expect.hasAssertions();

	// Arrange
	const extension = await load();
	const path = join(getAgentDir(), PREFERENCE_FILE);

	// Act
	await Promise.all([extension.toggle(), extension.toggle()]);

	// Assert
	expect(JSON.parse(await readFile(path, "utf8"))).toStrictEqual({ hidden: false });
});

test("defaults to visible when the preference file is malformed", async () => {
	expect.hasAssertions();

	// Arrange
	await writeFile(join(getAgentDir(), PREFERENCE_FILE), "{");

	// Act
	await load();
	const { chat } = conversation();

	// Assert
	expect(chat.render(WIDTH).join("\n")).toContain(RESULT);
});

test("still toggles and warns when the preference cannot be saved", async () => {
	expect.hasAssertions();

	// Arrange
	await mkdir(join(getAgentDir(), PREFERENCE_FILE));
	const extension = await load();
	const { chat, message } = conversation();

	// Act
	await extension.toggle();

	// Assert
	expect(chat.render(WIDTH)).toStrictEqual(message.render(WIDTH));
	expect(extension.notify).toHaveBeenCalledWith("Could not save tool visibility.", "warning");
});

test("hides previous calls and results without hiding chat text", async () => {
	expect.hasAssertions();

	// Arrange
	const extension = await load();
	const { chat, message } = conversation();
	const original = chat.render(WIDTH);

	// Act
	await extension.toggle();
	const hidden = chat.render(WIDTH);
	await extension.toggle();

	// Assert
	expect(original.join("\n")).toContain(RESULT);
	expect(hidden).toStrictEqual(message.render(WIDTH));
	expect(chat.render(WIDTH)).toStrictEqual(original);
});

test("calls started while hidden retain results when the extension shuts down", async () => {
	expect.hasAssertions();

	// Arrange
	const extension = await load();
	await extension.toggle();

	// Act
	const call = toolCall();
	const pending = call.render(WIDTH);
	complete(call);
	const completed = call.render(WIDTH);
	await extension.shutdown();

	// Assert
	expect({ pending, completed }).toStrictEqual({ pending: [], completed: [] });
	expect(call.render(WIDTH).join("\n")).toContain(RESULT);
});

test("uses Pi's updated keybindings on reload instead of the default", async () => {
	expect.hasAssertions();

	// Arrange
	const bindings = new KeybindingsManager({});
	const keys = ["alt+j", "alt+k"] as const;
	Object.assign(bindings, { reload: () => bindings.setUserBindings({ [TOGGLE]: [...keys] }) });

	// Act
	const extension = await load(bindings, RELOAD);

	// Assert
	expect(extension.keys).toStrictEqual(keys);
});

test("an empty binding list disables the shortcut", async () => {
	expect.hasAssertions();

	// Arrange
	const bindings = new KeybindingsManager({}, { [TOGGLE]: [] });

	// Act
	const extension = await load(bindings);

	// Assert
	expect(extension.keys).toStrictEqual([]);
});

test("skips shortcuts outside the terminal UI", async () => {
	expect.hasAssertions();

	// Arrange
	const bindings = new KeybindingsManager({});

	// Act
	const extension = await load(bindings, "startup", "rpc");

	// Assert
	expect(extension.keys).toStrictEqual([]);
});

test("restores tool output through renderers wrapped by other extensions", async () => {
	expect.hasAssertions();

	// Arrange
	const extension = await load();
	const call = toolCall();
	complete(call);
	await extension.toggle();
	const wrapped = call.render.bind(call);

	// Act
	await extension.toggle();

	// Assert
	expect(wrapped(WIDTH).join("\n")).toContain(RESULT);
});
