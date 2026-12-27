// Requests on a real Pi: each told once, only to the people whose Inbox it is in, and taken away once answered.
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	Question,
	Request,
	type RequestView,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { type PagePerson, person } from "@earendil-works/pi-roam/v1/testing";
import { MyDevices } from "../own.ts";
import { type PushServices, pushServices, type TestBrowser, testBrowser } from "./push-services.ts";
import {
	asServer,
	forgetDevices,
	onPage,
	restart,
	type SignedIn,
	showSession,
	startWorld,
	turnOn,
	type World,
} from "./world.ts";

let services: PushServices;
let world: World;
let ann: PagePerson;
let owners: TestBrowser;
let anns: TestBrowser;
let annsDevice: SignedIn;
before(async () => {
	world = await startWorld(["Unused."]);
	ann = await person(world.server, { name: "Ann" }, context);
	await showSession(world, ann, "participant");
});
after(() => world?.server.close(context));
beforeEach(async () => {
	services = pushServices();
	owners = testBrowser("owner");
	anns = testBrowser("ann");
	await turnOn(world, world.owner, owners);
	annsDevice = await turnOn(world, ann, anns);
});
afterEach(async () => {
	services.close();
	await forgetDevices(world);
});

type Asked = RequestView["request"];

const raise = (question: string, to: readonly PagePerson[]): Promise<Asked> =>
	asServer(world, async (ctx) => {
		const raised = await raiseAsServer(
			await ctx.get(Things, {}),
			Question,
			{
				workspace: world.session,
				input: { question },
				why: "The old ones are in the way.",
				by: { kind: "agent", session: world.session },
				to: to.map(({ person }) => person),
			},
			ctx,
		);
		return raised.request;
	});

const answer = (request: Asked, who: PagePerson) =>
	world.server.host.root(
		async (ctx) => {
			const held = await ctx.get(Request, { request });
			await withTicks(held, "respond")!.answer({ answer: { text: "Yes" } }, ctx);
		},
		context,
		{ principal: who },
	);

const tags = (browser: TestBrowser) => browser.shown(services).map(({ tag }) => tag.replace("aisroilov.pager:", ""));

it("tells the people a request is for, and nobody else", async () => {
	const request = await raise("Delete the old tests?", [ann]);
	await services.received(1);
	const [shown] = anns.shown(services);
	assert.equal(shown?.title, "Fix the tests: Delete the old tests?");
	assert.equal(shown?.body, "The old ones are in the way.");
	assert.equal(new URL(shown!.navigate).pathname, `/at/w/${world.session}/-/~inbox/${request}`);
	const both = await raise("Keep going?", [ann, world.owner]);
	await services.received(3);
	assert.deepEqual([tags(anns), tags(owners)], [[request, both], [both]]);
});

it("tells a request once, over a restart", async () => {
	const first = await raise("Before the restart?", [ann]);
	await services.received(1);
	await restart(world);
	const second = await raise("After the restart?", [ann]);
	await services.received(2);
	assert.deepEqual(tags(anns), [first, second]);
});

it("takes a request away once it is answered", async () => {
	const request = await raise("Still there?", [ann]);
	await services.received(1);
	await onPage(world, annsDevice, async (ctx) => {
		const over = Promise.withResolvers<string>();
		await (await ctx.get(MyDevices, {})).cleared.on(({ value }) => over.resolve(value.tag), ctx);
		await answer(request, ann);
		assert.equal(await over.promise, `aisroilov.pager:${request}`);
	});
});
