// An agent's answer on a real Pi, all the way to the device: once each, over restarts and reloads, by who asked.
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	Request,
	type RequestView,
	sleep,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { InputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { makeThing, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids } from "@earendil-works/pi-roam/v1/testing";
import { SettingsKind } from "../core/place-settings.ts";
import { VapidKeys } from "../core/push/vapid-keys.ts";
import { ShowText } from "../core/show-text.ts";
import { pagerPlugin } from "../plugin.ts";
import { Finished, FinishedForAgent, FinishedForPlugin } from "../types/finished.ts";
import { type PushServices, pushServices, type TestBrowser, testBrowser } from "./push-services.ts";
import { ask, asServer, onPage, restart, type SignedIn, send, sent, startWorld, turnOn, type World } from "./world.ts";

let services: PushServices;
let world: World;
let browser: TestBrowser;
let device: SignedIn;
beforeEach(async () => {
	services = pushServices();
	world = await startWorld(["The **tests** pass now.", "Second answer.", "Third answer."]);
	browser = testBrowser("one");
	device = await turnOn(world, world.owner, browser);
});
afterEach(async () => {
	await world?.server.close(context);
	services.close();
});

const bodies = () => browser.shown(services).map(({ body }) => body);
const publicKey = () =>
	asServer(world, async (ctx) => until((await ctx.get(VapidKeys, {})).publicKey, (key) => key !== "", ctx));

it("pushes the answer to the device, encrypted and signed with the Pi's key", async () => {
	await ask(world);
	const [push] = await services.received(1);
	assert.ok(push);
	const url = `http://127.0.0.1:${world.server.port}/at/w/${world.session}`;
	const tag = `aisroilov.pager:${world.session}`;
	assert.deepEqual(browser.shown(services), [
		{
			title: "Fix the tests",
			body: "The tests pass now.",
			navigate: url,
			tag,
			data: { url, tag, place: world.session },
		},
	]);
	assert.equal(push.redirect, "manual");
	assert.equal(push.headers.get("ttl"), "86400");
	assert.equal(push.headers.get("urgency"), "high");
	assert.match(push.headers.get("topic") ?? "", /^[\w-]{32}$/);
	assert.equal(push.headers.get("content-encoding"), "aes128gcm");
	const [, token = "", key = ""] = /^vapid t=(.+), k=(.+)$/.exec(push.headers.get("authorization") ?? "") ?? [];
	assert.equal(key, await publicKey());
	const [head, claims = "", signature = ""] = token.split(".");
	const { aud, sub } = JSON.parse(Buffer.from(claims, "base64url").toString());
	assert.deepEqual(
		{ aud, sub },
		{ aud: "https://fcm.googleapis.com", sub: "https://github.com/IsroilovA/pi-roam-pager" },
	);
	assert.ok(verify("sha256", Buffer.from(`${head}.${claims}`), keyOf(key), Buffer.from(signature, "base64url")));
	assert.deepEqual(world.server.errors, []);
});

it("tells each answer once, over a restart and with the plugin turned off and on", async () => {
	await ask(world);
	await services.received(1);
	const key = await publicKey();

	await restart(world);
	assert.equal(await publicKey(), key);
	await ask(world);
	await services.received(2);

	for (const on of [false, true]) {
		const runtime = await world.server.host.registry(ServerRuntime, context);
		const plugins = [ids.plugin(pagerPlugin.name)];
		await runtime.value.plugins.change({ kind: "switch", request: { plugins, on } }, context);
	}
	assert.equal(await publicKey(), key);
	await ask(world);
	await services.received(3);
	assert.deepEqual(bodies(), ["The tests pass now.", "Second answer.", "Third answer."]);
	assert.deepEqual(world.server.errors, []);
});

it("sends again what a stopped Pi was still sending, but not once it is old", async () => {
	services.hang();
	await ask(world);
	await services.received(1);
	await restart(world, "sending");
	await services.received(2);
	assert.deepEqual(bodies(), ["The tests pass now.", "The tests pass now."]);

	services.hang();
	await ask(world);
	await services.received(3);
	const now = Date.now;
	const later = mock.method(Date, "now", () => now() + 2 * 60 * 60_000);
	await restart(world, "sending");
	await sent(world);
	later.mock.restore();
	await ask(world);
	await services.received(4);
	assert.deepEqual(bodies().slice(2), ["Second answer.", "Third answer."]);
});

describe("who asked", () => {
	const agent: InputAuthor = { kind: "agent", session: ids.session("other"), name: "Coordinator" };
	const plugin: InputAuthor = { kind: "plugin", plugin: ids.plugin("example.timer"), name: "Timer" };
	const subagent: InputAuthor = {
		kind: "subagent",
		conversation: ids.conversation("2"),
		name: "Helper",
		outcome: "answered",
	};
	/** Several at once: they follow the same answer, or are answered one after another before anyone is told. */
	const asked = async (...authors: readonly InputAuthor[]) => {
		const before = services.pushes.length;
		for (const author of authors) await send(world, author);
		await services.received(before + 1);
		await sent(world);
		return bodies().slice(before);
	};
	let person: InputAuthor;
	beforeEach(async () => {
		// Without the text, a notification says its type.
		person = { kind: "person", person: world.owner.person, name: "Alisher" };
		await onPage(world, device, async (ctx) =>
			(await ctx.get(MyPreferences, { key: ShowText.name })).set({ version: 1, value: false }, ctx),
		);
		const changed = { [FinishedForAgent.name]: true };
		await asServer(world, async (ctx) =>
			makeThing(
				await ctx.get(Things, {}),
				SettingsKind,
				{
					workspace: world.session,
					name: "Notifications",
					input: { changed },
					by: { kind: "system", as: "owner" },
				},
				ctx,
			),
		);
	});

	it("decides the type, a person before a plugin before an agent", async () => {
		assert.deepEqual(await asked(agent), [FinishedForAgent.title]);
		assert.deepEqual(await asked(plugin), [FinishedForPlugin.title]);
		assert.deepEqual(await asked(plugin, agent), [FinishedForPlugin.title]);
		assert.deepEqual(await asked(person, agent), [Finished.title], "a coordinator's message queued behind");
	});

	it("is who asked before, where only subagents reported since", async () => {
		assert.deepEqual(await asked(agent), [FinishedForAgent.title]);
		assert.deepEqual(await asked(subagent), [FinishedForAgent.title]);
		assert.deepEqual(await asked(person, subagent), [Finished.title], "a report while a person is answered");
		assert.deepEqual(await asked(subagent), [Finished.title]);
	});
});

it("tells no finish while a request waits for a person, and one once it is answered", async () => {
	await world.server.close(context);
	const question = 'return await tools.pi__things__workspace__ask({ question: "Which branch?" });';
	world = await startWorld([callAnswer("codemode", { code: question }), "I asked you.", "Merged."]);
	await turnOn(world, world.owner, browser);
	await ask(world);
	await services.received(1);
	const idle = (count: number) =>
		asServer(world, async (ctx) => {
			const control = await ctx.get(SessionControl, { session: world.session });
			for (;;) {
				const { state, answers } = await control.answer({ entries: 100 }, ctx);
				if (state === "idle" && answers.length === count) return;
				await sleep(20, ctx);
			}
		});
	await idle(1);
	// Longer than a finish takes to be told.
	await sleep(2_500, context);
	const [request] = browser.shown(services).map(({ tag }) => tag.replace("aisroilov.pager:", ""));
	await world.server.host.root(
		async (ctx) => {
			// Cast: the tag of a request's notification is its id.
			const held = await ctx.get(Request, { request: request as RequestView["request"] });
			await withTicks(held, "respond")!.answer({ answer: { text: "main" } }, ctx);
		},
		context,
		{ principal: world.owner },
	);
	await services.received(2);
	await sent(world);
	assert.deepEqual(
		browser.shown(services).map(({ title, body }) => [title, body]),
		[
			["Fix the tests: Which branch?", "Waiting for an answer"],
			["Fix the tests", "Merged."],
		],
	);
});

it("tells a person once, with the end result, when the agent waited for a subagent", async () => {
	await world.server.close(context);
	const spawn = 'return await tools.pi__subagents__tools__spawn({ name: "helper", task: "Count." });';
	const script = [callAnswer("codemode", { code: spawn }), "Working on it.", "It counted 3."];
	world = await startWorld(script);
	await turnOn(world, world.owner, browser);
	await ask(world);
	await services.received(1);
	assert.deepEqual(bodies(), ["It counted 3."]);
});

/** A raw P-256 public key as node:crypto takes it for ES256. */
function keyOf(key: string) {
	const raw = Buffer.from(key, "base64url");
	const [x, y] = [raw.subarray(1, 33), raw.subarray(33)].map((part) => part.toString("base64url"));
	return {
		key: createPublicKey({ key: { kty: "EC", crv: "P-256", x, y }, format: "jwk" }),
		dsaEncoding: "ieee-p1363",
	} as const;
}
