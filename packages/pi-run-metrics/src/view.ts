import { RunMetricsEditor } from "#src/editor";
import { RunMetricsWidget } from "#src/widget";
import type { ExtensionContext, ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";

const REFRESH_MS = 1000;
const WIDGET_KEY = "pi-run-metrics";
const WIDGET_COLOR = "accent";
const WIDGET_PLACEMENT = "aboveEditor";

type EditorFactory = NonNullable<ReturnType<ExtensionUIContext["getEditorComponent"]>>;
const Placement = { Hidden: "hidden", Editor: "editor", Widget: "widget" } as const;
interface EditorDisplay {
	placement: typeof Placement.Editor;
	factory: EditorFactory;
	tui?: TUI;
}
type Display =
	| { placement: typeof Placement.Hidden }
	| EditorDisplay
	| { placement: typeof Placement.Widget };

class RunMetricsView {
	private timer: ReturnType<typeof setInterval> | undefined;
	private display: Display = { placement: Placement.Hidden };
	private readonly inEditor: boolean;
	private readonly text: () => string;

	constructor(inEditor: boolean, text: () => string) {
		this.inEditor = inEditor;
		this.text = text;
	}

	start(ctx: ExtensionContext): void {
		this.stop();
		this.show(ctx);
		if (ctx.hasUI) {
			this.timer = setInterval(() => this.show(ctx), REFRESH_MS);
			this.timer.unref();
		}
	}

	stop(): void {
		clearInterval(this.timer);
		this.timer = undefined;
	}

	show(ctx: ExtensionContext): void {
		if (!ctx.hasUI) {
			return;
		}
		const editor = this.currentEditor(ctx.ui);
		if (editor !== undefined) {
			// Replacing the editor on every tick would reset the user's cursor and history.
			editor.tui?.requestRender();
			return;
		}
		const canInstall = this.display.placement === Placement.Hidden && this.inEditor
			&& ctx.ui.getEditorComponent() === undefined;
		if (canInstall) {
			this.installEditor(ctx.ui);
		} else {
			this.showWidget(ctx);
		}
	}

	private currentEditor(ui: ExtensionUIContext): EditorDisplay | undefined {
		const { display } = this;
		const ownsEditor = display.placement === Placement.Editor && ui.getEditorComponent() === display.factory;
		if (ownsEditor) {
			return display;
		}
		return undefined;
	}

	private showWidget(ctx: ExtensionContext): void {
		const text = this.text();
		if (text === "") {
			this.clear(ctx);
			return;
		}
		this.display = { placement: Placement.Widget };
		ctx.ui.setWidget(
			WIDGET_KEY,
			(_tui, theme) => new RunMetricsWidget(() => theme.fg(WIDGET_COLOR, text)),
			{ placement: WIDGET_PLACEMENT },
		);
	}

	private installEditor(ui: ExtensionUIContext): void {
		const metrics = new RunMetricsWidget(() => ui.theme.fg(WIDGET_COLOR, this.text()));
		const display: EditorDisplay = {
			placement: Placement.Editor,
			factory: (tui, theme, keybindings) => {
				display.tui = tui;
				return new RunMetricsEditor(metrics, [tui, theme, keybindings]);
			},
		};
		this.display = display;
		ui.setEditorComponent(display.factory);
	}

	clear(ctx: ExtensionContext): void {
		const { ui } = ctx;
		if (this.currentEditor(ui) !== undefined) {
			ui.setEditorComponent(undefined);
		}
		if (this.display.placement === Placement.Widget) {
			ui.setWidget(WIDGET_KEY, undefined);
		}
		this.display = { placement: Placement.Hidden };
	}
}

export { RunMetricsView };
