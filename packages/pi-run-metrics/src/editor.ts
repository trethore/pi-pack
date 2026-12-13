import type { RunMetricsWidget } from "#src/widget";
import { CustomEditor } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";

// Leave Pi room for its working indicator and scroll label on narrow terminals.
const MIN_BORDER_WIDTH = 16;
const SEPARATOR = " ";
const EMPTY_WIDTH = 0;

class RunMetricsEditor extends CustomEditor {
	private readonly metrics: RunMetricsWidget;

	constructor(metrics: RunMetricsWidget, [tui, theme, keybindings]: ConstructorParameters<typeof CustomEditor>) {
		super(tui, theme, keybindings, { embedWorkingStatus: true });
		this.metrics = metrics;
	}

	protected override renderTopBorder(width: number, hiddenLineCount: number): string {
		const metrics = this.metrics.line(width - MIN_BORDER_WIDTH - SEPARATOR.length);
		const metricsWidth = visibleWidth(metrics);
		if (metricsWidth === EMPTY_WIDTH) {
			return super.renderTopBorder(width, hiddenLineCount);
		}
		const borderWidth = width - metricsWidth - SEPARATOR.length;
		return super.renderTopBorder(borderWidth, hiddenLineCount) + SEPARATOR + metrics;
	}
}

export { RunMetricsEditor };
