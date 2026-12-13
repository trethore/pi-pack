import { type Component, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

const MINIMUM_WIDTH = 0;
const SPACE = " ";

class RunMetricsWidget implements Component {
	private readonly text: () => string;

	constructor(text: () => string) {
		this.text = text;
	}

	line(width: number): string {
		return truncateToWidth(this.text().replace(/[\r\n]/gu, SPACE), Math.max(MINIMUM_WIDTH, width));
	}

	render(width: number): string[] {
		const line = this.line(width);
		return [SPACE.repeat(Math.max(MINIMUM_WIDTH, width - visibleWidth(line))) + line];
	}

	invalidate(): void {}
}

export { RunMetricsWidget };
