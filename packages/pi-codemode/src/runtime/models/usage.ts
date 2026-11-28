import type { Usage } from "@earendil-works/pi-ai";

const ZERO = 0;
function addCost(total: Usage, usage: Usage) {
	for (const key of ["input", "output", "cacheRead", "cacheWrite", "total"] as const) {
		total.cost[key] += usage.cost[key];
	}
	total.cost.totalFromProvider = total.cost.totalFromProvider === true && usage.cost.totalFromProvider === true;
}
export class ModelUsage {
	total?: Usage;
	add(usage: Usage): void {
		const { total } = this;
		if (total === undefined) {
			this.total = structuredClone(usage);
			return;
		}
		for (const key of ["input", "output", "cacheRead", "cacheWrite", "totalTokens"] as const) {
			total[key] += usage[key];
		}
		for (const key of ["cacheWrite1h", "reasoning", "imageOutput"] as const) {
			if (usage[key] !== undefined) {
				total[key] = (total[key] ?? ZERO) + usage[key];
			}
		}
		addCost(total, usage);
	}
}
