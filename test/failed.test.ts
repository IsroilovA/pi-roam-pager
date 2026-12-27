// An agent that fails on a real Pi: told once for each failure, over a restart too, and told as finished afterwards.
import assert from "node:assert/strict";
import { it } from "node:test";
import { callerKeyOf, BACKGROUND_CONTEXT as context, until, withTicks } from "@earendil-works/pi-roam/v1";
import { SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { pushServices, testBrowser } from "./push-services.ts";
import { ask, restart, startWorld, turnOn, type World } from "./world.ts";

it("tells each failure once, over a restart, and a finish after it", async () => {
	const services = pushServices();
	const world = await startWorld(["All good now."]);
	try {
		const phone = testBrowser("one");
		await turnOn(world, world.owner, phone);
		await setModel(world, null);
		await ask(world);
		await services.received(1);
		await restart(world);
		await ask(world);
		await services.received(2);
		await setModel(world, "faux-1");
		await ask(world);
		await services.received(3);
		const [first, second, third] = phone.shown(services).map(({ title, body }) => [title, body]);
		assert.equal(first?.[0], "Fix the tests");
		assert.match(first?.[1] ?? "", /model/i);
		assert.deepEqual(second, first);
		assert.deepEqual(third, ["Fix the tests", "All good now."]);
	} finally {
		await world.server.close(context);
		services.close();
	}
});

/** Gives the session's agent a model, or none: then it fails. */
const setModel = (world: World, model: string | null) =>
	world.server.host.root(
		async (ctx) => {
			const access = await ctx.get(SessionAccess, { session: world.session, callerKey: callerKeyOf(world.owner) });
			const answer = await until(access.answer, (value) => value !== null, ctx);
			const agent = await ctx.get(AgentKind.contract, { workspace: world.session, thing: answer!.agentThing });
			const choice =
				model === null ? null : ({ provider: world.provider, model: ids.model(model), thinking: "off" } as const);
			await withTicks(agent, "configure")!.setModel({ model: choice }, ctx);
			await withTicks(agent, "configure")!.setModel({ conversation: ROOT_MAIN, model: choice }, ctx);
		},
		context,
		{ principal: world.owner },
	);
