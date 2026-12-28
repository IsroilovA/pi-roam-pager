// Pi's test models under another name, slow enough to be stopped in the middle of their words.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { arr, editor, obj, opt, plugin, str } from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { TEST_MODEL_PROVIDER, type testModelProvider } from "@earendil-works/pi-roam/v1/testing";

const slowPlugin = plugin("example.slow-models");

/** The plugin, for `startWorld`. */
export const SLOW_MODELS = mkdtempSync(join(tmpdir(), "pi-roam-pager-slow-models-"));
process.on("exit", () => rmSync(SLOW_MODELS, { recursive: true, force: true }));
cpSync(TEST_MODEL_PROVIDER, SLOW_MODELS, { recursive: true });
change("plugin.json", '"name": "pi.test-model-provider"', `"name": "${slowPlugin.name}", "version": "1.0.0"`);
change("contract.ts", 'plugin("pi.test-model-provider")', `plugin("${slowPlugin.name}")`);
change("worker.ts", "{ provider: FAUX_PROVIDER }", "{ provider: FAUX_PROVIDER, tokensPerSecond: 20 }");

function change(file: string, from: string, to: string): void {
	const path = join(SLOW_MODELS, file);
	const text = readFileSync(path, "utf8");
	if (!text.includes(from)) throw new Error(`Pi's test models changed: no ${from} in ${file}`);
	writeFileSync(path, text.replace(from, to));
}

/** Its kind, as the copy has it. */
const SlowProvider = slowPlugin.thing("faux", {
	implements: ModelProvider,
	version: 2,
	make: { atLeast: editor, for: "people" },
	ticks: {},
	input: obj({ script: opt(arr(str({ max: 10_000 }))) }),
});

export const slowModelProvider: typeof testModelProvider = (server, { workspace, by, script = [] }, context) =>
	server.host.root(async (ctx) => {
		const input = { script: [...script] };
		const made = { workspace, name: "Slow", input, by: { kind: "person", person: by.person } } as const;
		return (await makeThing(await ctx.get(Things, {}), SlowProvider, made, ctx)).thing;
	}, context);
