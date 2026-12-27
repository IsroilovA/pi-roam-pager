// The agents' tools on a real worker: `notify` tells who may see the session, and a setup agent switches a place's
// notifications.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, sessionOf } from "@earendil-works/pi-roam/v1";
import { refused, type TestHarness, testHarness, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { AgentNotifications } from "../own.ts";
import { type PushServices, pushServices, type TestBrowser, testBrowser } from "./push-services.ts";
import { asServer, PLUGIN, startWorld, turnOn, type World } from "./world.ts";

let services: PushServices;
let world: World;
let agent: TestHarness;
let phone: TestBrowser;
beforeEach(async () => {
	services = pushServices();
	world = await startWorld(["Unused."]);
	agent = await testHarness(world.server, { plugins: [PLUGIN] }, context);
	phone = testBrowser("one");
	await turnOn(world, world.owner, phone);
});
afterEach(async () => {
	try {
		await agent?.close(context);
	} finally {
		await world?.server.close(context);
		services.close();
	}
});

/** The agent runs `code`; answers what it got back. */
async function run(code: string): Promise<string> {
	agent.respond([
		fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxText("Done.")]),
	]);
	assert.equal((await agent.ask("Do it.", context)).status, "done");
	return agent.results().at(-1)?.text ?? "";
}

const notifying = (said: object) => run(`return await tools.aisroilov__pager__tools__notify(${JSON.stringify(said)});`);

it("sends what the agent says, under its session's name, and no page outside the Pi", async () => {
	await notifying({ title: "Build done", message: "It took 4 minutes." });
	await services.received(1);
	const shown = phone.shown(services).find(({ title }) => title === "Agent: Build done");
	assert.equal(shown?.body, "It took 4 minutes.");
	assert.equal(new URL(shown?.navigate ?? "").pathname, `/at/w/${sessionOf(agent.workspace)}`);
	assert.match(await notifying({ title: "Look", message: "Here.", open: "https://example.com" }), /open/);
	await refused(
		asServer(world, async (ctx) => (await ctx.get(AgentNotifications, {})).notify({ title: "Hello" }, ctx)),
		"forbidden",
	);
});

it("switches a place's notifications only as an Admin there", async () => {
	const make = `const { thing } = await tools.aisroilov__pager__settings__make({});`;
	assert.match(await run(`${make} return thing;`), /may not|Admin|forbidden|allowed/i);
	const things = await thingsStore(world.server.host, context);
	const party = { kind: "agent", session: sessionOf(agent.workspace) } as const;
	const by = { kind: "system", as: "owner" } as const;
	await things.setRole({ workspace: agent.workspace, party, role: "admin", source: { kind: "manual" }, by }, context);
	const answer = await run(
		`${make} await tools.aisroilov__pager__settings__switch({ thing, type: "aisroilov.pager.finished", on: false }); ` +
			`return await tools.aisroilov__pager__settings__config({ thing });`,
	);
	const { types } = JSON.parse(answer.slice(answer.indexOf("{")));
	assert.deepEqual(
		types.filter(({ on }: { on: boolean }) => !on).map(({ type }: { type: string }) => type),
		["aisroilov.pager.finished", "aisroilov.pager.finished-for-agent"],
	);
});
