import {
	type ExtensionAPI,
	type ExtensionContext,
	getAgentDir,
	ToolExecutionComponent,
} from "@earendil-works/pi-coding-agent";
import { getKeybindings, type KeybindingsManager } from "@earendil-works/pi-tui";
import { Events } from "@pi-pack/events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const PREFERENCE_FILE = "pi-ostrich.json";
const TUI = "tui";
const RELOAD = "reload";
const TOGGLE = "pi-ostrich.toggle";
const DEFAULT_KEY = "alt+o";

const VisibilityPreference = {
	async readHidden(): Promise<boolean> {
		try {
			const source = await readFile(join(getAgentDir(), PREFERENCE_FILE), "utf8");
			const value: unknown = JSON.parse(source);
			return typeof value === "object" && value !== null && "hidden" in value && value.hidden === true;
		} catch {
			// Missing or unreadable preferences should never hide tool output.
			return false;
		}
	},

	async save(hidden: boolean): Promise<void> {
		const directory = getAgentDir();
		await mkdir(directory, { recursive: true });
		await writeFile(join(directory, PREFERENCE_FILE), JSON.stringify({ hidden }));
	},
};

type ToolVisibility = { hidden: false } | { hidden: true; restore: () => void };

const ToolVisibility = {
	hide(): ToolVisibility {
		// Pi uses the same component for historical, streaming and completed calls.
		// Suppress only its rows so results and expansion state keep updating.
		const { prototype } = ToolExecutionComponent;
		// Keep the method unbound so it can be restored for every instance.
		// eslint-disable-next-line typescript/unbound-method
		const { render: original } = prototype;
		let hidden = true;

		function render(this: ToolExecutionComponent, width: number): readonly string[] {
			if (hidden) {
				return [];
			}
			return original.call(this, width);
		}

		prototype.render = render;
		return {
			hidden: true,
			restore() {
				// If another extension wrapped us, leave its renderer in place and pass through.
				hidden = false;
				if (prototype.render === render) {
					prototype.render = original;
				}
			},
		};
	},
};

export default function ostrich(pi: ExtensionAPI): void {
	let pendingSave = Promise.resolve();
	let visibility: ToolVisibility = { hidden: false };

	function show(): void {
		if (visibility.hidden) {
			visibility.restore();
			visibility = { hidden: false };
		}
	}

	async function savePreference(hidden: boolean, ctx: ExtensionContext): Promise<void> {
		await pendingSave;
		try {
			await VisibilityPreference.save(hidden);
		} catch {
			ctx.ui.notify("Could not save tool visibility.", "warning");
		}
	}

	function toggle(ctx: ExtensionContext): Promise<void> {
		if (visibility.hidden) {
			show();
			ctx.ui.notify("Tool calls: visible");
		} else {
			visibility = ToolVisibility.hide();
			ctx.ui.notify("Tool calls: hidden");
		}

		// Pi can dispatch another shortcut before the previous write finishes.
		pendingSave = savePreference(visibility.hidden, ctx);
		return pendingSave;
	}

	function registerShortcuts(reload: boolean): void {
		// Pi installs its keybindings manager before session_start but reloads it afterwards.
		const bindings: KeybindingsManager & { reload?: () => void } = getKeybindings();
		if (reload) {
			bindings.reload?.();
		}
		const keys = bindings.getUserBindings()[TOGGLE] ?? DEFAULT_KEY;
		for (const key of [keys].flat()) {
			pi.registerShortcut(key, { description: "Toggle tool calls and results", handler: toggle });
		}
	}

	pi.on(Events.SessionStart, async (event, ctx) => {
		if (ctx.mode !== TUI) {
			return;
		}
		const shouldHide = !visibility.hidden && await VisibilityPreference.readHidden();
		if (shouldHide) {
			visibility = ToolVisibility.hide();
		}
		registerShortcuts(event.reason === RELOAD);
	});
	pi.on(Events.SessionShutdown, () => {
		show();
		return pendingSave;
	});
}
