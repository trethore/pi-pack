import { type ExtensionAPI, type ExtensionContext, ToolExecutionComponent } from "@earendil-works/pi-coding-agent";
import { getKeybindings, type KeybindingsManager } from "@earendil-works/pi-tui";
import { Events } from "@pi-pack/events";

const TUI = "tui";
const RELOAD = "reload";
const TOGGLE = "pi-ostrich.toggle";
const DEFAULT_KEY = "alt+o";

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
	let visibility: ToolVisibility = { hidden: false };

	function show(): void {
		if (visibility.hidden) {
			visibility.restore();
			visibility = { hidden: false };
		}
	}

	function toggle(ctx: ExtensionContext): void {
		if (visibility.hidden) {
			show();
			ctx.ui.notify("Tool calls: visible");
		} else {
			visibility = ToolVisibility.hide();
			ctx.ui.notify("Tool calls: hidden");
		}
	}

	pi.on(Events.SessionStart, (event, ctx) => {
		if (ctx.mode !== TUI) {
			return;
		}
		// Pi installs its keybindings manager before session_start but reloads it afterwards.
		const bindings: KeybindingsManager & { reload?: () => void } = getKeybindings();
		if (event.reason === RELOAD) {
			bindings.reload?.();
		}
		const keys = bindings.getUserBindings()[TOGGLE] ?? DEFAULT_KEY;
		for (const key of [keys].flat()) {
			pi.registerShortcut(key, { description: "Toggle tool calls and results", handler: toggle });
		}
	});
	pi.on(Events.SessionShutdown, show);
}
