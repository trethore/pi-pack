import { RunMetricsConfig } from "#src/config";
import { RunMetricsController } from "#src/controller";
import { RunMetricsView } from "#src/view";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Events } from "@pi-pack/events";

const ASSISTANT_ROLE = "assistant";

export default async function runMetrics(pi: ExtensionAPI): Promise<void> {
	const config = await RunMetricsConfig.read();
	if (!config.enabled) {
		return;
	}
	const controller = new RunMetricsController();
	const view = new RunMetricsView(config.inEditor, () => {
		if (!controller.hasRun) {
			return "";
		}
		return controller.format(config.format);
	});

	pi.on(Events.SessionStart, (_event, ctx) => {
		view.stop();
		controller.reset();
		view.show(ctx);
	});
	pi.on(Events.AgentStart, (_event, ctx) => {
		controller.start();
		view.start(ctx);
	});
	pi.on(Events.MessageEnd, (event, ctx) => {
		if (event.message.role === ASSISTANT_ROLE) {
			controller.record(event.message);
			view.show(ctx);
		}
	});
	pi.on(Events.AgentSettled, (_event, ctx) => {
		controller.settle();
		view.stop();
		view.show(ctx);
	});
	pi.on(Events.SessionShutdown, (_event, ctx) => {
		view.stop();
		controller.reset();
		view.clear(ctx);
	});
}
