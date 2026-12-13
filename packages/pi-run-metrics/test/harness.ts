import runMetrics from "#src/index";
import type { RunMetricsWidget } from "#src/widget";
import type { ExtensionAPI, ExtensionContext, ExtensionEvent, Theme } from "@earendil-works/pi-coding-agent";
import type { EditorComponent, TUI } from "@earendil-works/pi-tui";
import { vi } from "vitest";

type EditorFactory = NonNullable<ReturnType<ExtensionContext["ui"]["getEditorComponent"]>>;
type Handler = (event: ExtensionEvent, ctx: ExtensionContext) => unknown;

const DEFAULT_WIDTH = 80;
const ROWS = 20;

function createEditorUI() {
	const requestRender = vi.fn<() => void>();
	// The editor only reads the viewport height and requests redraws in these tests.
	// eslint-disable-next-line typescript/no-unsafe-type-assertion
	const tui = { terminal: { rows: ROWS }, requestRender } as unknown as TUI;
	const borderColor = vi.fn<(text: string) => string>((text) => text);
	// Autocomplete and keybindings are not used during rendering.
	// eslint-disable-next-line typescript/no-unsafe-type-assertion
	const options = [tui, { borderColor }, {}] as unknown as Parameters<EditorFactory>;
	const getEditorComponent = vi.fn<ExtensionContext["ui"]["getEditorComponent"]>();
	let editor: EditorComponent | undefined = undefined;
	const setEditorComponent = vi.fn<ExtensionContext["ui"]["setEditorComponent"]>((factory) => {
		getEditorComponent.mockReturnValue(factory);
		editor = factory?.(...options);
	});
	return {
		getEditorComponent,
		setEditorComponent,
		requestRender,
		borderColor,
		editor(): EditorComponent {
			if (editor === undefined) {
				throw new Error("No editor installed");
			}
			return editor;
		},
	};
}

const Harness = {
	async create(hasUI = true) {
		const handlers = new Map<string, Handler>();
		const fg = vi.fn<Theme["fg"]>((_color, text) => text);
		const editorUI = createEditorUI();
		const setWidget = vi.fn<ExtensionContext["ui"]["setWidget"]>();
		const on = vi.fn<(event: string, handler: Handler) => () => boolean>((event, handler) => {
			handlers.set(event, handler);
			return () => handlers.delete(event);
		});
		// The harness only implements the parts of Pi used by the extension.
		// eslint-disable-next-line typescript/no-unsafe-type-assertion
		const api = { on } as unknown as ExtensionAPI;
		// eslint-disable-next-line typescript/no-unsafe-type-assertion
		const ctx = { hasUI, ui: { ...editorUI, setWidget, theme: { fg } } } as unknown as ExtensionContext;
		await runMetrics(api);
		return {
			...editorUI,
			on,
			fg,
			setWidget,
			async emit(event: ExtensionEvent): Promise<void> {
				await handlers.get(event.type)?.(event, ctx);
			},
			text(): string | undefined {
				const [, content] = setWidget.mock.lastCall ?? [];
				if (content === undefined) {
					return undefined;
				}
				// Only the theme foreground function is used by the widget factory.
				// eslint-disable-next-line typescript/no-unsafe-type-assertion
				const factory = content as unknown as (tui: undefined, theme: Pick<Theme, "fg">) => RunMetricsWidget;
				const [line] = factory(undefined, { fg }).render(DEFAULT_WIDTH);
				return line?.trim();
			},
		};
	},
};

export { Harness };
