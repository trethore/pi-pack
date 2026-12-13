import { RunMetricsController } from "#src/controller";
import type { RunSnapshot } from "#src/metrics";
import { Fixtures } from "#test/fixtures";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { fc, it } from "@fast-check/vitest";
import { expect } from "vitest";

const ZERO = 0;
const response = fc.record({
	input: fc.nat({ max: 10_000 }),
	output: fc.nat({ max: 10_000 }),
	durationMs: fc.integer({ min: -100, max: 60_000 }),
	cost: fc.nat({ max: 1000 }),
}).map(({ input, output, durationMs, cost }) => {
	const message = Fixtures.message({ durationMs });
	Object.assign(message.usage, { input, output });
	message.usage.cost.total = cost;
	return message;
});
const transitions = ["start", "settle", "reset"] as const;
type Action = (typeof transitions)[number] | AssistantMessage;
const step: fc.Arbitrary<{ action: Action; delay: number }> = fc.record({
	action: fc.oneof(fc.constantFrom(...transitions), response),
	delay: fc.nat({ max: 60_000 }),
});

// Idle and settled accept the same events. Keep the history instead of tracking running totals.
class RunHistory {
	now = ZERO;
	private running = false;
	private elapsedMs = ZERO;
	private messages: AssistantMessage[] = [];

	play(action: Action, delay: number): void {
		this.now += delay;
		if (this.running) {
			this.elapsedMs += delay;
		}
		if (typeof action === "string") {
			this[action]();
		} else if (this.running) {
			this.messages.push(action);
		}
	}

	private start(): void {
		if (!this.running) {
			this.reset();
			this.running = true;
		}
	}

	private settle(): void {
		this.running = false;
	}

	private reset(): void {
		this.running = false;
		this.messages = [];
		this.elapsedMs = ZERO;
	}

	snapshot(): RunSnapshot {
		return {
			elapsedMs: this.elapsedMs,
			inputTokens: this.messages.reduce((sum, item) => sum + item.usage.input, ZERO),
			outputTokens: this.messages.reduce((sum, item) => sum + item.usage.output, ZERO),
			responseMs: this.messages.reduce((sum, item) => sum + Math.max(ZERO, item.durationMs ?? ZERO), ZERO),
			cost: this.messages.reduce((sum, item) => sum + item.usage.cost.total, ZERO),
		};
	}
}

it.prop([fc.array(step, { minLength: 1, maxLength: 50, size: "medium" })])(
	"counts only running time and responses since the last fresh start",
	(steps) => {
		expect.hasAssertions();

		// Arrange
		const history = new RunHistory();
		const registry = new Map([["snapshot", (run: RunSnapshot) => JSON.stringify(run)]]);
		const controller = new RunMetricsController(registry, () => history.now);

		for (const { action, delay } of steps) {
			// Act
			history.play(action, delay);
			if (typeof action === "string") {
				controller[action]();
			} else {
				controller.record(action);
			}

			// Assert
			expect(JSON.parse(controller.format("<snapshot>"))).toStrictEqual(history.snapshot());
		}
	},
);
