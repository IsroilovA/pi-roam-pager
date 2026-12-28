// The agents' tools on a real worker: `notify` tells whom it names, and says so where there is nobody to tell.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, sessionOf } from "@earendil-works/pi-roam/v1";
import { ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, person, refused, type TestHarness, testHarness } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { AgentNotifications } from "../own.ts";
import { type PushServices, pushServices, type TestBrowser, testBrowser } from "./push-services.ts";
import { ask, asServer, ended, PLUGIN, showSession, startWorld, turnOn, type World } from "./world.ts";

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

it("sends what the agent says to whom it names, under its session's name, and no page outside the Pi", async () => {
	const said = { title: "Build done", message: "It took 4 minutes." };
	assert.match(await notifying(said), /no person wrote in this session/);
	await notifying({ ...said, to: [world.owner.person] });
	await services.received(1);
	const shown = phone.shown(services).find(({ title }) => title === "Agent: Build done");
	assert.equal(shown?.body, "It took 4 minutes.");
	assert.equal(new URL(shown?.navigate ?? "").pathname, `/at/w/${sessionOf(agent.workspace)}`);
	assert.match(await notifying({ title: "Look", message: "Here.", open: "https://example.com" }), /open/);
	await refused(
		asServer(world, async (ctx) =>
			(await ctx.get(AgentNotifications, {})).notify({ title: "Hello", conversation: ROOT_MAIN }, ctx),
		),
		"forbidden",
	);
});

it("tells the last person who wrote, where the agent names nobody", async () => {
	await world.server.close(context);
	const said = JSON.stringify({ title: "Build done", message: "It took 4 minutes." });
	const code = `return await tools.aisroilov__pager__tools__notify(${said});`;
	world = await startWorld([callAnswer("codemode", { code }), "I told them."]);
	const ann = await person(world.server, { name: "Ann" }, context);
	await showSession(world, ann, "participant");
	const anns = testBrowser("ann");
	await turnOn(world, world.owner, phone);
	await turnOn(world, ann, anns);
	await ended(world, () => ask(world));
	assert.deepEqual([phone.shown(services).length, anns.shown(services).length], [1, 0]);
	assert.equal(phone.shown(services)[0]?.title, "Fix the tests: Build done");
});
